use crate::log_summary::{stage_timings, summarize_log, StageTiming};
use crate::models::{BuildHistoryEntry, LogIssue};
use serde::Serialize;
use std::collections::HashSet;

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MetricDelta {
    pub base: f64,
    pub other: f64,
    pub delta: f64,
    pub delta_percent: Option<f64>,
}

impl MetricDelta {
    fn new(base: f64, other: f64) -> Self {
        let delta = other - base;
        let delta_percent = (base.abs() > f64::EPSILON).then(|| round1(delta / base * 100.0));
        Self {
            base,
            other,
            delta,
            delta_percent,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StageDelta {
    pub stage: String,
    pub base_secs: Option<u64>,
    pub other_secs: Option<u64>,
    pub delta_secs: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FieldChange {
    pub field: &'static str,
    pub base: String,
    pub other: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct IssueCounts {
    pub base_errors: usize,
    pub other_errors: usize,
    pub base_warnings: usize,
    pub other_warnings: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RunComparison {
    pub base_id: String,
    pub other_id: String,
    pub duration_secs: MetricDelta,
    pub output_size_bytes: MetricDelta,
    pub stages: Vec<StageDelta>,
    pub context_changes: Vec<FieldChange>,
    pub issue_counts: IssueCounts,
    pub new_errors: Vec<LogIssue>,
    pub new_warnings: Vec<LogIssue>,
    pub resolved_warnings: Vec<String>,
}

/// Compares two builds: `base` is the reference (usually the older run), `other` the one being judged.
pub fn compare_runs(
    base: &BuildHistoryEntry,
    base_log: &str,
    other: &BuildHistoryEntry,
    other_log: &str,
) -> RunComparison {
    let base_summary = summarize_log(base_log);
    let other_summary = summarize_log(other_log);
    let base_warning_texts: HashSet<&str> = base_summary
        .warnings
        .iter()
        .map(|w| w.text.as_str())
        .collect();
    let other_warning_texts: HashSet<&str> = other_summary
        .warnings
        .iter()
        .map(|w| w.text.as_str())
        .collect();
    let base_error_texts: HashSet<&str> = base_summary
        .errors
        .iter()
        .map(|e| e.text.as_str())
        .collect();

    RunComparison {
        base_id: base.id.clone(),
        other_id: other.id.clone(),
        duration_secs: MetricDelta::new(round1(base.duration_secs), round1(other.duration_secs)),
        output_size_bytes: MetricDelta::new(
            base.output_size_bytes as f64,
            other.output_size_bytes as f64,
        ),
        stages: stage_deltas(&stage_timings(base_log), &stage_timings(other_log)),
        context_changes: context_changes(base, other),
        issue_counts: IssueCounts {
            base_errors: base_summary.error_count,
            other_errors: other_summary.error_count,
            base_warnings: base_summary.warning_count,
            other_warnings: other_summary.warning_count,
        },
        new_errors: other_summary
            .errors
            .iter()
            .filter(|e| !base_error_texts.contains(e.text.as_str()))
            .cloned()
            .collect(),
        new_warnings: other_summary
            .warnings
            .iter()
            .filter(|w| !base_warning_texts.contains(w.text.as_str()))
            .cloned()
            .collect(),
        resolved_warnings: base_summary
            .warnings
            .iter()
            .filter(|w| !other_warning_texts.contains(w.text.as_str()))
            .map(|w| w.text.clone())
            .collect(),
    }
}

fn stage_deltas(base: &[StageTiming], other: &[StageTiming]) -> Vec<StageDelta> {
    let mut stages: Vec<&str> = other.iter().map(|t| t.stage.as_str()).collect();
    for timing in base {
        if !stages.contains(&timing.stage.as_str()) {
            stages.push(&timing.stage);
        }
    }
    let seconds_of = |list: &[StageTiming], stage: &str| {
        list.iter()
            .find(|t| t.stage == stage)
            .map(|t| t.duration_secs)
    };
    stages
        .into_iter()
        .map(|stage| {
            let base_secs = seconds_of(base, stage);
            let other_secs = seconds_of(other, stage);
            let delta_secs = match (base_secs, other_secs) {
                (Some(b), Some(o)) => Some(o as i64 - b as i64),
                _ => None,
            };
            StageDelta {
                stage: stage.to_string(),
                base_secs,
                other_secs,
                delta_secs,
            }
        })
        .collect()
}

type FieldReader = fn(&BuildHistoryEntry) -> String;

fn context_changes(base: &BuildHistoryEntry, other: &BuildHistoryEntry) -> Vec<FieldChange> {
    let fields: [(&'static str, FieldReader); 9] = [
        ("version", |e| e.version.clone()),
        ("engineVersion", |e| e.engine_version.clone()),
        ("platform", |e| e.platform.clone()),
        ("configuration", |e| e.configuration.clone()),
        ("gitBranch", |e| e.git_branch.clone()),
        ("gitCommit", |e| e.git_commit.clone()),
        ("configVariant", |e| {
            e.config_variant.clone().unwrap_or_default()
        }),
        ("mapsUsed", |e| e.maps_used.join(", ")),
        ("stagesExecuted", |e| e.stages_executed.join(", ")),
    ];
    fields
        .iter()
        .filter_map(|(field, read)| {
            let (base_value, other_value) = (read(base), read(other));
            (base_value != other_value).then_some(FieldChange {
                field,
                base: base_value,
                other: other_value,
            })
        })
        .collect()
}

fn round1(value: f64) -> f64 {
    (value * 10.0).round() / 10.0
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str, duration: f64, size: u64, version: &str) -> BuildHistoryEntry {
        let raw = serde_json::json!({
            "id": id, "profileId": "p", "profileName": "P", "projectName": "Game",
            "startedAt": "", "finishedAt": "", "durationSecs": duration, "author": "",
            "gitBranch": "main", "gitCommit": "abc", "gitCommitSubject": "", "version": version,
            "buildNumber": 1, "engineVersion": "5.4", "platform": "Win64", "configuration": "Shipping",
            "outputPath": "", "zipPath": null, "outputSizeBytes": size, "steamUploaded": false,
            "steamAppId": null, "steamBuildId": null, "steamBranch": null, "steamPreview": false,
            "stagesExecuted": ["git", "unreal"], "status": "success", "errorMessage": null,
            "logFilePath": ""
        });
        serde_json::from_value(raw).unwrap()
    }

    #[test]
    fn compares_metrics_stages_context_and_issues() {
        let base_log = "\
[10:00:00] [git] [info] fetch
[10:00:10] [unreal] [warn] LogA: Warning: old
[10:10:10] [unreal] [warn] LogB: Warning: shared
[10:10:20] [zip] [info] done";
        let other_log = "\
[11:00:00] [git] [info] fetch
[11:00:05] [unreal] [warn] LogB: Warning: shared
[11:12:05] [unreal] [warn] LogC: Warning: new
[11:12:05] [unreal] [error] LogC: Error: broken";
        let comparison = compare_runs(
            &entry("a", 620.0, 1000, "1.0.0"),
            base_log,
            &entry("b", 725.0, 1500, "1.0.1"),
            other_log,
        );

        assert_eq!(comparison.duration_secs.delta, 105.0);
        assert_eq!(comparison.output_size_bytes.delta_percent, Some(50.0));
        assert_eq!(
            comparison.stages,
            vec![
                StageDelta {
                    stage: "git".to_string(),
                    base_secs: Some(10),
                    other_secs: Some(5),
                    delta_secs: Some(-5)
                },
                StageDelta {
                    stage: "unreal".to_string(),
                    base_secs: Some(610),
                    other_secs: Some(720),
                    delta_secs: Some(110)
                },
                StageDelta {
                    stage: "zip".to_string(),
                    base_secs: Some(0),
                    other_secs: None,
                    delta_secs: None
                },
            ]
        );
        assert_eq!(
            comparison.context_changes,
            vec![FieldChange {
                field: "version",
                base: "1.0.0".to_string(),
                other: "1.0.1".to_string()
            }]
        );
        assert_eq!(comparison.new_warnings.len(), 1);
        assert_eq!(comparison.new_warnings[0].text, "LogC: Warning: new");
        assert_eq!(
            comparison.resolved_warnings,
            vec!["LogA: Warning: old".to_string()]
        );
        assert_eq!(comparison.new_errors.len(), 1);
        assert_eq!(comparison.issue_counts.other_warnings, 2);
    }

    #[test]
    fn percent_is_omitted_when_base_is_zero() {
        assert_eq!(MetricDelta::new(0.0, 10.0).delta_percent, None);
        assert_eq!(MetricDelta::new(200.0, 150.0).delta_percent, Some(-25.0));
    }
}
