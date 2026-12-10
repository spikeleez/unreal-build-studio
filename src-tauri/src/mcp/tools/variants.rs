use super::super::args::ToolArgs;
use super::super::registry::{object_schema, ToolContext, ToolRegistry, ToolRisk, ToolSpec};
use super::{load_profile, to_value};
use crate::config_variants::commands as variants;
use crate::services::run_blocking;
use serde_json::{json, Value};

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "variants_list",
            title: "Listar Config Variants",
            description: "Config Variants found in the project's Variants folder, with the .ini files each one overrides. The profile field unrealConfig.configVariant selects one.",
            input_schema: object_schema(
                json!({ "profileId": { "type": "string" } }),
                &["profileId"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { list_variants(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "variants_preview",
            title: "Prévia de uma Config Variant",
            description: "Shows, per .ini file, the project's base content merged with the variant's overrides, exactly as the build would see it. Nothing is written.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string" },
                    "variantName": { "type": "string" }
                }),
                &["profileId", "variantName"],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { preview_variant(&ctx, args).await },
    );
}

async fn list_variants(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let selected = profile
        .unreal_config
        .selected_config_variant()
        .map(str::to_string);
    let uproject_path = profile.uproject_path;
    let list = run_blocking(move || variants::list_for_project(&uproject_path)).await?;
    Ok(json!({ "selected": selected, "variants": to_value(&list)? }))
}

async fn preview_variant(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    let variant_name = args.required_str("variantName")?;
    let uproject_path = profile.uproject_path;
    let files =
        run_blocking(move || variants::preview_for_project(&uproject_path, &variant_name)).await?;
    Ok(json!({ "files": to_value(&files)? }))
}
