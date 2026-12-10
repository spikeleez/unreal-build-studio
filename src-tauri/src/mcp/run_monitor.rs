use crate::models::{BuildTrigger, LogLineEvent, PipelineActionMode, PipelineProgressEvent};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::sync::{Arc, Mutex, MutexGuard};
use tauri::{AppHandle, Listener};

const LOG_CAPACITY: usize = 200;
const FINISHED_CAPACITY: usize = 10;

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RunStarted {
    pub(crate) run_id: String,
    pub(crate) profile_id: String,
    pub(crate) profile_name: String,
    pub(crate) mode: PipelineActionMode,
    pub(crate) trigger: BuildTrigger,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct FinishedHistoryRef {
    id: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RunFinished {
    pub(crate) run_id: String,
    pub(crate) ok: bool,
    #[serde(default)]
    pub(crate) error: Option<String>,
    #[serde(default)]
    history_entry: Option<FinishedHistoryRef>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RunLogLine {
    pub(crate) timestamp: String,
    pub(crate) stage: String,
    pub(crate) level: String,
    pub(crate) text: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ActiveRunView {
    pub(crate) run_id: String,
    pub(crate) profile_id: String,
    pub(crate) profile_name: String,
    pub(crate) mode: PipelineActionMode,
    pub(crate) trigger: BuildTrigger,
    pub(crate) started_at: String,
    pub(crate) stage: String,
    pub(crate) stage_index: usize,
    pub(crate) total_stages: usize,
    pub(crate) percent: u8,
    pub(crate) message: String,
    #[serde(skip)]
    status: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FinishedRunView {
    pub(crate) run_id: String,
    pub(crate) profile_id: String,
    pub(crate) profile_name: String,
    pub(crate) ok: bool,
    pub(crate) status: String,
    pub(crate) error: Option<String>,
    pub(crate) history_id: Option<String>,
    pub(crate) finished_at: String,
}

/// Mirrors the pipeline events into a queryable snapshot: the run in progress,
/// the tail of its log and the last few results.
#[derive(Debug, Default)]
pub(crate) struct RunTracker {
    active: Option<ActiveRunView>,
    log_run_id: Option<String>,
    log: VecDeque<RunLogLine>,
    finished: VecDeque<FinishedRunView>,
}

impl RunTracker {
    pub(crate) fn on_started(&mut self, event: RunStarted, now: String) {
        self.log.clear();
        self.log_run_id = Some(event.run_id.clone());
        self.active = Some(ActiveRunView {
            run_id: event.run_id,
            profile_id: event.profile_id,
            profile_name: event.profile_name,
            mode: event.mode,
            trigger: event.trigger,
            started_at: now,
            stage: String::new(),
            stage_index: 0,
            total_stages: 0,
            percent: 0,
            message: String::new(),
            status: None,
        });
    }

    pub(crate) fn on_progress(&mut self, event: PipelineProgressEvent) {
        let Some(active) = self.active.as_mut().filter(|a| a.run_id == event.run_id) else {
            return;
        };
        active.stage = event.stage;
        active.stage_index = event.stage_index;
        active.total_stages = event.total_stages;
        active.percent = event.percent;
        active.message = event.message;
        if event.status.is_some() {
            active.status = event.status;
        }
    }

    pub(crate) fn on_log(&mut self, event: LogLineEvent) {
        if self.log_run_id.as_deref() != Some(event.run_id.as_str()) {
            return;
        }
        if self.log.len() == LOG_CAPACITY {
            self.log.pop_front();
        }
        self.log.push_back(RunLogLine {
            timestamp: event.timestamp,
            stage: event.stage,
            level: event.level,
            text: event.text,
        });
    }

    pub(crate) fn on_finished(&mut self, event: RunFinished, now: String) {
        let active = self.active.take_if(|a| a.run_id == event.run_id);
        let status = active
            .as_ref()
            .and_then(|a| a.status.clone())
            .unwrap_or_else(|| if event.ok { "success" } else { "failed" }.to_string());
        let (profile_id, profile_name) = active
            .map(|a| (a.profile_id, a.profile_name))
            .unwrap_or_default();
        if self.finished.len() == FINISHED_CAPACITY {
            self.finished.pop_front();
        }
        self.finished.push_back(FinishedRunView {
            run_id: event.run_id,
            profile_id,
            profile_name,
            ok: event.ok,
            status,
            error: event.error,
            history_id: event.history_entry.map(|h| h.id),
            finished_at: now,
        });
    }

    pub(crate) fn active(&self) -> Option<&ActiveRunView> {
        self.active.as_ref()
    }

    pub(crate) fn finished(&self, run_id: &str) -> Option<&FinishedRunView> {
        self.finished.iter().rev().find(|f| f.run_id == run_id)
    }

    pub(crate) fn last_finished(&self) -> Option<&FinishedRunView> {
        self.finished.back()
    }

    pub(crate) fn log_tail(&self, run_id: &str, lines: usize) -> Vec<RunLogLine> {
        if self.log_run_id.as_deref() != Some(run_id) {
            return Vec::new();
        }
        let skip = self.log.len().saturating_sub(lines);
        self.log.iter().skip(skip).cloned().collect()
    }
}

#[derive(Clone, Default)]
pub(crate) struct RunMonitor {
    tracker: Arc<Mutex<RunTracker>>,
}

impl RunMonitor {
    pub(crate) fn install(&self, app: &AppHandle) {
        self.listen(app, "pipeline-started", |t, e: RunStarted| {
            t.on_started(e, now())
        });
        self.listen(app, "pipeline-progress", |t, e: PipelineProgressEvent| {
            t.on_progress(e)
        });
        self.listen(app, "pipeline-log", |t, e: LogLineEvent| t.on_log(e));
        self.listen(app, "pipeline-finished", |t, e: RunFinished| {
            t.on_finished(e, now())
        });
    }

    fn listen<E, F>(&self, app: &AppHandle, event: &str, apply: F)
    where
        E: DeserializeOwned,
        F: Fn(&mut RunTracker, E) + Send + Sync + 'static,
    {
        let tracker = Arc::clone(&self.tracker);
        app.listen_any(event, move |raw| {
            if let Ok(payload) = serde_json::from_str::<E>(raw.payload()) {
                apply(&mut lock(&tracker), payload);
            }
        });
    }

    pub(crate) fn read<R>(&self, f: impl FnOnce(&RunTracker) -> R) -> R {
        f(&lock(&self.tracker))
    }
}

fn lock(tracker: &Mutex<RunTracker>) -> MutexGuard<'_, RunTracker> {
    tracker.lock().unwrap_or_else(|p| p.into_inner())
}

fn now() -> String {
    chrono::Utc::now().to_rfc3339()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn started(run_id: &str) -> RunStarted {
        RunStarted {
            run_id: run_id.to_string(),
            profile_id: "p1".to_string(),
            profile_name: "Shipping".to_string(),
            mode: PipelineActionMode::FullPipeline,
            trigger: BuildTrigger::mcp("claude-code"),
        }
    }

    fn log(run_id: &str, text: &str) -> LogLineEvent {
        LogLineEvent {
            run_id: run_id.to_string(),
            timestamp: "10:00:00".to_string(),
            stage: "unreal".to_string(),
            level: "info".to_string(),
            text: text.to_string(),
        }
    }

    fn progress(run_id: &str, percent: u8, status: Option<&str>) -> PipelineProgressEvent {
        PipelineProgressEvent {
            run_id: run_id.to_string(),
            stage: "Unreal".to_string(),
            stage_index: 2,
            total_stages: 3,
            percent,
            message: "Cozinhando".to_string(),
            running: status.is_none(),
            status: status.map(str::to_string),
        }
    }

    #[test]
    fn tracks_progress_log_and_result_of_the_current_run() {
        let mut tracker = RunTracker::default();
        tracker.on_started(started("r1"), "t0".to_string());
        tracker.on_progress(progress("r1", 40, None));
        tracker.on_progress(progress("other", 99, None));
        tracker.on_log(log("r1", "a"));
        tracker.on_log(log("other", "x"));
        tracker.on_log(log("r1", "b"));

        let active = tracker.active().map(|a| (a.percent, a.stage_index));
        assert_eq!(active, Some((40, 2)));
        let tail: Vec<String> = tracker
            .log_tail("r1", 1)
            .into_iter()
            .map(|l| l.text)
            .collect();
        assert_eq!(tail, vec!["b".to_string()]);

        tracker.on_progress(progress("r1", 100, Some("cancelled")));
        tracker.on_finished(
            RunFinished {
                run_id: "r1".to_string(),
                ok: false,
                error: Some("Cancelado".to_string()),
                history_entry: Some(FinishedHistoryRef {
                    id: "h1".to_string(),
                }),
            },
            "t1".to_string(),
        );
        assert!(tracker.active().is_none());
        let finished = tracker.finished("r1").cloned();
        assert_eq!(
            finished.as_ref().map(|f| f.status.as_str()),
            Some("cancelled")
        );
        assert_eq!(
            finished.as_ref().and_then(|f| f.history_id.as_deref()),
            Some("h1")
        );
        assert_eq!(
            finished.map(|f| f.profile_name),
            Some("Shipping".to_string())
        );
        assert_eq!(tracker.log_tail("r1", 10).len(), 2);
    }

    #[test]
    fn log_and_history_are_bounded() {
        let mut tracker = RunTracker::default();
        tracker.on_started(started("r1"), String::new());
        for i in 0..(LOG_CAPACITY + 5) {
            tracker.on_log(log("r1", &i.to_string()));
        }
        assert_eq!(tracker.log_tail("r1", usize::MAX).len(), LOG_CAPACITY);
        for i in 0..(FINISHED_CAPACITY + 3) {
            tracker.on_finished(
                RunFinished {
                    run_id: format!("x{i}"),
                    ok: true,
                    error: None,
                    history_entry: None,
                },
                String::new(),
            );
        }
        assert!(tracker.finished("x0").is_none());
        assert_eq!(
            tracker.last_finished().map(|f| f.run_id.as_str()),
            Some(format!("x{}", FINISHED_CAPACITY + 2).as_str())
        );
        assert_eq!(
            tracker.last_finished().map(|f| f.status.as_str()),
            Some("success")
        );
    }

    #[test]
    fn finished_payload_from_the_launcher_parses() {
        let raw = r#"{"runId":"r9","ok":true,"error":null,"historyEntry":{"id":"h9","status":"success"}}"#;
        let parsed: RunFinished = serde_json::from_str(raw).expect("payload");
        assert_eq!(parsed.history_entry.map(|h| h.id), Some("h9".to_string()));
    }
}
