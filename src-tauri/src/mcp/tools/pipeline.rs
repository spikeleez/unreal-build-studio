use super::super::args::ToolArgs;
use super::super::registry::{
    empty_schema, object_schema, ToolContext, ToolRegistry, ToolRisk, ToolSpec,
};
use super::{load_profile, to_value};
use crate::models::PipelineActionMode;
use crate::services::runs;
use serde_json::{json, Value};

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "pipeline_status",
            title: "Status da pipeline",
            description: "Whether a build pipeline is running right now.",
            input_schema: empty_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, _args| async move { Ok(json!({ "running": ctx.state().has_active_run() })) },
    );
    registry.register(
        ToolSpec {
            name: "pipeline_preflight",
            title: "Pré-voo da pipeline",
            description: "Runs the same pre-flight checks the app runs before a build (paths, engine, SDK, credentials present, disk space) without starting anything.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "mode": {
                        "type": "string",
                        "enum": ["full_pipeline", "git_only", "unreal_only", "zip_only", "steam_only", "compile_cpp", "generate_project_files", "steam_login_test"],
                        "default": "full_pipeline"
                    }
                }),
                &["profileId"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { preflight(&ctx, args).await },
    );
}

async fn preflight(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let mode: PipelineActionMode = args
        .optional_as("mode")?
        .unwrap_or(PipelineActionMode::FullPipeline);
    let report = runs::preflight(ctx.state().data_dir.clone(), profile, mode, None).await?;
    to_value(&report)
}
