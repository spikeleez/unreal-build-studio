use super::super::args::ToolArgs;
use super::super::registry::{
    empty_schema, object_schema, ToolContext, ToolRegistry, ToolRisk, ToolSpec,
};
use super::{load_profile, to_value};
use crate::models::BuildProfile;
use crate::services::{profiles::DEFAULT_PROFILE_NAME, run_blocking};
use crate::storage;
use serde_json::{json, Value};

fn profile_id_schema() -> Value {
    object_schema(
        json!({ "profileId": { "type": "string", "description": "Profile id from profiles_list." } }),
        &["profileId"],
    )
}

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "profiles_list",
            title: "Listar perfis de build",
            description: "Summary of every build profile: id, name, project, platform, configuration, enabled stages and last update.",
            input_schema: empty_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, _args| async move { list_profiles(&ctx).await },
    );
    registry.register(
        ToolSpec {
            name: "profiles_get",
            title: "Ler perfil completo",
            description: "Full JSON of one build profile (git, version, Unreal, output, Steam, automation, notifications). Secrets are never included.",
            input_schema: profile_id_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { get_profile(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "profiles_export",
            title: "Exportar perfil",
            description: "Signed export envelope of a profile, the same JSON the app writes when exporting. Safe to share: secrets are stripped.",
            input_schema: profile_id_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { export_profile(&ctx, args).await },
    );
    registry.register(
        ToolSpec {
            name: "profiles_template",
            title: "Modelo de perfil",
            description: "A blank profile with every field at its default value. Use it as the reference for field names and shapes.",
            input_schema: empty_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, _args| async move { profile_template(&ctx).await },
    );
}

fn summarize(profile: &BuildProfile) -> Value {
    json!({
        "id": profile.id,
        "name": profile.name,
        "description": profile.description,
        "uprojectPath": profile.uproject_path,
        "platform": profile.unreal_config.platform,
        "configuration": profile.unreal_config.configuration.as_str(),
        "configVariant": profile.unreal_config.selected_config_variant(),
        "unrealEnabled": profile.unreal_config.enabled_in_pipeline,
        "steamEnabled": profile.steam_config.enabled_in_pipeline,
        "steamAppId": profile.steam_config.app_id,
        "outputRootDir": profile.output_config.output_root_dir,
        "updatedAt": profile.updated_at,
    })
}

async fn list_profiles(ctx: &ToolContext) -> Result<Value, String> {
    let profiles = ctx.state().profiles();
    let all = run_blocking(move || profiles.list_or_seed()).await?;
    let active_settings = ctx.state().settings();
    let active_profile_id = run_blocking(move || active_settings.load())
        .await
        .ok()
        .and_then(|s| s.active_profile_id);
    Ok(json!({
        "activeProfileId": active_profile_id,
        "profiles": all.iter().map(summarize).collect::<Vec<Value>>(),
    }))
}

async fn get_profile(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile = load_profile(ctx, args.required_str("profileId")?).await?;
    to_value(&profile)
}

async fn export_profile(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let profile_id = args.required_str("profileId")?;
    let profiles = ctx.state().profiles();
    let raw = run_blocking(move || profiles.export_json(&profile_id)).await?;
    serde_json::from_str(&raw).map_err(|e| format!("Erro lendo exportação: {e}"))
}

async fn profile_template(ctx: &ToolContext) -> Result<Value, String> {
    let settings_service = ctx.state().settings();
    let settings = run_blocking(move || settings_service.load()).await?;
    let template =
        storage::create_blank_profile(DEFAULT_PROFILE_NAME, &settings.default_builds_root);
    to_value(&template)
}
