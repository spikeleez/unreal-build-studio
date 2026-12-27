use super::super::args::ToolArgs;
use super::super::registry::{object_schema, ToolContext, ToolRegistry, ToolRisk, ToolSpec};
use super::{load_profile, to_value};
use crate::services::run_blocking;
use serde_json::{json, Value};

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "versions_get",
            title: "Versões do projeto",
            description: "Version the next build of a profile gets, the last one built and the newest known builds, from this machine and, when the profile uploads to Google Drive, from the whole team (shared.state tells whether Drive answered). Pass overrides.version to pipeline_start or queue_enqueue to build another version.",
            input_schema: object_schema(json!({ "profileId": { "type": "string" } }), &["profileId"]),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { get_versions(&ctx, args).await },
    );
}

async fn get_versions(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let versions = ctx.state().versions();
    to_value(&run_blocking(move || versions.outlook(&profile, true)).await?)
}
