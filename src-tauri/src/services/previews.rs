use crate::models::{
    BuildProfile, EngineInstallation, GlobalSettings, OutputLayoutPreview, VdfPreview,
};
use crate::{discovery, output_mgr, steam, unreal, versioning};
use std::path::Path;

/// Source-control facts that feed output names and Steam descriptions before a run exists.
#[derive(Debug, Clone, Copy)]
pub(crate) struct SourceContext<'a> {
    pub(crate) project_name: &'a str,
    pub(crate) branch: &'a str,
    pub(crate) short_commit: &'a str,
}

pub(crate) fn output_layout(
    profile: &BuildProfile,
    source: SourceContext<'_>,
) -> output_mgr::ResolvedOutputLayout {
    let version = versioning::format_version(&profile.version_config);
    let ctx = output_mgr::OutputRenderContext {
        project_name: source.project_name,
        config_name: profile.unreal_config.configuration.as_str(),
        platform: &profile.unreal_config.platform,
        version: &version,
        build_number: profile.version_config.build_number,
        branch: source.branch,
        short_commit: source.short_commit,
        config_variant: profile.unreal_config.selected_config_variant(),
    };
    output_mgr::resolve_output_layout(&profile.output_config, &ctx)
}

pub(crate) fn output_paths(profile: &BuildProfile, source: SourceContext<'_>) -> (String, String) {
    let layout = output_layout(profile, source);
    (
        layout.output_dir.to_string_lossy().to_string(),
        layout.zip_path.to_string_lossy().to_string(),
    )
}

pub(crate) fn output_layout_preview(
    profile: &BuildProfile,
    source: SourceContext<'_>,
) -> OutputLayoutPreview {
    let layout = output_layout(profile, source);
    OutputLayoutPreview {
        root_dir: layout.root_dir.to_string_lossy().to_string(),
        group_dir: layout.group_dir.map(|p| p.to_string_lossy().to_string()),
        output_dir: layout.output_dir.to_string_lossy().to_string(),
        zip_path: layout.zip_path.to_string_lossy().to_string(),
    }
}

pub(crate) fn unreal_command(
    engines: &[EngineInstallation],
    profile: &BuildProfile,
    project_association: &str,
    source: SourceContext<'_>,
) -> Result<String, String> {
    let engine = unreal::resolve_engine_for_project(
        engines,
        profile.engine_id_override.as_deref(),
        project_association,
    )
    .ok_or_else(|| "Nenhuma Unreal Engine instalada encontrada.".to_string())?;
    let out_dir = output_layout(profile, source).output_dir;
    let command_for = |server: bool| {
        unreal::build_uat_command_string(
            Path::new(&engine.install_dir),
            Path::new(&profile.uproject_path),
            &profile.unreal_config,
            &out_dir,
            server,
        )
    };
    let client_cmd = command_for(false);
    if profile.unreal_config.build_server_also {
        let server_cmd = command_for(true);
        Ok(format!(
            "// Client/Game:\n{client_cmd}\n\n// Dedicated Server:\n{server_cmd}"
        ))
    } else {
        Ok(client_cmd)
    }
}

pub(crate) fn steam_vdf(
    settings: &GlobalSettings,
    profile: &BuildProfile,
    source: SourceContext<'_>,
) -> VdfPreview {
    let sdk_path = if !profile
        .steam_config
        .steam_sdk_path_override
        .trim()
        .is_empty()
    {
        &profile.steam_config.steam_sdk_path_override
    } else {
        &settings.default_steam_sdk_path
    };
    let sdk = discovery::inspect_steam_sdk(sdk_path);
    let out_dir = output_layout(profile, source).output_dir;
    let desc = versioning::format_steam_description(
        &profile.version_config,
        source.project_name,
        source.branch,
        source.short_commit,
        profile.unreal_config.configuration.as_str(),
    );
    steam::generate_vdf_preview(
        &profile.steam_config,
        if sdk.valid { Some(&sdk) } else { None },
        &profile.id,
        &desc,
        Some(&out_dir),
        &profile.unreal_config.platform,
        &profile.unreal_config.server_platform,
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage;

    const SOURCE: SourceContext<'static> = SourceContext {
        project_name: "MyGame",
        branch: "feature/x",
        short_commit: "abc1234",
    };

    #[test]
    fn layout_preview_matches_resolved_paths() {
        let profile = storage::create_blank_profile("P", "D:\\Builds");
        let preview = output_layout_preview(&profile, SOURCE);
        let (output_dir, zip_path) = output_paths(&profile, SOURCE);
        assert_eq!(preview.output_dir, output_dir);
        assert_eq!(preview.zip_path, zip_path);
    }

    #[test]
    fn unreal_command_requires_an_engine() {
        let profile = storage::create_blank_profile("P", "D:\\Builds");
        let err = unreal_command(&[], &profile, "5.4", SOURCE).unwrap_err();
        assert!(err.contains("Unreal Engine"));
    }
}
