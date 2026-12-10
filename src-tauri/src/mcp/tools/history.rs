use super::super::args::ToolArgs;
use super::super::registry::{object_schema, ToolContext, ToolRegistry, ToolRisk, ToolSpec};
use super::to_value;
use crate::models::{BuildHistoryEntry, BuildStatus};
use crate::services::{history, run_blocking};
use serde_json::{json, Value};

const DEFAULT_HISTORY_LIMIT: usize = 20;
const DEFAULT_LOG_TAIL_LINES: usize = 200;
const MAX_LOG_TAIL_LINES: usize = 2000;

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "history_list",
            title: "Histórico de builds",
            description: "Most recent builds first: status, duration, version, platform, branch/commit, output size, Steam upload info and error message.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string", "description": "Only builds of this profile." },
                    "status": { "type": "string", "enum": ["success", "failed", "cancelled"] },
                    "limit": { "type": "integer", "minimum": 1, "maximum": 200, "default": DEFAULT_HISTORY_LIMIT }
                }),
                &[],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { list_history(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "history_get_log",
            title: "Log de uma build",
            description: "Error/warning summary plus the last lines of a build log. Use it to diagnose failures and slow stages.",
            input_schema: object_schema(
                json!({
                    "entryId": { "type": "string", "description": "History entry id from history_list." },
                    "tailLines": { "type": "integer", "minimum": 0, "maximum": MAX_LOG_TAIL_LINES, "default": DEFAULT_LOG_TAIL_LINES }
                }),
                &["entryId"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { get_log(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "history_compare_runs",
            title: "Comparar duas builds",
            description: "Compares two builds of the history: total duration, output size, time per stage (from the log), what changed (version, engine, platform, configuration, branch/commit, variant, maps, stages) and errors/warnings that are new or resolved. \
Without baseEntryId the base is the previous successful build of the same profile. Use it to explain regressions and to back build optimization proposals with numbers.",
            input_schema: object_schema(
                json!({
                    "entryId": { "type": "string", "description": "Build being judged (usually the newest)." },
                    "baseEntryId": { "type": "string", "description": "Reference build. Defaults to the previous successful build of the same profile." }
                }),
                &["entryId"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { compare_runs(&ctx, args).await },
    );
}

async fn load_history(ctx: &ToolContext) -> Result<Vec<BuildHistoryEntry>, String> {
    let service = ctx.state().history();
    run_blocking(move || service.list()).await
}

fn matches_filters(
    entry: &BuildHistoryEntry,
    profile_id: Option<&str>,
    status: Option<&BuildStatus>,
) -> bool {
    profile_id.is_none_or(|id| entry.profile_id == id) && status.is_none_or(|s| &entry.status == s)
}

async fn list_history(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile_id = args.optional_str("profileId");
    let status: Option<BuildStatus> = args.optional_as("status")?;
    let limit = args
        .optional_usize("limit")
        .unwrap_or(DEFAULT_HISTORY_LIMIT)
        .clamp(1, 200);
    let entries: Vec<BuildHistoryEntry> = load_history(ctx)
        .await?
        .into_iter()
        .filter(|e| matches_filters(e, profile_id.as_deref(), status.as_ref()))
        .take(limit)
        .collect();
    Ok(json!({ "entries": to_value(&entries)? }))
}

pub(crate) async fn find_entry(
    ctx: &ToolContext,
    entry_id: &str,
) -> Result<BuildHistoryEntry, String> {
    load_history(ctx)
        .await?
        .into_iter()
        .find(|e| e.id == entry_id)
        .ok_or_else(|| format!("Build não encontrada no histórico: {entry_id}"))
}

async fn get_log(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let entry = find_entry(ctx, &args.required_str("entryId")?).await?;
    let tail_lines = args
        .optional_usize("tailLines")
        .unwrap_or(DEFAULT_LOG_TAIL_LINES)
        .min(MAX_LOG_TAIL_LINES);
    let log_path = entry.log_file_path.clone();
    let (content, summary) = run_blocking(move || {
        let content = history::read_log_file(&log_path)?;
        let summary = crate::log_summary::summarize_log(&content);
        Ok((content, summary))
    })
    .await?;
    Ok(json!({
        "entryId": entry.id,
        "status": to_value(&entry.status)?,
        "totalLines": content.lines().count(),
        "summary": to_value(&summary)?,
        "tail": tail(&content, tail_lines),
    }))
}

/// History is newest first, so the previous build of a profile is the next matching entry after `entry_id`.
fn previous_build<'a>(
    history: &'a [BuildHistoryEntry],
    entry_id: &str,
) -> Option<&'a BuildHistoryEntry> {
    let index = history.iter().position(|e| e.id == entry_id)?;
    let profile_id = &history[index].profile_id;
    let older = || history[index + 1..].iter().filter(|e| &e.profile_id == profile_id);
    older()
        .find(|e| e.status == BuildStatus::Success)
        .or_else(|| older().next())
}

async fn compare_runs(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let entry_id = args.required_str("entryId")?;
    let history = load_history(ctx).await?;
    let other = history
        .iter()
        .find(|e| e.id == entry_id)
        .ok_or_else(|| format!("Build não encontrada no histórico: {entry_id}"))?
        .clone();
    let base = match args.optional_str("baseEntryId") {
        Some(base_id) => history
            .iter()
            .find(|e| e.id == base_id)
            .ok_or_else(|| format!("Build não encontrada no histórico: {base_id}"))?,
        None => previous_build(&history, &entry_id).ok_or_else(|| {
            "Não há build anterior deste perfil para comparar; informe baseEntryId.".to_string()
        })?,
    }
    .clone();
    run_blocking(move || {
        let base_log = history::read_log_file(&base.log_file_path).ok();
        let other_log = history::read_log_file(&other.log_file_path).ok();
        let mut missing_logs = Vec::new();
        if base_log.is_none() {
            missing_logs.push(base.id.clone());
        }
        if other_log.is_none() {
            missing_logs.push(other.id.clone());
        }
        let comparison = crate::build_compare::compare_runs(
            &base,
            base_log.as_deref().unwrap_or_default(),
            &other,
            other_log.as_deref().unwrap_or_default(),
        );
        Ok(json!({
            "comparison": to_value(&comparison)?,
            "missingLogs": missing_logs,
        }))
    })
    .await
}

fn tail(content: &str, lines: usize) -> String {
    let all: Vec<&str> = content.lines().collect();
    all[all.len().saturating_sub(lines)..].join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str, profile_id: &str, status: BuildStatus) -> BuildHistoryEntry {
        let mut raw = json!({
            "id": id, "profileId": profile_id, "profileName": "", "projectName": "",
            "startedAt": "", "finishedAt": "", "durationSecs": 0.0, "author": "",
            "gitBranch": "", "gitCommit": "", "gitCommitSubject": "", "version": "",
            "buildNumber": 0, "engineVersion": "", "platform": "", "configuration": "",
            "outputPath": "", "zipPath": null, "outputSizeBytes": 0, "steamUploaded": false,
            "steamAppId": null, "steamBuildId": null, "steamBranch": null, "steamPreview": false,
            "stagesExecuted": [], "status": "success", "errorMessage": null, "logFilePath": ""
        });
        raw["status"] = serde_json::to_value(status).unwrap();
        serde_json::from_value(raw).unwrap()
    }

    #[test]
    fn previous_build_prefers_older_success_of_same_profile() {
        let history = vec![
            entry("new", "p", BuildStatus::Success),
            entry("other-profile", "q", BuildStatus::Success),
            entry("failed", "p", BuildStatus::Failed),
            entry("ok", "p", BuildStatus::Success),
        ];
        assert_eq!(previous_build(&history, "new").map(|e| e.id.as_str()), Some("ok"));
        assert_eq!(previous_build(&history, "failed").map(|e| e.id.as_str()), Some("ok"));
        assert!(previous_build(&history, "ok").is_none());
        assert!(previous_build(&history, "missing").is_none());
        let only_failures = vec![
            entry("b", "p", BuildStatus::Success),
            entry("a", "p", BuildStatus::Failed),
        ];
        assert_eq!(previous_build(&only_failures, "b").map(|e| e.id.as_str()), Some("a"));
    }

    #[test]
    fn tail_keeps_last_lines() {
        assert_eq!(tail("a\nb\nc", 2), "b\nc");
        assert_eq!(tail("a\nb", 10), "a\nb");
        assert_eq!(tail("a\nb", 0), "");
    }
}
