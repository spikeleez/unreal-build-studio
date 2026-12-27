use super::super::args::ToolArgs;
use super::super::host::McpHost;
use super::super::registry::{
    object_schema, ApprovalDraft, ToolContext, ToolRegistry, ToolRisk, ToolSpec,
};
use super::super::run_monitor::RunMonitor;
use super::outputs::resolve_source;
use super::run_requests::{mode_label, mode_schema, plan_from_args, run_schema};
use super::{load_profile, to_value};
use crate::discovery;
use crate::models::{BuildTrigger, PipelineActionMode};
use crate::services::{previews, run_blocking, runs};
use serde_json::{json, Value};
use std::time::{Duration, Instant};
use tauri::Manager;

const DEFAULT_LOG_LINES: usize = 30;
const MAX_LOG_LINES: usize = 200;
const DEFAULT_WAIT_SECONDS: u64 = 50;
const MAX_WAIT_SECONDS: u64 = 600;
const WAIT_POLL: Duration = Duration::from_secs(1);
const BUSY_MESSAGE: &str = "Já existe uma execução em andamento. Use queue_enqueue para rodar depois dela, ou pipeline_cancel.";

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "pipeline_status",
            title: "Status da pipeline",
            description: "The run in progress (profile, mode, trigger, stage, percent, message) with the tail of its log, plus the last finished run.",
            input_schema: object_schema(
                json!({ "logLines": { "type": "integer", "minimum": 0, "maximum": MAX_LOG_LINES, "default": DEFAULT_LOG_LINES } }),
                &[],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { Ok(status(&ctx, &args)) },
    );
    registry.register(
        ToolSpec {
            name: "pipeline_preflight",
            title: "Pré-voo da pipeline",
            description: "Runs the same pre-flight checks the app runs before a build (paths, engine, SDK, credentials present, disk space) without starting anything.",
            input_schema: object_schema(
                json!({ "profileId": { "type": "string" }, "mode": mode_schema() }),
                &["profileId"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { preflight(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "pipeline_preview_commands",
            title: "Prévia dos comandos",
            description: "The exact Unreal (UAT BuildCookRun) command line and the Steam app/depot VDF files the pipeline would use for a profile. Branch and commit default to the project's git state.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "branch": { "type": "string" },
                    "shortCommit": { "type": "string" }
                }),
                &["profileId"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { preview_commands(&ctx, args).await },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "pipeline_start",
            title: "Iniciar pipeline",
            description: "Starts a build for a profile, or a saved sequence of builds, and returns the runId of the first one without waiting. The other builds of a sequence follow in the queue. Overrides apply to this run only. \
The user approves in the app; local runs can be set to 'always allow' per profile, Steam uploads always ask. Only one run at a time: when busy, use queue_enqueue. \
Follow with pipeline_wait or pipeline_status.",
            input_schema: run_schema(),
            risk: ToolRisk::Sensitive,
        },
        |ctx, args| async move { describe_start(&ctx, args).await },
        |ctx, args| async move { start(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "pipeline_wait",
            title: "Aguardar pipeline",
            description: "Waits until a run finishes or the timeout passes, then returns its state and log tail. Sends MCP progress notifications when the request carries a progressToken. \
Call again while finished is false.",
            input_schema: object_schema(
                json!({
                    "runId": { "type": "string", "description": "Defaults to the run in progress." },
                    "timeoutSeconds": { "type": "integer", "minimum": 1, "maximum": MAX_WAIT_SECONDS, "default": DEFAULT_WAIT_SECONDS },
                    "logLines": { "type": "integer", "minimum": 0, "maximum": MAX_LOG_LINES, "default": DEFAULT_LOG_LINES }
                }),
                &[],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { wait(&ctx, args).await },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "pipeline_cancel",
            title: "Cancelar pipeline",
            description: "Cancels the run in progress after the user approves in the app. The builds left in its sequence are dropped too, unless onlyCurrent is true.",
            input_schema: object_schema(
                json!({ "onlyCurrent": { "type": "boolean", "default": false } }),
                &[],
            ),
            risk: ToolRisk::Sensitive,
        },
        |ctx, _args| async move { describe_cancel(&ctx) },
        |ctx, args| async move {
            runs::cancel(ctx.app(), args.optional_as("onlyCurrent")?.unwrap_or(false))?;
            Ok(json!({ "cancelRequested": true }))
        },
    );
}

fn monitor(ctx: &ToolContext) -> RunMonitor {
    ctx.app().state::<McpHost>().runs().clone()
}

fn log_lines(args: &ToolArgs) -> usize {
    args.optional_usize("logLines")
        .unwrap_or(DEFAULT_LOG_LINES)
        .min(MAX_LOG_LINES)
}

fn status(ctx: &ToolContext, args: &ToolArgs) -> Value {
    let lines = log_lines(args);
    let running = ctx.state().has_active_run();
    monitor(ctx).read(|tracker| {
        let active = tracker.active();
        let recent_log = active
            .map(|a| tracker.log_tail(&a.run_id, lines))
            .unwrap_or_default();
        json!({
            "running": running,
            "active": active,
            "recentLog": recent_log,
            "lastFinished": tracker.last_finished(),
        })
    })
}

async fn preflight(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let mode: PipelineActionMode = args
        .optional_as("mode")?
        .unwrap_or(PipelineActionMode::FullPipeline);
    let report = runs::preflight(ctx.state().data_dir.clone(), profile, mode, None).await?;
    to_value(&report)
}

async fn preview_commands(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let branch = args.optional_str("branch");
    let short_commit = args.optional_str("shortCommit");
    let engines = ctx.state().environment.engines().await?;
    let settings_service = ctx.state().settings();
    run_blocking(move || {
        let settings = settings_service.load()?;
        let source = resolve_source(&profile, branch, short_commit);
        let association = discovery::inspect_uproject(&profile.uproject_path)
            .map(|i| i.engine_association)
            .unwrap_or_default();
        let unreal = previews::unreal_command(&engines, &profile, &association, source.context());
        let vdf = previews::steam_vdf(&settings, &profile, source.context());
        Ok(json!({
            "unrealCommand": unreal.as_ref().ok(),
            "unrealCommandError": unreal.err(),
            "steamVdf": to_value(&vdf)?,
            "source": {
                "projectName": source.project_name,
                "branch": source.branch,
                "shortCommit": source.short_commit,
            },
        }))
    })
    .await
}

async fn describe_start(ctx: &ToolContext, args: ToolArgs) -> Result<ApprovalDraft, String> {
    if ctx.state().has_active_run() {
        return Err(BUSY_MESSAGE.to_string());
    }
    let planned = plan_from_args(ctx, &args).await?;
    Ok(planned.approval(format!("Rodar {}", planned.label())))
}

async fn start(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let planned = plan_from_args(ctx, &args).await?;
    let summary = planned.summary();
    let trigger = BuildTrigger::mcp(ctx.client());
    let request = planned.request;
    if let Some(id) = request.sequence_id {
        let receipt = runs::start_click(
            ctx.app().clone(),
            request.profile_id,
            runs::ClickTarget::Sequence { id },
            request.overrides,
            trigger,
        )
        .await?;
        return Ok(json!({ "runId": receipt.run_id, "queued": receipt.queued, "run": summary }));
    }
    let run_id = runs::start(
        ctx.app().clone(),
        runs::RunRequest {
            profile: planned.profile,
            mode: request.mode,
            source: request.source,
            trigger,
            persist_profile: false,
            overrides: request.overrides,
        },
    )
    .await
    .map_err(|e| {
        if ctx.state().has_active_run() {
            BUSY_MESSAGE.to_string()
        } else {
            e
        }
    })?;
    Ok(json!({ "runId": run_id, "queued": false, "run": summary }))
}

async fn wait(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let monitor = monitor(ctx);
    let lines = log_lines(&args);
    let timeout = Duration::from_secs(
        args.optional_usize("timeoutSeconds")
            .and_then(|v| u64::try_from(v).ok())
            .unwrap_or(DEFAULT_WAIT_SECONDS)
            .clamp(1, MAX_WAIT_SECONDS),
    );
    let run_id = match args.optional_str("runId") {
        Some(id) => id,
        None => monitor
            .read(|t| t.active().map(|a| a.run_id.clone()))
            .ok_or_else(|| "Nenhuma execução em andamento.".to_string())?,
    };

    let started = Instant::now();
    let mut last_reported: Option<(u8, String)> = None;
    loop {
        let snapshot = monitor.read(|tracker| {
            let finished = tracker.finished(&run_id).cloned();
            let active = tracker.active().filter(|a| a.run_id == run_id).cloned();
            (finished, active, tracker.log_tail(&run_id, lines))
        });
        match snapshot {
            (Some(finished), _, log) => {
                return Ok(json!({ "finished": true, "result": finished, "recentLog": log }));
            }
            (None, None, _) => {
                return Err(format!(
                    "Execução {run_id} não encontrada entre as recentes."
                ));
            }
            (None, Some(active), log) => {
                if let Some(progress) = ctx.progress() {
                    let current = (active.percent, active.message.clone());
                    if last_reported.as_ref() != Some(&current) {
                        let message = format!("{} · {}", active.stage, active.message);
                        progress
                            .report(f64::from(active.percent), Some(100.0), &message)
                            .await;
                        last_reported = Some(current);
                    }
                }
                if started.elapsed() >= timeout {
                    return Ok(json!({ "finished": false, "active": active, "recentLog": log }));
                }
            }
        }
        tokio::time::sleep(WAIT_POLL).await;
    }
}

fn describe_cancel(ctx: &ToolContext) -> Result<ApprovalDraft, String> {
    let active = monitor(ctx).read(|t| t.active().cloned());
    let Some(active) = active else {
        if ctx.state().has_active_run() {
            return Ok(ApprovalDraft {
                title: "Cancelar a execução em andamento".to_string(),
                summary: "A build atual será interrompida.".to_string(),
                ..Default::default()
            });
        }
        return Err("Nenhuma pipeline rodando no momento.".to_string());
    };
    Ok(ApprovalDraft {
        title: format!("Cancelar a execução de \"{}\"", active.profile_name),
        summary: "A build atual será interrompida.".to_string(),
        details: vec![
            format!("Modo: {}", mode_label(&active.mode)),
            format!("Iniciada em {}", active.started_at),
            format!("Execução: {}", active.run_id),
        ],
        grant: None,
    })
}
