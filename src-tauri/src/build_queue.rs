use crate::models::{
    BuildBatch, BuildQueueSnapshot, BuildSource, BuildTrigger, BuildVersionPin, EnqueueBuildRequest,
    QueueMoveDirection, QueuedBuild, QueuedBuildStatus,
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

/// A build about to join the queue.
#[derive(Debug, Clone)]
pub struct NewQueuedBuild {
    pub request: EnqueueBuildRequest,
    pub profile_name: String,
    pub trigger: BuildTrigger,
    pub batch: Option<BuildBatch>,
    pub immediate: bool,
}

impl From<NewQueuedBuild> for QueuedBuild {
    fn from(new: NewQueuedBuild) -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            profile_id: new.request.profile_id,
            profile_name: new.profile_name,
            mode: new.request.mode,
            trigger: new.trigger,
            overrides: new.request.overrides,
            enqueued_at: Utc::now().to_rfc3339(),
            status: QueuedBuildStatus::Pending,
            run_id: None,
            batch: new.batch,
            source: new.request.source,
            immediate: new.immediate,
            plugin_target: new.request.plugin_target,
        }
    }
}

fn batch_id(item: &QueuedBuild) -> Option<&str> {
    item.batch.as_ref().map(|batch| batch.id.as_str())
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
            item.immediate = false;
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

    pub fn enqueue(&mut self, new: NewQueuedBuild) {
        self.items.push(new.into());
    }

    /// Whether the same build is already waiting.
    pub fn has_pending(&self, request: &EnqueueBuildRequest) -> bool {
        self.items.iter().any(|item| {
            item.status == QueuedBuildStatus::Pending
                && item.profile_id == request.profile_id
                && item.mode == request.mode
                && item.overrides == request.overrides
                && item.source == request.source
                && item.plugin_target == request.plugin_target
        })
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

    /// Marks the next pending build as running and returns it, unless the queue is busy.
    /// While paused, only the builds started by hand run.
    pub fn take_next(&mut self) -> Option<QueuedBuild> {
        if self.running().is_some() {
            return None;
        }
        let index = self.next_index()?;
        let item = self.items.get_mut(index)?;
        item.status = QueuedBuildStatus::Running;
        Some(item.clone())
    }

    fn next_index(&self) -> Option<usize> {
        self.items.iter().position(|item| {
            item.status == QueuedBuildStatus::Pending && (item.immediate || !self.paused)
        })
    }

    /// Whether the next build to run belongs to the same click as a finished one.
    pub fn continues_click_of(&self, finished: &QueuedBuild) -> bool {
        finished.batch.is_some()
            && self
                .next_index()
                .is_some_and(|index| batch_id(&self.items[index]) == batch_id(finished))
    }

    pub fn attach_run(&mut self, item_id: &str, run_id: &str) {
        if let Some(item) = self.items.iter_mut().find(|item| item.id == item_id) {
            item.run_id = Some(run_id.to_string());
        }
    }

    /// Puts the builds of a click ahead of the pending ones and marks the first as running.
    /// When another build is running they wait at the end instead, and nothing is returned.
    pub fn start_now(&mut self, builds: Vec<NewQueuedBuild>, run_id: &str) -> Option<QueuedBuild> {
        let mut items: Vec<QueuedBuild> = builds.into_iter().map(QueuedBuild::from).collect();
        if self.running().is_some() {
            self.items.append(&mut items);
            return None;
        }
        let first = items.first_mut()?;
        first.status = QueuedBuildStatus::Running;
        first.run_id = Some(run_id.to_string());
        let started = first.clone();
        self.items.splice(0..0, items);
        Some(started)
    }

    /// Removes a build that could not start, together with the others of its click.
    pub fn drop_click(&mut self, item: &QueuedBuild) {
        let batch = batch_id(item);
        self.items
            .retain(|other| other.id != item.id && (batch.is_none() || batch_id(other) != batch));
    }

    /// Removes the builds still waiting from the click that is running now.
    pub fn drop_rest_of_running_click(&mut self) {
        let Some(batch) = self.running().and_then(batch_id).map(str::to_string) else {
            return;
        };
        self.items.retain(|item| {
            item.status != QueuedBuildStatus::Pending || batch_id(item) != Some(batch.as_str())
        });
    }

    /// Whether a later step of the same click uploads the package this build makes or sends.
    pub fn is_package_needed_later(&self, item: &QueuedBuild) -> bool {
        self.items.iter().any(|other| {
            other.status == QueuedBuildStatus::Pending
                && other.id != item.id
                && other.source == Some(BuildSource::Batch)
                && other.batch.is_some()
                && batch_id(other) == batch_id(item)
                && other.overrides.platform == item.overrides.platform
                && other.overrides.configuration == item.overrides.configuration
        })
    }

    /// Fixes the version of the builds of a batch still in the queue. The first pin wins.
    pub fn pin_batch_version(&mut self, batch_id: &str, version: &BuildVersionPin) {
        for batch in self.items.iter_mut().filter_map(|item| item.batch.as_mut()) {
            if batch.id == batch_id && batch.version.is_none() {
                batch.version = Some(version.clone());
            }
        }
    }

    /// Fixes the commit the rest of a click builds, so its builds never come from different sources.
    pub fn pin_batch_commit(&mut self, batch_id: &str, commit: &str) {
        for batch in self.items.iter_mut().filter_map(|item| item.batch.as_mut()) {
            if batch.id == batch_id && batch.commit.is_none() {
                batch.commit = Some(commit.to_string());
            }
        }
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
        let finished = self.items.remove(index);
        let is_sibling = |item: &QueuedBuild| {
            finished.batch.is_some() && batch_id(item) == batch_id(&finished)
        };

        if cancelled {
            let skips_to_sibling = self
                .items
                .iter()
                .find(|item| item.status == QueuedBuildStatus::Pending)
                .is_some_and(is_sibling);
            if !skips_to_sibling && self.pause_waiting("cancelled") {
                return QueueCompletion::PausedAfterCancel;
            }
            return QueueCompletion::Continue;
        }
        if !ok && self.stop_on_failure {
            for item in self.items.iter_mut().filter(|item| is_sibling(item)) {
                item.immediate = false;
            }
            if self.pause_waiting("failure") {
                return QueueCompletion::PausedAfterFailure;
            }
        }
        QueueCompletion::Continue
    }

    /// Pauses the queue if any build in it would wait. Builds started by hand never do.
    fn pause_waiting(&mut self, reason: &str) -> bool {
        let has_waiting = self
            .items
            .iter()
            .any(|item| item.status == QueuedBuildStatus::Pending && !item.immediate);
        if has_waiting {
            self.paused = true;
            self.paused_reason = Some(reason.to_string());
        }
        has_waiting
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{BuildConfiguration, PipelineActionMode, ScheduleBuildOverrides};

    fn request(profile: &str) -> EnqueueBuildRequest {
        EnqueueBuildRequest::new(
            profile,
            PipelineActionMode::FullPipeline,
            ScheduleBuildOverrides::default(),
        )
    }

    fn waiting(profile: &str, batch: Option<BuildBatch>) -> NewQueuedBuild {
        NewQueuedBuild {
            request: request(profile),
            profile_name: profile.to_string(),
            trigger: BuildTrigger::queue(),
            batch,
            immediate: false,
        }
    }

    fn batch(id: &str) -> Option<BuildBatch> {
        Some(BuildBatch { id: id.to_string(), ..Default::default() })
    }

    /// One click with a build per name, as if made by hand.
    fn click(batch_id: &str, names: &[&str]) -> Vec<NewQueuedBuild> {
        names
            .iter()
            .map(|name| NewQueuedBuild { immediate: true, ..waiting(name, batch(batch_id)) })
            .collect()
    }

    fn queue_with(profiles: &[&str]) -> BuildQueue {
        let mut queue = BuildQueue::default();
        for p in profiles {
            queue.enqueue(waiting(p, None));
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
    fn knows_when_a_click_goes_on_after_a_run() {
        let mut queue = BuildQueue::default();
        queue.set_paused(true);
        let first = queue.start_now(click("release", &["a", "b"]), "run-1").unwrap();
        queue.complete("run-1", false, false);
        assert!(queue.continues_click_of(&first));

        let second = queue.take_next().unwrap();
        queue.attach_run(&second.id, "run-2");
        queue.enqueue(waiting("c", None));
        queue.complete("run-2", true, false);
        assert!(!queue.continues_click_of(&second));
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
        assert!(queue.has_pending(&request("b")));
        assert!(!queue.has_pending(&request("a")));
        let other_package = EnqueueBuildRequest {
            source: Some(BuildSource::Path { path: "D:\\Build.zip".to_string() }),
            ..request("b")
        };
        assert!(!queue.has_pending(&other_package));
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
    fn a_click_runs_ahead_of_the_queue_even_when_it_is_paused() {
        let mut queue = queue_with(&["waiting"]);
        queue.set_paused(true);

        let first = queue.start_now(click("click", &["shipping", "development"]), "run-1").unwrap();
        assert_eq!(first.profile_id, "shipping");
        assert_eq!(first.run_id.as_deref(), Some("run-1"));
        assert_eq!(order(&queue), vec!["shipping", "development", "waiting"]);

        assert_eq!(queue.complete("run-1", true, false), QueueCompletion::Continue);
        let second = queue.take_next().unwrap();
        assert_eq!(second.profile_id, "development");
        queue.attach_run(&second.id, "run-2");
        queue.complete("run-2", true, false);
        assert!(queue.take_next().is_none());
        assert!(queue.is_paused());
    }

    #[test]
    fn a_click_waits_its_turn_when_something_is_running() {
        let mut queue = queue_with(&["a", "b"]);
        let running = queue.take_next().unwrap();
        queue.attach_run(&running.id, "run-1");

        assert!(queue.start_now(click("click", &["shipping"]), "run-2").is_none());
        assert_eq!(order(&queue), vec!["a", "b", "shipping"]);
        assert_eq!(queue.complete("run-1", false, true), QueueCompletion::PausedAfterCancel);
        assert_eq!(queue.take_next().unwrap().profile_id, "shipping");
    }

    #[test]
    fn one_failure_does_not_stop_the_rest_of_the_click() {
        let mut queue = BuildQueue::default();
        queue.start_now(click("click", &["shipping", "development"]), "run-1").unwrap();
        assert_eq!(queue.complete("run-1", false, false), QueueCompletion::Continue);
        assert_eq!(queue.take_next().unwrap().profile_id, "development");

        let mut strict = BuildQueue::default();
        strict.set_stop_on_failure(true);
        strict.start_now(click("click", &["shipping", "development"]), "run-1").unwrap();
        assert_eq!(strict.complete("run-1", false, false), QueueCompletion::PausedAfterFailure);
        assert!(strict.take_next().is_none());
    }

    #[test]
    fn cancelling_can_drop_the_click_or_skip_one_build() {
        let start = || {
            let mut queue = queue_with(&["waiting"]);
            queue.start_now(click("click", &["shipping", "development"]), "run-1").unwrap();
            queue
        };

        let mut skipped = start();
        assert_eq!(skipped.complete("run-1", false, true), QueueCompletion::Continue);
        assert_eq!(skipped.take_next().unwrap().profile_id, "development");

        let mut dropped = start();
        dropped.drop_rest_of_running_click();
        assert_eq!(order(&dropped), vec!["shipping", "waiting"]);
        assert_eq!(dropped.complete("run-1", false, true), QueueCompletion::PausedAfterCancel);
        assert!(dropped.take_next().is_none());
    }

    #[test]
    fn a_click_that_cannot_start_leaves_nothing_behind() {
        let mut queue = queue_with(&["waiting"]);
        let first = queue.start_now(click("click", &["shipping", "development"]), "run-1").unwrap();
        queue.drop_click(&first);
        assert_eq!(order(&queue), vec!["waiting"]);

        let first = queue
            .start_now(vec![NewQueuedBuild { immediate: true, ..waiting("single", None) }], "run-2")
            .unwrap();
        queue.drop_click(&first);
        assert_eq!(order(&queue), vec!["waiting"]);
    }

    #[test]
    fn a_package_is_kept_while_a_later_upload_needs_it() {
        let of = |configuration: BuildConfiguration, source: Option<BuildSource>| {
            let mut new = waiting("game", batch("click"));
            new.request.overrides.configuration = Some(configuration);
            new.request.source = source;
            new
        };
        let mut queue = BuildQueue::default();
        let built = queue
            .start_now(
                vec![
                    of(BuildConfiguration::Shipping, None),
                    of(BuildConfiguration::Development, None),
                    of(BuildConfiguration::Shipping, Some(BuildSource::Batch)),
                ],
                "run-1",
            )
            .unwrap();
        assert!(queue.is_package_needed_later(&built));

        queue.complete("run-1", true, false);
        let development = queue.take_next().unwrap();
        assert!(!queue.is_package_needed_later(&development));
        queue.drop_item(&development.id);
        let upload = queue.take_next().unwrap();
        assert!(!queue.is_package_needed_later(&upload));
    }

    #[test]
    fn pins_reach_only_their_batch_and_survive_a_restart() {
        let mut queue = BuildQueue::default();
        for (profile, group) in [("a", batch("one")), ("a", batch("one")), ("b", batch("two")), ("c", None)] {
            queue.enqueue(waiting(profile, group));
        }

        queue.pin_batch_version("one", &pin(21));
        queue.pin_batch_version("one", &pin(22));
        queue.pin_batch_commit("one", "abc");
        queue.pin_batch_commit("one", "def");

        let pinned: Vec<(Option<u32>, Option<String>)> = BuildQueue::from_snapshot(queue.snapshot())
            .snapshot()
            .items
            .into_iter()
            .map(|item| {
                let batch = item.batch.unwrap_or_default();
                (batch.version.map(|v| v.build_number), batch.commit)
            })
            .collect();
        let first = (Some(21), Some("abc".to_string()));
        assert_eq!(pinned, vec![first.clone(), first, (None, None), (None, None)]);
    }

    #[test]
    fn a_click_interrupted_by_a_restart_waits_for_the_user() {
        let mut queue = BuildQueue::default();
        queue.start_now(click("click", &["shipping", "development"]), "run-1").unwrap();
        let mut restored = BuildQueue::from_snapshot(queue.snapshot());
        assert!(restored.take_next().is_none());
        restored.set_paused(false);
        assert_eq!(restored.take_next().unwrap().profile_id, "shipping");
    }
}
