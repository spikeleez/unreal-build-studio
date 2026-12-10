use super::super::args::ToolArgs;
use super::super::registry::{
    empty_schema, object_schema, ToolContext, ToolRegistry, ToolRisk, ToolSpec,
};
use super::{load_profile, to_value};
use crate::discovery;
use crate::models::ProjectInspection;
use crate::services::run_blocking;
use serde_json::{json, Value};

pub(super) fn register(registry: &mut ToolRegistry) {
    registry.register(
        ToolSpec {
            name: "env_get_overview",
            title: "Visão geral do ambiente",
            description: "Installed Unreal Engine versions, IDEs, Steam SDK status, default build/worktree roots and app version.",
            input_schema: empty_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, _args| async move { environment_overview(&ctx, false).await },
    );
    registry.register(
        ToolSpec {
            name: "env_rescan",
            title: "Redescobrir engines e IDEs",
            description: "Clears the engine/IDE discovery cache and scans the machine again. Returns the same shape as env_get_overview.",
            input_schema: empty_schema(),
            risk: ToolRisk::Read,
        },
        |ctx, _args| async move { environment_overview(&ctx, true).await },
    );
    registry.register(
        ToolSpec {
            name: "project_inspect",
            title: "Inspecionar projeto Unreal",
            description: "Reads a .uproject: targets, maps, engine association, project version, git root and Config Variants. Pass profileId or uprojectPath.",
            input_schema: object_schema(
                json!({
                    "profileId": { "type": "string", "description": "Profile whose .uproject is inspected." },
                    "uprojectPath": { "type": "string", "description": "Absolute path to a .uproject file." }
                }),
                &[],
            ),
            risk: ToolRisk::Read,
        },
        |ctx, args| async move { inspect_project(&ctx, args).await },
    );
}

async fn environment_overview(ctx: &ToolContext, rescan: bool) -> Result<Value, String> {
    let environment = &ctx.state().environment;
    let snapshot = if rescan {
        environment.rescan().await?
    } else {
        crate::services::EnvironmentSnapshot {
            engines: environment.engines().await?,
            ides: environment.ides().await?,
        }
    };
    let settings_service = ctx.state().settings();
    let settings = run_blocking(move || settings_service.load()).await?;
    let sdk_path = settings.default_steam_sdk_path.clone();
    let steam_sdk = run_blocking(move || Ok(discovery::inspect_steam_sdk(&sdk_path))).await?;

    Ok(json!({
        "appVersion": ctx.app().package_info().version.to_string(),
        "engines": to_value(&snapshot.engines)?,
        "ides": to_value(&snapshot.ides)?,
        "steamSdk": to_value(&steam_sdk)?,
        "defaultBuildsRoot": settings.default_builds_root,
        "defaultWorktreeRoot": settings.default_worktree_root,
        "activeProfileId": settings.active_profile_id,
    }))
}

async fn inspect_project(ctx: &ToolContext, args: ToolArgs) -> Result<Value, String> {
    let uproject_path = match (
        args.optional_str("uprojectPath"),
        args.optional_str("profileId"),
    ) {
        (Some(path), _) => path,
        (None, Some(profile_id)) => load_profile(ctx, profile_id).await?.uproject_path,
        (None, None) => return Err("Informe profileId ou uprojectPath.".to_string()),
    };
    let mut inspection: ProjectInspection =
        run_blocking(move || discovery::inspect_uproject(&uproject_path)).await?;
    inspection.thumbnail_data_url = None;
    to_value(&inspection)
}
