use crate::models::{
    BuildBatch, BuildQueueSnapshot, BuildTrigger, BuildVersionPin, PipelineActionMode,
    QueueMoveDirection, QueuedBuild, QueuedBuildStatus, ScheduleBuildOverrides,
};
use chrono::Utc;
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum QueueCompletion {
    Continue,
    PausedAfterFailure,
    PausedAfterCancel,
    NotTracked,
}

/// Ordered list of pending builds plus the single build currently running from the queue.
#[derive(Debug, Default)]
pub struct BuildQueue {
    items: Vec<QueuedBuild>,
    paused: bool,
    stop_on_failure: bool,
    paused_reason: Option<String>,
}

impl BuildQueue {
    pub fn from_snapshot(snapshot: BuildQueueSnapshot) -> Self {
        let mut items = snapshot.items;
        let had_interrupted = items
            .iter()
            .any(|item| item.status == QueuedBuildStatus::Running);
        for item in items.iter_mut() {
            item.status = QueuedBuildStatus::Pending;
            item.run_id = None;
        }
        let restored_pending = !items.is_empty();
        Self {
            items,
            paused: snapshot.paused || restored_pending,
            stop_on_failure: snapshot.stop_on_failure,
            paused_reason: if had_interrupted || (restored_pending && !snapshot.paused) {
                Some("restored".to_string())
            } else {
                snapshot.paused_reason
            },
        }
    }

    pub fn snapshot(&self) -> BuildQueueSnapshot {
        BuildQueueSnapshot {
            items: self.items.clone(),
            paused: self.paused,
            stop_on_failure: self.stop_on_failure,
            paused_reason: self.paused_reason.clone(),
        }
    }

    #[cfg(test)]
    pub fn is_paused(&self) -> bool {
        self.paused
    }

    #[cfg(test)]
    pub fn enqueue(
        &mut self,
        profile_id: &str,
        profile_name: &str,
        mode: PipelineActionMode,
        trigger: BuildTrigger,
    ) -> QueuedBuild {
        self.enqueue_with_overrides(
            profile_id,
            profile_name,
            mode,
            trigger,
            ScheduleBuildOverrides::default(),
            None,
        )
    }

    pub fn enqueue_with_overrides(
        &mut self,
        profile_id: &str,
        profile_name: &str,
        mode: PipelineActionMode,
        trigger: BuildTrigger,
        overrides: ScheduleBuildOverrides,
        batch: Option<BuildBatch>,
    ) -> QueuedBuild {
        let item = QueuedBuild {
            id: Uuid::new_v4().to_string(),
            profile_id: profile_id.to_string(),
            profile_name: profile_name.to_string(),
            mode,
            trigger,
            overrides,
            enqueued_at: Utc::now().to_rfc3339(),
            status: QueuedBuildStatus::Pending,
            run_id: None,
            batch,
        };
        self.items.push(item.clone());
        item
    }

    pub fn has_pending_matching(
        &self,
        profile_id: &str,
        mode: &PipelineActionMode,
        overrides: &ScheduleBuildOverrides,
    ) -> bool {
        self.items.iter().any(|item| {
            item.status == QueuedBuildStatus::Pending
                && item.profile_id == profile_id
                && &item.mode == mode
                && &item.overrides == overrides
        })
    }

    #[cfg(test)]
    pub fn has_pending(&self, profile_id: &str, mode: &PipelineActionMode) -> bool {
        self.has_pending_matching(profile_id, mode, &ScheduleBuildOverrides::default())
    }

    pub fn remove_pending(&mut self, item_id: &str) -> bool {
        let before = self.items.len();
        self.items
            .retain(|item| !(item.id == item_id && item.status == QueuedBuildStatus::Pending));
        before != self.items.len()
    }

    pub fn clear_pending(&mut self) {
        self.items
            .retain(|item| item.status != QueuedBuildStatus::Pending);
    }

    pub fn move_pending(&mut self, item_id: &str, direction: QueueMoveDirection) -> bool {
        let first_pending = self
            .items
            .iter()
            .position(|item| item.status == QueuedBuildStatus::Pending);
        let Some(first_pending) = first_pending else {
            return false;
        };
        let Some(index) = self
            .items
            .iter()
            .position(|item| item.id == item_id && item.status == QueuedBuildStatus::Pending)
        else {
            return false;
        };

        let target = match direction {
            QueueMoveDirection::Up if index > first_pending => index - 1,
            QueueMoveDirection::Down if index + 1 < self.items.len() => index + 1,
            QueueMoveDirection::Top if index > first_pending => first_pending,
            _ => return false,
        };
        let item = self.items.remove(index);
        self.items.insert(target, item);
        true
    }

    pub fn set_paused(&mut self, paused: bool) {
        self.paused = paused;
        self.paused_reason = if paused {
            Some("user".to_string())
        } else {
            None
        };
    }

    pub fn set_stop_on_failure(&mut self, stop_on_failure: bool) {
        self.stop_on_failure = stop_on_failure;
    }

    pub fn running(&self) -> Option<&QueuedBuild> {
        self.items
            .iter()
            .find(|item| item.status == QueuedBuildStatus::Running)
    }

    /// Marks the next pending build as running and returns it, unless the queue is paused or busy.
    pub fn take_next(&mut self) -> Option<QueuedBuild> {
        if self.paused || self.running().is_some() {
            return None;
        }
        let item = self
            .items
            .iter_mut()
            .find(|item| item.status == QueuedBuildStatus::Pending)?;
        item.status = QueuedBuildStatus::Running;
        Some(item.clone())
    }

    pub fn attach_run(&mut self, item_id: &str, run_id: &str) {
        if let Some(item) = self.items.iter_mut().find(|item| item.id == item_id) {
            item.run_id = Some(run_id.to_string());
        }
    }

    /// Inserts an explicit multi-build batch at the front of pending items, unpauses the queue,
    /// and immediately marks the first item as running with `first_run_id`.
    /// Returns the started item alongside all created item IDs (for rollback on launch failure).
    pub fn enqueue_batch_and_take_first(
        &mut self,
        entries: Vec<(String, String, PipelineActionMode, BuildTrigger, ScheduleBuildOverrides)>,
        batch: &BuildBatch,
        first_run_id: &str,
    ) -> Option<(QueuedBuild, Vec<String>)> {
        if entries.is_empty() || self.running().is_some() {
            return None;
        }
        self.paused = false;
        self.paused_reason = None;

        let insert_at = self
            .items
            .iter()
            .position(|item| item.status == QueuedBuildStatus::Pending)
            .unwrap_or(self.items.len());

        let mut built = Vec::with_capacity(entries.len());
        let mut ids = Vec::with_capacity(entries.len());
        for (idx, (profile_id, profile_name, mode, trigger, overrides)) in
            entries.into_iter().enumerate()
        {
            let id = Uuid::new_v4().to_string();
            ids.push(id.clone());
            built.push(QueuedBuild {
                id,
                profile_id,
                profile_name,
                mode,
                trigger,
                overrides,
                enqueued_at: Utc::now().to_rfc3339(),
                status: if idx == 0 {
                    QueuedBuildStatus::Running
                } else {
                    QueuedBuildStatus::Pending
                },
                run_id: if idx == 0 {
                    Some(first_run_id.to_string())
                } else {
                    None
                },
                batch: Some(batch.clone()),
            });
        }
        let first = built[0].clone();
        self.items.splice(insert_at..insert_at, built);
        Some((first, ids))
    }

    /// Fixes the version of the configurations of a batch still in the queue. The first pin wins.
    pub fn pin_batch_version(&mut self, batch_id: &str, version: &BuildVersionPin) {
        for batch in self.items.iter_mut().filter_map(|item| item.batch.as_mut()) {
            if batch.id == batch_id && batch.version.is_none() {
                batch.version = Some(version.clone());
            }
        }
    }

    pub fn drop_items(&mut self, item_ids: &[String]) {
        self.items.retain(|item| !item_ids.contains(&item.id));
    }

    pub fn return_to_pending(&mut self, item_id: &str) {
        if let Some(item) = self.items.iter_mut().find(|item| item.id == item_id) {
            item.status = QueuedBuildStatus::Pending;
            item.run_id = None;
        }
    }

    pub fn drop_item(&mut self, item_id: &str) {
        self.items.retain(|item| item.id != item_id);
    }

    pub fn complete(&mut self, run_id: &str, ok: bool, cancelled: bool) -> QueueCompletion {
        let Some(index) = self
            .items
            .iter()
            .position(|item| item.run_id.as_deref() == Some(run_id))
        else {
            return QueueCompletion::NotTracked;
        };
        self.items.remove(index);

        let has_pending = self
            .items
            .iter()
            .any(|item| item.status == QueuedBuildStatus::Pending);
        if cancelled && has_pending {
            self.paused = true;
            self.paused_reason = Some("cancelled".to_string());
            return QueueCompletion::PausedAfterCancel;
        }
        if !ok && self.stop_on_failure && has_pending {
            self.paused = true;
            self.paused_reason = Some("failure".to_string());
            return QueueCompletion::PausedAfterFailure;
        }
        QueueCompletion::Continue
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn queue_with(profiles: &[&str]) -> BuildQueue {
        let mut queue = BuildQueue::default();
        for p in profiles {
            queue.enqueue(p, p, PipelineActionMode::FullPipeline, BuildTrigger::queue());
        }
        queue
    }

    fn pin(build_number: u32) -> BuildVersionPin {
        BuildVersionPin {
            major: 0,
            minor: 1,
            patch: 0,
            build_number,
            pre_release: "dev".to_string(),
            version_template: "{major}.{minor}.{patch}.{build}".to_string(),
        }
    }

    fn order(queue: &BuildQueue) -> Vec<String> {
        queue
            .snapshot()
            .items
            .iter()
            .map(|i| i.profile_id.clone())
            .collect()
    }

    #[test]
    fn runs_items_in_order_one_at_a_time() {
        let mut queue = queue_with(&["a", "b"]);
        let first = queue.take_next().unwrap();
        assert_eq!(first.profile_id, "a");
        assert!(queue.take_next().is_none());

        queue.attach_run(&first.id, "run-1");
        assert_eq!(queue.complete("run-1", true, false), QueueCompletion::Continue);
        assert_eq!(queue.take_next().unwrap().profile_id, "b");
    }

    #[test]
    fn pauses_after_failure_only_when_enabled() {
        let mut queue = queue_with(&["a", "b"]);
        let first = queue.take_next().unwrap();
        queue.attach_run(&first.id, "run-1");
        assert_eq!(queue.complete("run-1", false, false), QueueCompletion::Continue);

        let mut strict = queue_with(&["a", "b"]);
        strict.set_stop_on_failure(true);
        let first = strict.take_next().unwrap();
        strict.attach_run(&first.id, "run-1");
        assert_eq!(
            strict.complete("run-1", false, false),
            QueueCompletion::PausedAfterFailure
        );
        assert!(strict.take_next().is_none());
    }

    #[test]
    fn cancel_pauses_remaining_items() {
        let mut queue = queue_with(&["a", "b"]);
        let first = queue.take_next().unwrap();
        queue.attach_run(&first.id, "run-1");
        assert_eq!(
            queue.complete("run-1", false, true),
            QueueCompletion::PausedAfterCancel
        );
        queue.set_paused(false);
        assert_eq!(queue.take_next().unwrap().profile_id, "b");
    }

    #[test]
    fn untracked_runs_do_not_change_queue() {
        let mut queue = queue_with(&["a"]);
        assert_eq!(queue.complete("manual", true, false), QueueCompletion::NotTracked);
        assert_eq!(order(&queue), vec!["a"]);
    }

    #[test]
    fn moves_pending_items_but_never_above_running() {
        let mut queue = queue_with(&["a", "b", "c"]);
        let running = queue.take_next().unwrap();
        let c_id = queue.snapshot().items[2].id.clone();

        assert!(queue.move_pending(&c_id, QueueMoveDirection::Top));
        assert_eq!(order(&queue), vec!["a", "c", "b"]);
        assert!(!queue.move_pending(&c_id, QueueMoveDirection::Up));
        assert!(!queue.move_pending(&running.id, QueueMoveDirection::Down));
        assert!(queue.move_pending(&c_id, QueueMoveDirection::Down));
        assert_eq!(order(&queue), vec!["a", "b", "c"]);
    }

    #[test]
    fn deduplicates_and_clears_pending() {
        let mut queue = queue_with(&["a", "b"]);
        queue.take_next();
        assert!(queue.has_pending("b", &PipelineActionMode::FullPipeline));
        assert!(!queue.has_pending("a", &PipelineActionMode::FullPipeline));
        queue.clear_pending();
        assert_eq!(order(&queue), vec!["a"]);
    }

    #[test]
    fn restored_queue_starts_paused() {
        let mut queue = queue_with(&["a", "b"]);
        queue.take_next();
        let restored = BuildQueue::from_snapshot(queue.snapshot());
        assert!(restored.is_paused());
        assert!(restored.running().is_none());
        assert_eq!(restored.snapshot().paused_reason.as_deref(), Some("restored"));
    }

    #[test]
    fn batch_starts_first_config_immediately_and_queues_rest_in_order() {
        let mut queue = BuildQueue::default();
        queue.set_paused(true);
        let dev_ov = ScheduleBuildOverrides {
            configuration: Some(crate::models::BuildConfiguration::Development),
            ..Default::default()
        };
        let ship_ov = ScheduleBuildOverrides {
            configuration: Some(crate::models::BuildConfiguration::Shipping),
            ..Default::default()
        };
        let (first, ids) = queue
            .enqueue_batch_and_take_first(
                vec![
                    (
                        "p1".into(),
                        "Egg Smash".into(),
                        PipelineActionMode::UnrealOnly,
                        BuildTrigger::manual(),
                        dev_ov,
                    ),
                    (
                        "p1".into(),
                        "Egg Smash".into(),
                        PipelineActionMode::UnrealOnly,
                        BuildTrigger::queue(),
                        ship_ov.clone(),
                    ),
                ],
                &BuildBatch {
                    id: "batch".into(),
                    version: Some(pin(21)),
                },
                "run-dev",
            )
            .expect("batch should start");

        assert_eq!(ids.len(), 2);
        assert!(!queue.is_paused());
        assert_eq!(first.run_id.as_deref(), Some("run-dev"));
        assert_eq!(
            first.overrides.configuration,
            Some(crate::models::BuildConfiguration::Development)
        );
        assert_eq!(queue.complete("run-dev", true, false), QueueCompletion::Continue);
        let second = queue.take_next().expect("second config should follow");
        assert_eq!(second.overrides, ship_ov);
        assert_eq!(second.batch.and_then(|b| b.version), Some(pin(21)));
    }

    #[test]
    fn version_pin_reaches_only_its_batch_and_survives_a_restart() {
        let batch = |id: &str| {
            Some(BuildBatch {
                id: id.to_string(),
                version: None,
            })
        };
        let mut queue = BuildQueue::default();
        for (profile, group) in [("a", batch("one")), ("a", batch("one")), ("b", batch("two")), ("c", None)] {
            queue.enqueue_with_overrides(
                profile,
                profile,
                PipelineActionMode::UnrealOnly,
                BuildTrigger::queue(),
                ScheduleBuildOverrides::default(),
                group,
            );
        }

        queue.pin_batch_version("one", &pin(21));
        queue.pin_batch_version("one", &pin(22));

        let restored = BuildQueue::from_snapshot(queue.snapshot());
        let versions: Vec<Option<u32>> = restored
            .snapshot()
            .items
            .into_iter()
            .map(|item| item.batch.and_then(|b| b.version).map(|v| v.build_number))
            .collect();
        assert_eq!(versions, vec![Some(21), Some(21), None, None]);
    }
}
