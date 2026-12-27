use crate::build_packages::UploadContent;
use crate::build_source::{builds_open_branch, builds_without_repository, resolve_target_ref};
use crate::config_variants::{find_config_variant, OverlayRegistry};
use crate::discovery::{discover_unreal_engines, inspect_steam_sdk, inspect_uproject};
use crate::git_ops::inspect_git_repo;
use crate::models::{
    BuildProfile, GlobalSettings, PipelineActionMode, PreflightCheck, PreflightReport,
    PackageStorage, PreflightStatus, ProfileSecrets, SteamSessionState,
};
use crate::output_mgr::get_volume_space;
use crate::plan::PipelinePlan;
use crate::steam::resolve_depot_content_root;
use crate::steam_session;
use crate::vault;
use crate::unreal::{check_engine_version_warning, resolve_engine_for_project};
use std::path::{Path, PathBuf};

const LOW_DISK_WARN_BYTES: u64 = 30 * 1024 * 1024 * 1024;
const LOW_DISK_ERROR_BYTES: u64 = 5 * 1024 * 1024 * 1024;

pub struct PreflightInput<'a> {
    pub data_dir: &'a Path,
    pub profile: &'a BuildProfile,
    pub settings: &'a GlobalSettings,
    pub mode: &'a PipelineActionMode,
    pub secrets: &'a ProfileSecrets,
    /// What a run without a build uploads. `None` when the package is made by an earlier build of the same click.
    pub upload_content: Option<&'a Result<UploadContent, String>>,
}

#[derive(Default)]
struct ReportBuilder {
    checks: Vec<PreflightCheck>,
}

impl ReportBuilder {
    fn push(&mut self, id: &str, category: &str, status: PreflightStatus, title: &str, detail: impl Into<String>) {
        self.checks.push(PreflightCheck {
            id: id.to_string(),
            category: category.to_string(),
            status,
            title: title.to_string(),
            detail: detail.into(),
        });
    }

    fn ok(&mut self, id: &str, category: &str, title: &str, detail: impl Into<String>) {
        self.push(id, category, PreflightStatus::Ok, title, detail);
    }

    fn warn(&mut self, id: &str, category: &str, title: &str, detail: impl Into<String>) {
        self.push(id, category, PreflightStatus::Warn, title, detail);
    }

    fn error(&mut self, id: &str, category: &str, title: &str, detail: impl Into<String>) {
        self.push(id, category, PreflightStatus::Error, title, detail);
    }

    fn finish(self) -> PreflightReport {
        let has_errors = self.checks.iter().any(|c| c.status == PreflightStatus::Error);
        let warning_count = self
            .checks
            .iter()
            .filter(|c| c.status == PreflightStatus::Warn)
            .count();
        PreflightReport {
            checks: self.checks,
            has_errors,
            warning_count,
        }
    }
}

pub fn run_preflight(input: &PreflightInput) -> PreflightReport {
    let mut report = ReportBuilder::default();
    let mut plan = PipelinePlan::for_mode(input.mode, input.profile);
    if input.upload_content.is_some() {
        plan = plan.without_build();
    }

    match input.mode {
        PipelineActionMode::SteamLoginTest => {
            check_steam_credentials(input, &mut report);
            return report.finish();
        }
        PipelineActionMode::CompileCpp | PipelineActionMode::GenerateProjectFiles => {
            if check_project(input.profile, &mut report).is_some() {
                check_engine(input, &mut report);
            }
            return report.finish();
        }
        _ => {}
    }

    let project_dir = if plan.needs_project() {
        check_project(input.profile, &mut report)
    } else {
        None
    };

    if let Some(dir) = project_dir.as_deref().filter(|_| plan.run_git) {
        if *input.mode != PipelineActionMode::GitOnly && builds_without_repository(&input.profile.git_config, dir) {
            plan.run_git = false;
            report.ok("git.repo", "git", "Repositório Git", "Projeto fora do Git; a pasta é usada como está.");
        } else {
            check_git(input.profile, dir, &mut report);
        }
    }
    if plan.run_unreal {
        if let Some(dir) = project_dir.as_deref() {
            check_engine(input, &mut report);
            check_disk_space(input.profile, &mut report);
            check_config_variant(input.profile, dir, plan.run_git, &mut report);
        }
    }
    if plan.run_cloud_upload {
        check_cloud_account(input, &mut report);
    }
    if plan.run_steam {
        check_steam(input, plan.run_unreal, &mut report);
    }
    check_hooks(input.profile, &mut report);

    report.finish()
}

fn check_project(profile: &BuildProfile, report: &mut ReportBuilder) -> Option<PathBuf> {
    let path = profile.uproject_path.trim();
    if path.is_empty() || !Path::new(path).is_file() {
        report.error(
            "project.uproject",
            "project",
            "Projeto .uproject",
            "Arquivo .uproject não selecionado ou não encontrado neste projeto.",
        );
        return None;
    }
    match inspect_uproject(path) {
        Ok(insp) => {
            report.ok(
                "project.uproject",
                "project",
                "Projeto .uproject",
                format!("{} ({} mapas)", insp.display_name, insp.maps.len()),
            );
            Some(PathBuf::from(insp.project_dir))
        }
        Err(e) => {
            report.error("project.uproject", "project", "Projeto .uproject", e);
            None
        }
    }
}

fn check_engine(input: &PreflightInput, report: &mut ReportBuilder) {
    let association = inspect_uproject(&input.profile.uproject_path)
        .map(|i| i.engine_association)
        .unwrap_or_default();
    let engines = discover_unreal_engines(&input.settings.custom_engines);
    match resolve_engine_for_project(&engines, input.profile.engine_id_override.as_deref(), &association) {
        Some(engine) => {
            let run_uat = Path::new(&engine.install_dir)
                .join("Engine")
                .join("Build")
                .join("BatchFiles")
                .join("RunUAT.bat");
            if !run_uat.is_file() {
                report.error(
                    "unreal.engine",
                    "unreal",
                    "Unreal Engine",
                    format!("RunUAT.bat não encontrado em {}", run_uat.display()),
                );
                return;
            }
            match check_engine_version_warning(engine, &association) {
                Some(warning) => report.warn("unreal.engine", "unreal", "Unreal Engine", warning),
                None => report.ok(
                    "unreal.engine",
                    "unreal",
                    "Unreal Engine",
                    format!("{} ({})", engine.name, engine.install_dir),
                ),
            }
        }
        None => report.error(
            "unreal.engine",
            "unreal",
            "Unreal Engine",
            crate::unreal::engine_not_found_message(&association),
        ),
    }
}

fn check_config_variant(
    profile: &BuildProfile,
    project_dir: &Path,
    syncs_git: bool,
    report: &mut ReportBuilder,
) {
    let Some(name) = profile.unreal_config.selected_config_variant() else {
        return;
    };
    const ID: &str = "unreal.config_variant";
    const TITLE: &str = "Variant de config";
    match find_config_variant(project_dir, name, &OverlayRegistry::default()) {
        Ok(variant) if variant.files.is_empty() => report.warn(
            ID,
            "unreal",
            TITLE,
            format!("A Variant '{}' não tem arquivos .ini; a build usará as configs base.", variant.name),
        ),
        Ok(variant) => report.ok(
            ID,
            "unreal",
            TITLE,
            format!(
                "{} · {}",
                variant.display_name,
                variant
                    .files
                    .iter()
                    .map(|f| f.target_relative_path.as_str())
                    .collect::<Vec<&str>>()
                    .join(", ")
            ),
        ),
        Err(err) if syncs_git => report.warn(
            ID,
            "unreal",
            TITLE,
            format!("{err} Ela ainda pode existir na branch que será sincronizada."),
        ),
        Err(err) => report.error(ID, "unreal", TITLE, err),
    }
}

fn check_disk_space(profile: &BuildProfile, report: &mut ReportBuilder) {
    let auto_staging = crate::cloud_storage::uses_auto_cloud_staging(&profile.output_config);
    let resolved_root = if auto_staging {
        crate::cloud_storage::resolve_auto_cloud_staging_root()
    } else {
        let root = profile.output_config.output_root_dir.trim();
        if root.is_empty() {
            return;
        }
        PathBuf::from(root)
    };
    let (free, total) = get_volume_space(&resolved_root);
    if total == 0 {
        return;
    }
    let free_gb = free as f64 / (1024.0 * 1024.0 * 1024.0);
    let root_label = resolved_root.to_string_lossy();
    let detail = if auto_staging {
        format!("{free_gb:.1} GB livres no disco temporário automático ({root_label})")
    } else {
        format!("{free_gb:.1} GB livres no disco de saída ({root_label})")
    };
    if free < LOW_DISK_ERROR_BYTES {
        report.warn("output.disk", "output", "Espaço em disco", format!("{detail}. Muito pouco espaço; a build provavelmente vai falhar."));
    } else if free < LOW_DISK_WARN_BYTES {
        report.warn("output.disk", "output", "Espaço em disco", format!("{detail}. Considere liberar espaço."));
    } else {
        report.ok("output.disk", "output", "Espaço em disco", detail);
    }
}

fn check_cloud_account(input: &PreflightInput, report: &mut ReportBuilder) {
    const ID: &str = "output.cloud";
    const TITLE: &str = "Google Drive";
    match crate::cloud_storage::resolve_cloud_account(
        input.settings,
        &input.profile.output_config.cloud_target,
    ) {
        Ok((account, fallback)) => {
            let detail = if fallback {
                format!("Usando a conta conectada neste PC: {}", account.label)
            } else {
                format!("Conta: {}", account.label)
            };
            report.ok(ID, "output", TITLE, detail);
        }
        Err(err) => report.error(ID, "output", TITLE, err),
    }
}

fn check_git(profile: &BuildProfile, project_dir: &Path, report: &mut ReportBuilder) {
    let status = match inspect_git_repo(project_dir) {
        Ok(s) if s.is_git_repo => s,
        Ok(_) => {
            report.error("git.repo", "git", "Repositório Git", "O projeto não está dentro de um repositório Git.");
            return;
        }
        Err(e) => {
            report.error("git.repo", "git", "Repositório Git", e);
            return;
        }
    };

    let cfg = &profile.git_config;
    let in_working_copy = builds_open_branch(cfg, &status);
    if status.is_dirty && in_working_copy {
        report.warn(
            "git.dirty",
            "git",
            "Alterações locais",
            format!("{} arquivo(s) ainda não commitado(s) entram nesta build.", status.dirty_files_count),
        );
    } else {
        let source = if in_working_copy {
            status.current_branch.unwrap_or(status.default_branch)
        } else {
            format!("{} (em uma pasta separada)", resolve_target_ref(cfg, &status.default_branch))
        };
        report.ok("git.repo", "git", "Repositório Git", source);
    }

    if cfg.tag_on_success && cfg.tag_pattern.trim().is_empty() {
        report.warn("git.tag", "git", "Tag automática", "Padrão de tag vazio; a tag não será criada.");
    }
}

fn check_steam_credentials(input: &PreflightInput, report: &mut ReportBuilder) -> bool {
    let sdk = inspect_steam_sdk(
        input.profile.steam_config.sdk_path(&input.settings.default_steam_sdk_path),
    );
    if !sdk.valid {
        report.error(
            "steam.sdk",
            "steam",
            "Steamworks SDK",
            sdk.error.unwrap_or_else(|| "Steamworks SDK inválido.".to_string()),
        );
        return false;
    }
    report.ok("steam.sdk", "steam", "Steamworks SDK", sdk.sdk_root.clone());

    let session = steam_session::status(input.data_dir, &sdk, input.secrets);
    match session.state {
        SteamSessionState::Connected => {
            report.ok(
                "steam.credentials",
                "steam",
                "Conta Steam",
                format!("{} conectada", session.account_masked),
            );
            true
        }
        SteamSessionState::Disconnected | SteamSessionState::Expired if session.has_password => {
            report.warn(
                "steam.credentials",
                "steam",
                "Conta Steam",
                "Sem sessão válida neste PC: o envio vai pedir uma aprovação do Steam Guard. Conecte a conta antes para não precisar esperar.",
            );
            true
        }
        _ => {
            report.error(
                "steam.credentials",
                "steam",
                "Conta Steam",
                "Conecte a conta Steam deste projeto antes de enviar.",
            );
            false
        }
    }
}

fn check_steam(input: &PreflightInput, will_build: bool, report: &mut ReportBuilder) {
    check_steam_credentials(input, report);

    let cfg = &input.profile.steam_config;
    if cfg.app_id.trim().is_empty() {
        report.error("steam.app", "steam", "Steam App ID", "Steam App ID não configurado.");
    } else {
        report.ok("steam.app", "steam", "Steam App ID", cfg.app_id.trim());
    }

    let enabled: Vec<_> = cfg.depots.iter().filter(|d| d.enabled).collect();
    if enabled.is_empty() {
        report.error("steam.depots", "steam", "Depots", "Nenhum Depot habilitado para upload.");
        return;
    }
    let missing: Vec<&str> = enabled
        .iter()
        .filter(|d| d.depot_id.trim().is_empty())
        .map(|d| d.label.as_str())
        .collect();
    if missing.is_empty() {
        report.ok("steam.depots", "steam", "Depots", format!("{} depot(s) habilitado(s)", enabled.len()));
    } else {
        report.error("steam.depots", "steam", "Depots", format!("Sem Depot ID: {}", missing.join(", ")));
    }

    if cfg.targets_default_branch() {
        let can_release = !cfg.preview_only
            && matches!(vault::get_steam_publisher_key(input.data_dir), Ok(Some(_)));
        if can_release {
            report.ok(
                "steam.branch",
                "steam",
                "Branch Steam",
                "A build vai para a default depois do envio. Se o jogo já foi lançado, a Steam pede uma confirmação no celular.",
            );
        } else {
            report.warn(
                "steam.branch",
                "steam",
                "Branch Steam",
                format!(
                    "A Steam não deixa ativar a default pelo upload. A build será enviada; publique-a em {}",
                    cfg.builds_page_url()
                ),
            );
        }
    }

    if !will_build {
        check_package(input, report);
    }
}

fn check_package(input: &PreflightInput, report: &mut ReportBuilder) {
    const ID: &str = "steam.content";
    const TITLE: &str = "Conteúdo para upload";
    match input.upload_content {
        Some(Ok(UploadContent::Package(build))) => match build.storage {
            PackageStorage::Folder => {
                check_upload_content(input.profile, Path::new(&build.location), report)
            }
            PackageStorage::Zip => report.ok(ID, "steam", TITLE, build.location.clone()),
            PackageStorage::Drive => {
                check_cloud_account(input, report);
                report.ok(ID, "steam", TITLE, format!("Google Drive: {}", build.location));
            }
        },
        Some(Ok(UploadContent::FixedFolders)) => {
            report.ok(ID, "steam", TITLE, "Pastas fixas dos depots deste projeto.")
        }
        Some(Err(error)) => report.error(ID, "steam", TITLE, error.clone()),
        None => {}
    }
}

fn has_root_executable(dir: &Path) -> bool {
    std::fs::read_dir(dir).is_ok_and(|entries| {
        entries
            .flatten()
            .any(|e| e.path().extension().is_some_and(|ext| ext.eq_ignore_ascii_case("exe")))
    })
}

fn check_upload_content(profile: &BuildProfile, build_dir: &Path, report: &mut ReportBuilder) {
    let steam = &profile.steam_config;
    let unreal = &profile.unreal_config;
    let expects_exe = unreal.platform == "Win64" && !unreal.no_bootstrap_exe;
    let mut roots: Vec<String> = Vec::new();
    let mut without_exe: Vec<String> = Vec::new();
    for depot in steam.depots.iter().filter(|d| d.enabled) {
        let root = resolve_depot_content_root(
            depot,
            steam,
            Some(build_dir),
            &unreal.platform,
            &unreal.server_platform,
        );
        if roots.contains(&root) {
            continue;
        }
        if expects_exe && depot.source_target == "client" && !has_root_executable(Path::new(&root)) {
            without_exe.push(root.clone());
        }
        roots.push(root);
    }

    if without_exe.is_empty() {
        report.ok("steam.content", "steam", "Conteúdo para upload", roots.join(", "));
    } else {
        report.warn(
            "steam.content",
            "steam",
            "Conteúdo para upload",
            format!(
                "Nenhum .exe na raiz de {}. O jogo pode não abrir pela Steam: escolha a pasta que contém o executável.",
                without_exe.join(", ")
            ),
        );
    }
}

fn check_hooks(profile: &BuildProfile, report: &mut ReportBuilder) {
    let enabled: Vec<_> = profile.automation.hooks.iter().filter(|h| h.enabled).collect();
    if enabled.is_empty() {
        return;
    }
    let empty = enabled.iter().filter(|h| h.command.trim().is_empty()).count();
    if empty > 0 {
        report.warn("hooks", "automation", "Hooks", format!("{empty} hook(s) sem comando serão ignorados."));
    } else {
        report.ok("hooks", "automation", "Hooks", format!("{} hook(s) ativo(s)", enabled.len()));
    }
}

pub fn format_blocking_errors(report: &PreflightReport) -> String {
    report
        .checks
        .iter()
        .filter(|c| c.status == PreflightStatus::Error)
        .map(|c| format!("{}: {}", c.title, c.detail))
        .collect::<Vec<_>>()
        .join(" | ")
}
