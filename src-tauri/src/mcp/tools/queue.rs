use super::super::args::ToolArgs;
use super::super::registry::{
    empty_schema, object_schema, ApprovalDraft, ToolContext, ToolRegistry, ToolRisk, ToolSpec,
};
use super::run_requests::{mode_schema, overrides_schema, plan_from_args};
use super::to_value;
use crate::models::{BuildQueueSnapshot, BuildTrigger, EnqueueBuildRequest, QueueMoveDirection};
use crate::queue_dispatcher;
use crate::services::run_blocking;
use serde_json::{json, Value};

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "queue_get",
            title: "Ver fila de builds",
            description: "The build queue: running item, pending items in order, paused state and stop-on-failure.",
            input_schema: empty_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, _args| async move { snapshot(queue_dispatcher::get_build_queue(ctx.app().clone())) },
    );
    registry.register_with_approval(
        ToolSpec {
            name: "queue_enqueue",
            title: "Colocar build na fila",
            description: "Adds a build to the queue; it starts when nothing else is running. Same approval rules as pipeline_start: local builds can be 'always allowed' per profile, Steam uploads always ask.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "mode": mode_schema(),
                    "overrides": overrides_schema()
                }),
                &["profileId"],
            ),
            risk: ToolRisk::Sensitive,
        },
        |ctx, args| async move { describe_enqueue(&ctx, args).await },
        |ctx, args| async move { enqueue(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "queue_remove",
            title: "Remover da fila",
            description: "Removes a pending item from the queue. The running build is not affected; use pipeline_cancel for it.",
            input_schema: object_schema(json!({ "itemId": { "type": "string" } }), &["itemId"]),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move {
            let item_id = args.required_str("itemId")?;
            snapshot(queue_dispatcher::remove_queued_build(ctx.app().clone(), item_id))
        },
    );
    registry.register(
        ToolSpec {
            name: "queue_move",
            title: "Reordenar fila",
            description: "Moves a pending item up, down or to the top of the queue.",
            input_schema: object_schema(
                json!({
                    "itemId": { "type": "string" },
                    "direction": { "type": "string", "enum": ["up", "down", "top"] }
                }),
                &["itemId", "direction"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { move_item(&ctx, &args) },
    );
    registry.register(
        ToolSpec {
            name: "queue_set_paused",
            title: "Pausar ou retomar fila",
            description: "Pauses or resumes the queue and optionally sets whether it pauses itself after a failed build.",
            input_schema: object_schema(
                json!({
                    "paused": { "type": "boolean" },
                    "stopOnFailure": { "type": "boolean" }
                }),
                &["paused"],
            ),
            risk: ToolRisk::Write,
        },
        |ctx, args| async move { set_paused(&ctx, &args) },
    );
    registry.register(
        ToolSpec {
            name: "queue_clear",
            title: "Limpar fila",
            description: "Removes every pending item. The running build continues.",
            input_schema: empty_schema(),
            risk: ToolRisk::Write,
        },
        |ctx, _args| async move { snapshot(queue_dispatcher::clear_build_queue(ctx.app().clone())) },
    );
}

fn snapshot(result: Result<BuildQueueSnapshot, String>) -> Result<Value, String> {
    to_value(&result?)
}

async fn describe_enqueue(ctx: &ToolContext, args: ToolArgs) -> Result<ApprovalDraft, String> {
    let planned = plan_from_args(ctx, &args).await?;
    Ok(planned.approval(format!("Colocar \"{}\" na fila", planned.profile.name)))
}

async fn enqueue(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let planned = plan_from_args(ctx, &args).await?;
    let summary = planned.summary();
    let request = EnqueueBuildRequest {
        profile_id: planned.profile.id.clone(),
        mode: planned.mode,
        overrides: planned.overrides,
    };
    let trigger = BuildTrigger::mcp(ctx.client());
    let app = ctx.app().clone();
    run_blocking(move || queue_dispatcher::enqueue_builds(&app, &[request], &trigger, false))
        .await?;
    let queue = queue_dispatcher::get_build_queue(ctx.app().clone())?;
    Ok(json!({ "run": summary, "queue": to_value(&queue)? }))
}

fn move_item(ctx: &ToolContext, args: &ToolArgs) -> Result<Value, String> {
    let item_id = args.required_str("itemId")?;
    let direction: QueueMoveDirection = args
        .optional_as("direction")?
        .ok_or_else(|| "Parâmetro obrigatório ausente: direction".to_string())?;
    snapshot(queue_dispatcher::move_queued_build(
        ctx.app().clone(),
        item_id,
        direction,
    ))
}

fn set_paused(ctx: &ToolContext, args: &ToolArgs) -> Result<Value, String> {
    let paused: bool = args
        .optional_as("paused")?
        .ok_or_else(|| "Parâmetro obrigatório ausente: paused".to_string())?;
    if let Some(stop_on_failure) = args.optional_as::<bool>("stopOnFailure")? {
        queue_dispatcher::set_build_queue_stop_on_failure(ctx.app().clone(), stop_on_failure)?;
    }
    snapshot(queue_dispatcher::set_build_queue_paused(
        ctx.app().clone(),
        paused,
    ))
}
