use crate::models::{
    ProfileSecrets, SteamConfig, SteamDepotConfig, SteamGuardPromptEvent, SteamSdkInfo, VdfPreview,
};
use crate::runner::{run_steamcmd_pty, ActiveRunControl, LogSink};
use crate::unreal::find_archived_target_dir;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter};
use walkdir::WalkDir;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SteamLineAction {
    None,
    Prompt(&'static str),
    Resolved,
}

pub fn extract_build_id(line: &str) -> Option<String> {
    let lower = line.to_lowercase();
    let pos = lower.find("buildid ")?;
    let rest = &lower[pos + "buildid ".len()..];
    let digits: String = rest
        .chars()
        .skip_while(|c| !c.is_ascii_digit())
        .take_while(|c| c.is_ascii_digit())
        .collect();
    if digits.is_empty() {
        None
    } else {
        Some(digits)
    }
}

pub fn is_steamcmd_fatal_line(line: &str) -> bool {
    let lower = line.trim().to_lowercase();
    lower.starts_with("error!")
        || lower.contains("login failure")
        || lower.contains("failed to commit build")
        || lower.contains("failed to start build")
        || lower.contains("failed to upload")
}

pub fn classify_steamcmd_line(
    line: &str,
    active_guard_prompt: &mut Option<&'static str>,
    auth_error_pending: &mut bool,
) -> SteamLineAction {
    let lower = line.to_lowercase();

    if lower.contains("invalid")
        || lower.contains("incorrect")
        || lower.contains("two-factor code mismatch")
        || lower.contains("rate limit")
        || (lower.contains("failed") && lower.contains("login"))
    {
        *auth_error_pending = true;
        *active_guard_prompt = None;
    }

    if active_guard_prompt.is_some()
        && (lower.contains("waiting for confirmation...ok")
            || lower.contains("waiting for client config...ok")
            || lower.contains("waiting for user info...ok")
            || lower.contains("logged in ok")
            || lower.contains("starting appid")
            || lower.contains("building depot"))
    {
        *active_guard_prompt = None;
        *auth_error_pending = false;
        return SteamLineAction::Resolved;
    }

    let is_waiting_line_done = lower.contains("...ok")
        || lower.contains("...failed")
        || lower.contains("...denied");
    if is_waiting_line_done {
        return SteamLineAction::None;
    }

    let detected_prompt: Option<&'static str> = if lower.contains("steam guard code")
        || lower.contains("two-factor code")
        || lower.contains("enter the current code")
    {
        Some("code")
    } else if lower.contains("please confirm the login")
        || lower.contains("steam mobile app")
        || (lower.contains("waiting for confirmation") && active_guard_prompt.is_none())
    {
        Some("mobile_confirm")
    } else if lower.ends_with("password:") {
        Some("password")
    } else {
        None
    };

    if let Some(kind) = detected_prompt {
        if *auth_error_pending || *active_guard_prompt != Some(kind) {
            *active_guard_prompt = Some(kind);
            *auth_error_pending = false;
            return SteamLineAction::Prompt(kind);
        }
    }

    SteamLineAction::None
}

fn vdf_escape(val: &str) -> String {
    val.replace('\\', "/").replace('"', "\\\"")
}

pub fn resolve_depot_content_root(
    depot: &SteamDepotConfig,
    steam_cfg: &SteamConfig,
    archive_dir: Option<&Path>,
    client_platform: &str,
    server_platform: &str,
) -> String {
    if !depot.content_root_override.trim().is_empty() {
        return depot.content_root_override.trim().to_string();
    }
    let target_platform = match depot.source_target.as_str() {
        "server" => Some((server_platform, true)),
        "client" => Some((client_platform, false)),
        _ => None,
    };
    if let (Some((platform, is_server)), Some(arch)) = (target_platform, archive_dir) {
        if let Some(found) = find_archived_target_dir(arch, platform, is_server) {
            return found.to_string_lossy().to_string();
        }
    }
    if !steam_cfg.content_root.trim().is_empty() {
        return steam_cfg.content_root.trim().to_string();
    }
    archive_dir
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default()
}

pub fn generate_vdf_preview(
    steam_cfg: &SteamConfig,
    sdk_info: Option<&SteamSdkInfo>,
    profile_id: &str,
    resolved_desc: &str,
    archive_dir: Option<&Path>,
    client_platform: &str,
    server_platform: &str,
) -> VdfPreview {
    let app_id = if steam_cfg.app_id.trim().is_empty() {
        "APP_ID"
    } else {
        steam_cfg.app_id.trim()
    };

    let build_output = if !steam_cfg.build_output_path.trim().is_empty() {
        steam_cfg.build_output_path.trim().to_string()
    } else if let Some(sdk) = sdk_info {
        if !sdk.output_path.is_empty() {
            sdk.output_path.clone()
        } else {
            "../output".to_string()
        }
    } else {
        "../output".to_string()
    };

    let scripts_base = sdk_info
        .map(|s| PathBuf::from(&s.scripts_path).join(format!("unrealsteam_{profile_id}")))
        .unwrap_or_else(|| PathBuf::from("scripts"));

    let mut depot_vdfs = Vec::new();
    let mut depot_refs = String::new();

    for depot in steam_cfg.depots.iter().filter(|d| d.enabled) {
        let did = if depot.depot_id.trim().is_empty() {
            "DEPOT_ID"
        } else {
            depot.depot_id.trim()
        };
        let depot_filename = format!("depot_{did}.vdf");
        let depot_full_path = scripts_base.join(&depot_filename);
        depot_refs.push_str(&format!(
            "\t\t\"{did}\"\t\t\"{}\"\n",
            vdf_escape(&depot_full_path.to_string_lossy())
        ));

        let depot_root = resolve_depot_content_root(
            depot,
            steam_cfg,
            archive_dir,
            client_platform,
            server_platform,
        );

        let mut mappings = String::new();
        if depot.file_mappings.is_empty() {
            mappings.push_str(
                "\t\"FileMapping\"\n\t{\n\t\t\"LocalPath\"\t\t\"*\"\n\t\t\"DepotPath\"\t\t\".\"\n\t\t\"recursive\"\t\t\"1\"\n\t}\n",
            );
        } else {
            for m in &depot.file_mappings {
                mappings.push_str(&format!(
                    "\t\"FileMapping\"\n\t{{\n\t\t\"LocalPath\"\t\t\"{}\"\n\t\t\"DepotPath\"\t\t\"{}\"\n\t\t\"recursive\"\t\t\"{}\"\n\t}}\n",
                    vdf_escape(&m.local_path),
                    vdf_escape(&m.depot_path),
                    if m.recursive { "1" } else { "0" }
                ));
            }
        }

        let mut exclusions = String::new();
        for ex in &depot.file_exclusions {
            let trimmed = ex.trim();
            if !trimmed.is_empty() {
                exclusions.push_str(&format!("\t\"FileExclusion\"\t\t\"{}\"\n", vdf_escape(trimmed)));
            }
        }

        let install_script = if !depot.install_script.trim().is_empty() {
            format!(
                "\t\"InstallScript\"\t\t\"{}\"\n",
                vdf_escape(depot.install_script.trim())
            )
        } else {
            String::new()
        };

        let mut file_props = String::new();
        for fp in &depot.file_properties {
            if !fp.local_path.trim().is_empty() && !fp.attributes.trim().is_empty() {
                file_props.push_str(&format!(
                    "\t\"FileProperties\"\n\t{{\n\t\t\"LocalPath\"\t\t\"{}\"\n\t\t\"Attributes\"\t\t\"{}\"\n\t}}\n",
                    vdf_escape(fp.local_path.trim()),
                    vdf_escape(fp.attributes.trim())
                ));
            }
        }

        let depot_content = format!(
            "\"DepotBuildConfig\"\n{{\n\t\"DepotID\"\t\t\"{did}\"\n\t\"ContentRoot\"\t\t\"{}\"\n{mappings}{exclusions}{install_script}{file_props}}}\n",
            vdf_escape(&depot_root)
        );
        depot_vdfs.push((depot_filename, depot_content));
    }

    let app_content_root = if !steam_cfg.content_root.trim().is_empty() {
        steam_cfg.content_root.trim().to_string()
    } else {
        archive_dir
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default()
    };

    let app_vdf_name = format!("app_{app_id}.vdf");
    let mut app_body = String::new();
    app_body.push_str("\"AppBuild\"\n{\n");
    app_body.push_str(&format!("\t\"AppID\"\t\t\"{app_id}\"\n"));
    app_body.push_str(&format!("\t\"Desc\"\t\t\"{}\"\n", vdf_escape(resolved_desc)));
    app_body.push_str(&format!(
        "\t\"BuildOutput\"\t\t\"{}\"\n",
        vdf_escape(&build_output)
    ));
    app_body.push_str(&format!(
        "\t\"ContentRoot\"\t\t\"{}\"\n",
        vdf_escape(&app_content_root)
    ));
    if let Some(branch) = steam_cfg.auto_live_branch() {
        app_body.push_str(&format!("\t\"SetLive\"\t\t\"{}\"\n", vdf_escape(branch)));
    }
    app_body.push_str(&format!(
        "\t\"Preview\"\t\t\"{}\"\n",
        if steam_cfg.preview_only { "1" } else { "0" }
    ));
    if !steam_cfg.local_content_server_path.trim().is_empty() {
        app_body.push_str(&format!(
            "\t\"Local\"\t\t\"{}\"\n",
            vdf_escape(steam_cfg.local_content_server_path.trim())
        ));
    }
    app_body.push_str(&format!(
        "\t\"Verbose\"\t\t\"{}\"\n",
        if steam_cfg.verbose { "1" } else { "0" }
    ));
    app_body.push_str("\t\"Depots\"\n\t{\n");
    app_body.push_str(&depot_refs);
    app_body.push_str("\t}\n}\n");

    VdfPreview {
        app_vdf_name,
        app_vdf_content: app_body,
        depot_vdfs,
    }
}

pub fn cleanup_steam_appid_txt(root: &Path, sink: &LogSink, stage: &str) {
    if !root.exists() {
        return;
    }
    for entry in WalkDir::new(root).max_depth(4).into_iter().flatten() {
        let p = entry.path();
        if p.is_file()
            && p.file_name()
                .and_then(|s| s.to_str())
                .map(|n| n.eq_ignore_ascii_case("steam_appid.txt"))
                .unwrap_or(false)
            && fs::remove_file(p).is_ok()
        {
            sink.emit(
                stage,
                "info",
                &format!("Removido steam_appid.txt antes do upload: {}", p.display()),
            );
        }
    }
}

pub fn run_steampipe_upload(
    app: &AppHandle,
    sdk_info: &SteamSdkInfo,
    steam_cfg: &SteamConfig,
    secrets: &ProfileSecrets,
    profile_id: &str,
    resolved_desc: &str,
    archive_dir: Option<&Path>,
    client_platform: &str,
    server_platform: &str,
    login_only: bool,
    sink: &LogSink,
    control: &ActiveRunControl,
) -> Result<Option<String>, String> {
    if !sdk_info.valid {
        return Err(sdk_info
            .error
            .clone()
            .unwrap_or_else(|| "Steamworks SDK inválido.".to_string()));
    }

    let username = secrets.steam_username.trim();
    if username.is_empty() {
        return Err(
            "Steam Username não configurado no Cofre Local deste perfil. Preencha na aba Steam SDK."
                .to_string(),
        );
    }

    let steamcmd_exe = PathBuf::from(&sdk_info.steam_cmd_path);
    let builder_dir = steamcmd_exe
        .parent()
        .ok_or_else(|| "Diretório builder inválido".to_string())?;

    let mut args = vec!["+login".to_string(), username.to_string()];
    let has_pass = !secrets.steam_password.is_empty();
    if has_pass {
        args.push(secrets.steam_password.clone());
    }

    let mut preview_args = vec!["+login".to_string(), username.to_string()];
    if has_pass {
        preview_args.push("********".to_string());
    }

    if !login_only {
        if steam_cfg.app_id.trim().is_empty() {
            return Err("Steam App ID não configurado.".to_string());
        }
        let enabled_depots: Vec<&SteamDepotConfig> =
            steam_cfg.depots.iter().filter(|d| d.enabled).collect();
        if enabled_depots.is_empty() {
            return Err("Nenhum Depot habilitado para upload na Steam.".to_string());
        }
        for d in &enabled_depots {
            if d.depot_id.trim().is_empty() {
                return Err(format!("Depot '{}' está sem Depot ID preenchido.", d.label));
            }
            let root = resolve_depot_content_root(
                d,
                steam_cfg,
                archive_dir,
                client_platform,
                server_platform,
            );
            let root_path = Path::new(&root);
            if root.trim().is_empty() || !root_path.exists() {
                return Err(format!(
                    "ContentRoot do Depot '{}' ({}) não existe: '{}'",
                    d.label, d.depot_id, root
                ));
            }
            if steam_cfg.remove_steam_app_id_txt {
                cleanup_steam_appid_txt(root_path, sink, "steam");
            }
        }

        let scripts_dir = PathBuf::from(&sdk_info.scripts_path).join(format!("unrealsteam_{profile_id}"));
        fs::create_dir_all(&scripts_dir)
            .map_err(|e| format!("Erro criando pasta de scripts VDF: {e}"))?;

        let build_output_dir = if !steam_cfg.build_output_path.trim().is_empty() {
            PathBuf::from(steam_cfg.build_output_path.trim())
        } else {
            PathBuf::from(&sdk_info.output_path)
        };
        fs::create_dir_all(&build_output_dir)
            .map_err(|e| format!("Erro criando BuildOutput da Steam: {e}"))?;

        let preview = generate_vdf_preview(
            steam_cfg,
            Some(sdk_info),
            profile_id,
            resolved_desc,
            archive_dir,
            client_platform,
            server_platform,
        );

        let app_vdf_path = scripts_dir.join(&preview.app_vdf_name);
        fs::write(&app_vdf_path, &preview.app_vdf_content)
            .map_err(|e| format!("Erro gravando {}: {e}", app_vdf_path.display()))?;
        for (fname, content) in &preview.depot_vdfs {
            let dp = scripts_dir.join(fname);
            fs::write(&dp, content)
                .map_err(|e| format!("Erro gravando {}: {e}", dp.display()))?;
        }

        sink.emit(
            "steam",
            "info",
            &format!("Scripts VDF gerados em {}", scripts_dir.display()),
        );

        let app_vdf_str = app_vdf_path.to_string_lossy().to_string();
        args.push("+run_app_build".to_string());
        args.push(app_vdf_str.clone());
        preview_args.push("+run_app_build".to_string());
        preview_args.push(format!("\"{app_vdf_str}\""));
    }

    args.push("+quit".to_string());
    preview_args.push("+quit".to_string());

    let redacted_cmd = format!("\"{}\" {}", steamcmd_exe.display(), preview_args.join(" "));
    let mut detected_build_id: Option<String> = None;
    let mut active_guard_prompt: Option<&'static str> = None;
    let mut auth_error_pending = false;
    let mut fatal_line: Option<String> = None;

    struct SteamTopmostGuard<'a> {
        app: &'a AppHandle,
        pinned: bool,
    }
    impl Drop for SteamTopmostGuard<'_> {
        fn drop(&mut self) {
            if self.pinned {
                crate::tray_manager::set_main_window_always_on_top(self.app, false);
            }
        }
    }

    // Bring the app to the foreground as soon as the Steam stage begins so the user
    // immediately sees Steam login / Steam Guard verification above any other window.
    crate::tray_manager::bring_main_window_to_front(app, false);
    let mut topmost_guard = SteamTopmostGuard { app, pinned: false };

    let exit_code = run_steamcmd_pty(
        &steamcmd_exe,
        builder_dir,
        &args,
        &redacted_cmd,
        "steam",
        sink,
        control,
        |line| {
            let lower = line.to_lowercase();
            let level = if lower.contains("error") || lower.contains("failed") {
                "error"
            } else if lower.contains("warning") {
                "warn"
            } else if lower.contains("successfully") || lower.contains("buildid") {
                "success"
            } else {
                "info"
            };
            sink.emit("steam", level, line);

            if fatal_line.is_none() && is_steamcmd_fatal_line(line) {
                fatal_line = Some(line.to_string());
            }

            if let Some(id) = extract_build_id(line) {
                detected_build_id = Some(id);
            }

            match classify_steamcmd_line(line, &mut active_guard_prompt, &mut auth_error_pending) {
                SteamLineAction::Prompt(kind) => {
                    crate::tray_manager::bring_main_window_to_front(app, true);
                    topmost_guard.pinned = true;
                    let _ = app.emit(
                        "steam-guard-prompt",
                        SteamGuardPromptEvent {
                            run_id: control.run_id.clone(),
                            prompt_type: kind.to_string(),
                            message: line.to_string(),
                        },
                    );
                }
                SteamLineAction::Resolved => {
                    if topmost_guard.pinned {
                        crate::tray_manager::set_main_window_always_on_top(app, false);
                        topmost_guard.pinned = false;
                    }
                    let _ = app.emit(
                        "steam-guard-resolved",
                        serde_json::json!({
                            "runId": control.run_id,
                            "message": line
                        }),
                    );
                }
                SteamLineAction::None => {}
            }
        },
    )?;
    drop(topmost_guard);

    if exit_code != 0 {
        return Err(format!(
            "steamcmd.exe finalizou com código de saída {exit_code}. Verifique o log acima para detalhes (ex: login Steam Guard, AppID/DepotID ou permissões da conta)."
        ));
    }

    if let Some(line) = fatal_line {
        return Err(format!(
            "steamcmd.exe terminou sem código de erro, mas reportou uma falha: \"{line}\". O upload não foi considerado concluído."
        ));
    }

    Ok(detected_build_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::create_blank_profile;

    #[test]
    fn steam_guard_mobile_confirm_does_not_prompt_twice_and_resolves_on_ok() {
        let mut active = None;
        let mut err_pending = false;

        assert_eq!(
            classify_steamcmd_line(
                "Please confirm the login in the Steam Mobile app on your phone.",
                &mut active,
                &mut err_pending
            ),
            SteamLineAction::Prompt("mobile_confirm")
        );
        assert_eq!(
            classify_steamcmd_line("Waiting for confirmation...", &mut active, &mut err_pending),
            SteamLineAction::None
        );
        assert_eq!(
            classify_steamcmd_line(
                "Waiting for confirmation...OK",
                &mut active,
                &mut err_pending
            ),
            SteamLineAction::Resolved
        );
        assert_eq!(
            classify_steamcmd_line("Waiting for user info...OK", &mut active, &mut err_pending),
            SteamLineAction::None
        );
    }

    #[test]
    fn set_live_is_only_written_for_beta_branches() {
        let mut config = create_blank_profile("Game", "D:\\Builds").steam_config;
        config.app_id = "480000".to_string();
        let app_vdf = |config: &SteamConfig| {
            generate_vdf_preview(config, None, "profile", "desc", None, "Win64", "Linux").app_vdf_content
        };

        config.set_live_branch = " beta ".to_string();
        assert!(app_vdf(&config).contains("\"SetLive\"\t\t\"beta\""));

        for branch in ["", "default", " Default "] {
            config.set_live_branch = branch.to_string();
            assert!(!app_vdf(&config).contains("SetLive"), "branch {branch:?}");
        }
    }

    #[test]
    fn steamcmd_fatal_lines_are_detected() {
        assert!(is_steamcmd_fatal_line("ERROR! Failed to commit build for AppID 480000 : Failure"));
        assert!(is_steamcmd_fatal_line("Logging in user 'builder' to Steam Public...FAILED (Login Failure)"));
        assert!(!is_steamcmd_fatal_line("Successfully finished AppID 480000 build (BuildID 12345678)."));
        assert!(!is_steamcmd_fatal_line("Uploading content..."));
    }

    #[test]
    fn build_id_extraction_handles_unicode_prefix_safely() {
        assert_eq!(
            extract_build_id("İ Build concluída! BuildID 12345678."),
            Some("12345678".to_string())
        );
    }
}
