use crate::models::{
    ArtifactCleanupResult, BuildHistoryEntry, BuildProfile, DiskVolumeInfo, OutputConfig, OutputDateFormat,
    OutputPlatformFormat, OutputRetentionPolicy, StoredBuildFolderInfo, DEFAULT_ORGANIZATION_PATTERN,
};
use crate::path_keys::normalize_path_key;
use crate::versioning::VersionParts;
use chrono::{DateTime, Local};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{BufReader, Read, Write};
use std::path::{Path, PathBuf};
use walkdir::WalkDir;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

const DEFAULT_VARIANT_TOKEN_VALUE: &str = "Default";
pub const DEFAULT_CHANNEL_TOKEN_VALUE: &str = "internal";
const DEFAULT_STEAM_BRANCH_TOKEN_VALUE: &str = "default";

pub struct OutputRenderContext<'a> {
    pub project_name: &'a str,
    pub config_name: &'a str,
    pub platform: &'a str,
    pub version: &'a str,
    pub stage: &'a str,
    pub build_number: u32,
    pub branch: &'a str,
    pub short_commit: &'a str,
    pub config_variant: Option<&'a str>,
    pub channel: &'a str,
    pub steam_branch: &'a str,
    pub target: &'a str,
    /// When true (multi-configuration builds), append `_{Config}` if the pattern would
    /// otherwise produce colliding folders or `.zip` archives across configurations.
    pub disambiguate_config: bool,
}

impl<'a> OutputRenderContext<'a> {
    /// Context for a profile's build once the source (project, version, git state) is known.
    pub fn for_profile(
        profile: &'a BuildProfile,
        project_name: &'a str,
        version: &'a VersionParts,
        branch: &'a str,
        short_commit: &'a str,
    ) -> Self {
        Self {
            project_name,
            config_name: profile.unreal_config.configuration.as_str(),
            platform: &profile.unreal_config.platform,
            version: &version.base,
            stage: &version.stage,
            build_number: profile.version_config.build_number,
            branch,
            short_commit,
            config_variant: profile.unreal_config.selected_config_variant(),
            channel: &profile.output_config.channel,
            steam_branch: &profile.steam_config.set_live_branch,
            target: &profile.unreal_config.target_name,
            disambiguate_config: profile.unreal_config.is_multi_configuration(),
        }
    }
}

fn token_value(value: &str, fallback: &str) -> String {
    let trimmed = value.trim();
    if trimmed.is_empty() { fallback } else { trimmed }.replace(['/', '\\'], "-")
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ResolvedOutputLayout {
    pub root_dir: PathBuf,
    pub group_dir: Option<PathBuf>,
    pub output_dir: PathBuf,
    pub zip_path: PathBuf,
}

pub fn resolve_root_dir(root_path: &str) -> PathBuf {
    if root_path.trim().is_empty() {
        std::env::var("USERPROFILE")
            .map(|p| PathBuf::from(p).join("UnrealSteamBuilds"))
            .unwrap_or_else(|_| PathBuf::from("C:\\UnrealSteamBuilds"))
    } else {
        PathBuf::from(root_path.trim())
    }
}

/// Resolves the effective build output root, automatically using the OS temporary staging folder
/// when direct cloud upload with automatic local cleanup is enabled.
pub fn resolve_effective_root_dir(cfg: &OutputConfig) -> PathBuf {
    if crate::cloud_storage::uses_auto_cloud_staging(cfg) {
        crate::cloud_storage::resolve_auto_cloud_staging_root()
    } else {
        resolve_root_dir(&cfg.output_root_dir)
    }
}

fn is_windows_reserved_name(segment: &str) -> bool {
    let stem = segment.split('.').next().unwrap_or(segment);
    matches!(
        stem.to_ascii_uppercase().as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

pub(crate) fn sanitize_segment(name: &str) -> String {
    let mut cleaned = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            _ => c,
        })
        .collect::<String>()
        .trim()
        .trim_end_matches('.')
        .trim()
        .to_string();

    if cleaned.is_empty() || cleaned == "." || cleaned == ".." {
        return String::new();
    }
    if is_windows_reserved_name(&cleaned) {
        cleaned.insert(0, '_');
    }
    cleaned
}

fn sanitize_relative_subpath(raw: &str) -> PathBuf {
    let mut path = PathBuf::new();
    for part in raw.split(['/', '\\']) {
        let trimmed = part.trim();
        if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
            continue;
        }
        let seg = sanitize_segment(trimmed);
        if !seg.is_empty() {
            path.push(seg);
        }
    }
    path
}

fn format_date_for_output(format: OutputDateFormat, now: DateTime<Local>) -> String {
    match format {
        OutputDateFormat::DdMmYyyy => now.format("%d-%m-%Y").to_string(),
        OutputDateFormat::YyyyMmDd => now.format("%Y-%m-%d").to_string(),
        OutputDateFormat::DdMmYyyyCompact => now.format("%d%m%Y").to_string(),
        OutputDateFormat::YyyyMmDdCompact => now.format("%Y%m%d").to_string(),
    }
}

fn format_platform_for_output(format: OutputPlatformFormat, platform: &str) -> &str {
    match format {
        OutputPlatformFormat::Unreal => platform,
        OutputPlatformFormat::Friendly => match platform {
            "Win64" => "PC",
            "Linux" => "Linux",
            "LinuxArm64" => "LinuxARM64",
            "Mac" => "Mac",
            other => other,
        },
        OutputPlatformFormat::OsName => match platform {
            "Win64" => "Windows",
            "Linux" | "LinuxArm64" => "Linux",
            "Mac" => "macOS",
            other => other,
        },
    }
}

fn is_token_separator(c: char) -> bool {
    matches!(c, '-' | '_' | '.' | '+' | ' ')
}

fn expand_tokens<F>(template: &str, lookup: F) -> String
where
    F: Fn(&str) -> Option<String>,
{
    let mut out = String::with_capacity(template.len() + 16);
    let mut rest = template;
    while let Some(open) = rest.find('{') {
        out.push_str(&rest[..open]);
        let after_open = &rest[open + 1..];
        if let Some(close) = after_open.find('}') {
            let key = &after_open[..close];
            if let Some(val) = lookup(key) {
                rest = &after_open[close + 1..];
                if val.is_empty() {
                    // An empty token takes one neighboring separator with it, so
                    // "{Version}-{Stage}" renders "1.0.0" instead of "1.0.0-".
                    if out.ends_with(is_token_separator) {
                        out.pop();
                    } else if rest.starts_with(is_token_separator) {
                        rest = &rest[1..];
                    }
                } else {
                    out.push_str(&val);
                }
                continue;
            }
        }
        out.push('{');
        rest = after_open;
    }
    out.push_str(rest);
    out
}

fn render_output_template(
    template: &str,
    cfg: &OutputConfig,
    ctx: &OutputRenderContext<'_>,
    now: DateTime<Local>,
    folder_name: Option<&str>,
    group_name: Option<&str>,
) -> String {
    let date_str = format_date_for_output(cfg.date_format, now);
    let day_str = now.format("%d").to_string();
    let month_str = now.format("%m").to_string();
    let year_str = now.format("%Y").to_string();
    let time_str = now.format("%H-%M").to_string();
    let platform_str = format_platform_for_output(cfg.platform_format, ctx.platform);
    let safe_branch = if ctx.branch.trim().is_empty() {
        "local".to_string()
    } else {
        ctx.branch.trim().replace(['/', '\\'], "-")
    };
    let safe_commit = if ctx.short_commit.trim().is_empty() {
        "local"
    } else {
        ctx.short_commit.trim()
    };
    let build_str = ctx.build_number.to_string();
    let variant_str = ctx
        .config_variant
        .map(str::trim)
        .filter(|v| !v.is_empty())
        .unwrap_or(DEFAULT_VARIANT_TOKEN_VALUE)
        .replace(['/', '\\'], "-");

    expand_tokens(template, |key| match key.to_ascii_lowercase().as_str() {
        "projectname" | "project" => Some(ctx.project_name.to_string()),
        "config" => Some(ctx.config_name.to_string()),
        "platform" => Some(platform_str.to_string()),
        "version" => Some(ctx.version.to_string()),
        "stage" => Some(ctx.stage.trim().replace(['/', '\\'], "-")),
        "build" => Some(build_str.clone()),
        "branch" => Some(safe_branch.clone()),
        "shortcommit" | "short_commit" => Some(safe_commit.to_string()),
        "variant" | "configvariant" => Some(variant_str.clone()),
        "channel" => Some(token_value(ctx.channel, DEFAULT_CHANNEL_TOKEN_VALUE)),
        "steambranch" | "steam_branch" => {
            Some(token_value(ctx.steam_branch, DEFAULT_STEAM_BRANCH_TOKEN_VALUE))
        }
        "target" => Some(token_value(ctx.target, ctx.project_name)),
        "date" => Some(date_str.clone()),
        "day" => Some(day_str.clone()),
        "month" => Some(month_str.clone()),
        "year" => Some(year_str.clone()),
        "time" => Some(time_str.clone()),
        "foldername" | "folder_name" => folder_name.map(str::to_string),
        "groupname" | "group_name" | "organizationfolder" => group_name.map(str::to_string),
        _ => None,
    })
}

/// Appends `-{Stage}` after every `{Version}` of a pattern written when `{Version}` still carried the
/// pre-release label, so the rendered names stay the same.
pub fn split_stage_from_version_token(pattern: &str) -> String {
    if pattern.to_ascii_lowercase().contains("{stage}") {
        return pattern.to_string();
    }
    let mut out = String::with_capacity(pattern.len() + 8);
    let mut rest = pattern;
    while let Some(open) = rest.find('{') {
        out.push_str(&rest[..open]);
        let after_open = &rest[open..];
        match after_open.find('}') {
            Some(close) => {
                let token = &after_open[..=close];
                out.push_str(token);
                if token[1..token.len() - 1].eq_ignore_ascii_case("version") {
                    out.push_str("-{Stage}");
                }
                rest = &after_open[close + 1..];
            }
            None => {
                out.push_str(after_open);
                rest = "";
            }
        }
    }
    out.push_str(rest);
    out
}

pub fn split_stage_from_version_tokens(cfg: &mut OutputConfig) {
    cfg.folder_name_pattern = split_stage_from_version_token(&cfg.folder_name_pattern);
    cfg.zip_name_pattern = split_stage_from_version_token(&cfg.zip_name_pattern);
    cfg.organization_pattern = split_stage_from_version_token(&cfg.organization_pattern);
}

fn pattern_has_config_token(template: &str) -> bool {
    pattern_has_token(template, "{Config}")
}

fn pattern_has_token(template: &str, token: &str) -> bool {
    template.to_ascii_lowercase().contains(&token.to_ascii_lowercase())
}

/// Puts the platform in folder and archive names that several platforms would otherwise share.
pub fn add_platform_to_names(cfg: &mut OutputConfig) {
    const PLATFORM: &str = "{Platform}";
    let organization = match cfg.organization_pattern.trim() {
        "" => DEFAULT_ORGANIZATION_PATTERN,
        pattern => pattern,
    };
    let group_has_platform = cfg.organize_builds && pattern_has_token(organization, PLATFORM);

    let folder = folder_name_template(cfg).to_string();
    let mut folder_has_platform = pattern_has_token(&folder, PLATFORM);
    if !folder_has_platform && !group_has_platform {
        cfg.folder_name_pattern = format!("{folder}_{PLATFORM}");
        folder_has_platform = true;
    }

    let archive = zip_name_template(cfg).to_string();
    let archive_has_platform = pattern_has_token(&archive, PLATFORM)
        || (folder_has_platform && pattern_has_token(&archive, "{FolderName}"))
        || (group_has_platform && pattern_has_token(&archive, "{GroupName}"));
    let is_beside_the_group = cfg.zip_output_dir.trim().is_empty() && group_has_platform;
    if !archive_has_platform && !is_beside_the_group {
        let stem = archive.strip_suffix(".zip").unwrap_or(&archive);
        cfg.zip_name_pattern = format!("{stem}_{PLATFORM}.zip");
    }
}

fn folder_name_template(cfg: &OutputConfig) -> &str {
    match cfg.folder_name_pattern.trim() {
        "" if cfg.organize_builds => "{ProjectName}",
        "" => "{ProjectName}_{Config}_v{Version}-{Stage}",
        _ => cfg.folder_name_pattern.as_str(),
    }
}

fn zip_name_template(cfg: &OutputConfig) -> &str {
    if cfg.zip_name_pattern.trim().is_empty() {
        "{FolderName}.zip"
    } else {
        cfg.zip_name_pattern.as_str()
    }
}

fn append_config_suffix_to_path(path: &mut PathBuf, config_name: &str) {
    let safe_cfg = sanitize_segment(config_name);
    if safe_cfg.is_empty() {
        return;
    }
    if let Some(leaf) = path.file_name().and_then(|s| s.to_str()).map(str::to_string) {
        if !leaf.to_ascii_lowercase().contains(&safe_cfg.to_ascii_lowercase()) {
            path.set_file_name(format!("{leaf}_{safe_cfg}"));
        }
    }
}

pub fn resolve_output_layout_with_now(
    cfg: &OutputConfig,
    ctx: &OutputRenderContext<'_>,
    now: DateTime<Local>,
) -> ResolvedOutputLayout {
    let root_dir = resolve_effective_root_dir(cfg);

    let mut org_has_config = false;
    let group_dir = if cfg.organize_builds {
        let org_tpl = if cfg.organization_pattern.trim().is_empty() {
            DEFAULT_ORGANIZATION_PATTERN
        } else {
            cfg.organization_pattern.as_str()
        };
        org_has_config = pattern_has_config_token(org_tpl);
        let rendered_org = render_output_template(org_tpl, cfg, ctx, now, None, None);
        let mut sub = sanitize_relative_subpath(&rendered_org);
        if sub.as_os_str().is_empty() {
            let fallback = render_output_template(
                DEFAULT_ORGANIZATION_PATTERN,
                cfg,
                ctx,
                now,
                None,
                None,
            );
            sub = sanitize_relative_subpath(&fallback);
        }
        if sub.as_os_str().is_empty() {
            sub.push("Build");
        }
        Some(root_dir.join(sub))
    } else {
        None
    };

    let folder_base = group_dir.as_deref().unwrap_or(&root_dir);
    let folder_tpl = folder_name_template(cfg);
    let folder_has_config = pattern_has_config_token(folder_tpl);
    let rendered_folder = render_output_template(folder_tpl, cfg, ctx, now, None, None);
    let mut folder_sub = sanitize_relative_subpath(&rendered_folder);
    if folder_sub.as_os_str().is_empty() {
        let fallback_name = sanitize_segment(ctx.project_name);
        folder_sub.push(if fallback_name.is_empty() {
            "UnrealBuild".to_string()
        } else {
            fallback_name
        });
    }
    if ctx.disambiguate_config && !org_has_config && !folder_has_config {
        append_config_suffix_to_path(&mut folder_sub, ctx.config_name);
    }
    let output_dir = folder_base.join(folder_sub);

    let zip_path = resolve_zip_path_with_now(cfg, ctx, &output_dir, group_dir.as_deref(), now);

    ResolvedOutputLayout {
        root_dir,
        group_dir,
        output_dir,
        zip_path,
    }
}

pub fn resolve_output_layout(
    cfg: &OutputConfig,
    ctx: &OutputRenderContext<'_>,
) -> ResolvedOutputLayout {
    resolve_output_layout_with_now(cfg, ctx, Local::now())
}

pub fn resolve_zip_path_with_now(
    cfg: &OutputConfig,
    ctx: &OutputRenderContext<'_>,
    output_dir: &Path,
    group_dir: Option<&Path>,
    now: DateTime<Local>,
) -> PathBuf {
    let folder_name = output_dir
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("UnrealBuild");
    let group_name = group_dir
        .and_then(|g| g.file_name())
        .and_then(|s| s.to_str())
        .unwrap_or(folder_name);

    let zip_dir = if !crate::cloud_storage::uses_auto_cloud_staging(cfg)
        && !cfg.zip_output_dir.trim().is_empty()
    {
        PathBuf::from(cfg.zip_output_dir.trim())
    } else if let Some(gd) = group_dir {
        gd.to_path_buf()
    } else {
        output_dir
            .parent()
            .unwrap_or(output_dir)
            .to_path_buf()
    };

    let tpl = zip_name_template(cfg);
    let rendered = render_output_template(
        tpl,
        cfg,
        ctx,
        now,
        Some(folder_name),
        Some(group_name),
    );
    let mut safe_name = sanitize_segment(&rendered);
    if safe_name.is_empty() {
        safe_name = sanitize_segment(folder_name);
        if safe_name.is_empty() {
            safe_name = "UnrealBuild".to_string();
        }
    }
    if ctx.disambiguate_config {
        let cfg_seg = sanitize_segment(ctx.config_name);
        let cfg_lower = cfg_seg.to_ascii_lowercase();
        let name_has_cfg = !cfg_lower.is_empty() && safe_name.to_ascii_lowercase().contains(&cfg_lower);
        let zip_in_custom_dir = !crate::cloud_storage::uses_auto_cloud_staging(cfg)
            && !cfg.zip_output_dir.trim().is_empty();
        let group_has_cfg = !zip_in_custom_dir
            && group_dir
                .map(|g| g.to_string_lossy().to_ascii_lowercase().contains(&cfg_lower))
                .unwrap_or(false);
        if !cfg_seg.is_empty() && !name_has_cfg && !group_has_cfg {
            let stem = if safe_name.len() >= 4 && safe_name[safe_name.len() - 4..].eq_ignore_ascii_case(".zip") {
                &safe_name[..safe_name.len() - 4]
            } else {
                safe_name.as_str()
            };
            safe_name = format!("{stem}_{cfg_seg}.zip");
        }
    }
    if !safe_name.to_lowercase().ends_with(".zip") {
        safe_name.push_str(".zip");
    }
    zip_dir.join(safe_name)
}

pub fn resolve_zip_path_for_output(
    cfg: &OutputConfig,
    ctx: &OutputRenderContext<'_>,
    output_dir: &Path,
    group_dir: Option<&Path>,
) -> PathBuf {
    resolve_zip_path_with_now(cfg, ctx, output_dir, group_dir, Local::now())
}

/// Folder that groups the builds of a version, for a build that is already in `output_dir`.
pub fn existing_group_dir(root_dir: &Path, output_dir: &Path) -> Option<PathBuf> {
    let group = output_dir.parent()?;
    let root_key = normalize_path_key(&root_dir.to_string_lossy());
    let group_key = normalize_path_key(&group.to_string_lossy());
    let is_inside_root = group_key
        .strip_prefix(&root_key)
        .is_some_and(|rest| rest.starts_with('\\'));
    (!root_key.is_empty() && is_inside_root).then(|| group.to_path_buf())
}

pub fn dir_size_bytes(dir: &Path) -> u64 {
    if !dir.exists() {
        return 0;
    }
    WalkDir::new(dir)
        .into_iter()
        .flatten()
        .filter_map(|e| e.metadata().ok())
        .filter(|m| m.is_file())
        .map(|m| m.len())
        .sum()
}

struct RetainedArtifact {
    output_dir: PathBuf,
    zip_path: Option<PathBuf>,
}

pub(crate) fn prune_empty_ancestor_dirs(start: Option<&Path>, stop_roots: &[PathBuf]) {
    let stop_keys: HashSet<String> = stop_roots
        .iter()
        .map(|p| normalize_path_key(&p.to_string_lossy()))
        .filter(|k| !k.is_empty())
        .collect();
    if stop_keys.is_empty() {
        return;
    }

    let mut cur = start.map(Path::to_path_buf);
    while let Some(dir) = cur {
        let key = normalize_path_key(&dir.to_string_lossy());
        if key.is_empty() || stop_keys.contains(&key) || dir.parent().is_none() {
            break;
        }
        let is_inside_stop_root = stop_keys.iter().any(|root| {
            key.starts_with(root) && key.as_bytes().get(root.len()) == Some(&b'\\')
        });
        if !is_inside_stop_root {
            break;
        }
        if fs::remove_dir(&dir).is_err() {
            break;
        }
        cur = dir.parent().map(Path::to_path_buf);
    }
}

fn remove_retained_artifact<F>(
    artifact: &RetainedArtifact,
    reason: &str,
    stop_roots: &[PathBuf],
    log: &mut F,
) where
    F: FnMut(&str, &str),
{
    if artifact.output_dir.is_dir() {
        log(
            "info",
            &format!("Política de disco ({reason}): removendo {}", artifact.output_dir.display()),
        );
        if let Err(e) = fs::remove_dir_all(&artifact.output_dir) {
            log(
                "warn",
                &format!("Não foi possível remover pasta antiga {}: {e}", artifact.output_dir.display()),
            );
        }
    }
    if let Some(zip) = artifact.zip_path.as_ref().filter(|z| z.is_file()) {
        log("info", &format!("Política de disco ({reason}): removendo {}", zip.display()));
        if let Err(e) = fs::remove_file(zip) {
            log("warn", &format!("Não foi possível remover ZIP antigo {}: {e}", zip.display()));
        }
    }
    prune_empty_ancestor_dirs(artifact.output_dir.parent(), stop_roots);
    if let Some(zip) = artifact.zip_path.as_ref() {
        prune_empty_ancestor_dirs(zip.parent(), stop_roots);
    }
}

/// Kind of build the disk retention compares, so a Shipping build never replaces a Development one.
#[derive(Debug, Clone, Copy)]
pub struct RetentionScope<'a> {
    pub profile_id: &'a str,
    pub configuration: &'a str,
    pub platform: &'a str,
}

impl RetentionScope<'_> {
    /// Entries that only sent another build to Steam, or that Unreal left halfway, are not builds to keep or replace.
    fn covers(&self, entry: &BuildHistoryEntry) -> bool {
        entry.profile_id == self.profile_id
            && entry.configuration.eq_ignore_ascii_case(self.configuration)
            && entry.platform.eq_ignore_ascii_case(self.platform)
            && !entry.used_finished_build()
            && !entry.has_partial_build()
    }
}

/// Applies the disk retention of the project after a build of the given kind.
pub fn enforce_retention_policy<F>(
    cfg: &OutputConfig,
    current_output: &Path,
    scope: RetentionScope,
    history: &[BuildHistoryEntry],
    mut log: F,
) where
    F: FnMut(&str, &str),
{
    let cur_norm = normalize_path_key(&current_output.to_string_lossy());
    let stop_roots = vec![resolve_effective_root_dir(cfg)];

    let mut past_artifacts: Vec<RetainedArtifact> = Vec::new();
    let mut seen_keys = HashSet::new();
    for entry in history {
        if entry.pinned || !scope.covers(entry) || entry.output_path.trim().is_empty() {
            continue;
        }
        let norm = normalize_path_key(&entry.output_path);
        if norm == cur_norm || !seen_keys.insert(norm) {
            continue;
        }
        let output_dir = PathBuf::from(entry.output_path.trim());
        let zip_path = entry
            .zip_path
            .as_deref()
            .map(str::trim)
            .filter(|z| !z.is_empty())
            .map(PathBuf::from);
        let has_zip = zip_path.as_ref().map(|z| z.is_file()).unwrap_or(false);
        if output_dir.is_dir() || has_zip {
            past_artifacts.push(RetainedArtifact { output_dir, zip_path });
        }
    }

    match cfg.retention_policy {
        OutputRetentionPolicy::KeepAll => {}
        OutputRetentionPolicy::ReplacePrevious => {
            for old in &past_artifacts {
                remove_retained_artifact(old, "Substituir anterior", &stop_roots, &mut log);
            }
        }
        OutputRetentionPolicy::KeepLastN => {
            let keep_previous = cfg.keep_last_count.saturating_sub(1);
            let reason = format!("Manter últimas {}", cfg.keep_last_count);
            for old in past_artifacts.iter().skip(keep_previous) {
                remove_retained_artifact(old, &reason, &stop_roots, &mut log);
            }
        }
    }
}

pub fn compress_folder_to_zip<F>(
    source_dir: &Path,
    zip_path: &Path,
    mut log: F,
) -> Result<u64, String>
where
    F: FnMut(&str, &str),
{
    if !source_dir.exists() {
        return Err(format!(
            "Pasta da build não encontrada para compactar: {}",
            source_dir.display()
        ));
    }
    if let Some(parent) = zip_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Erro criando diretório do .zip: {e}"))?;
    }

    let root_name = source_dir
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or("Build");

    log(
        "info",
        &format!(
            "Compactando {} -> {}...",
            source_dir.display(),
            zip_path.display()
        ),
    );

    let file = File::create(zip_path)
        .map_err(|e| format!("Erro criando arquivo {}: {e}", zip_path.display()))?;
    let mut zip = ZipWriter::new(file);
    let options = SimpleFileOptions::default()
        .compression_method(CompressionMethod::Deflated)
        .compression_level(Some(5))
        .large_file(true);

    let mut buf = vec![0u8; 256 * 1024];
    let mut file_count = 0usize;
    let zip_norm = normalize_path_key(&zip_path.to_string_lossy());

    for entry in WalkDir::new(source_dir).into_iter().flatten() {
        let path = entry.path();
        if normalize_path_key(&path.to_string_lossy()) == zip_norm {
            continue;
        }
        let rel = match path.strip_prefix(source_dir) {
            Ok(r) => r,
            Err(_) => continue,
        };
        if rel.as_os_str().is_empty() {
            continue;
        }
        let zip_entry_name = format!(
            "{}/{}",
            root_name,
            rel.to_string_lossy().replace('\\', "/")
        );

        if path.is_dir() {
            zip.add_directory(format!("{zip_entry_name}/"), options)
                .map_err(|e| format!("Erro adicionando pasta no zip: {e}"))?;
        } else if path.is_file() {
            zip.start_file(&zip_entry_name, options)
                .map_err(|e| format!("Erro iniciando arquivo no zip: {e}"))?;
            let mut f = File::open(path)
                .map_err(|e| format!("Erro lendo {} para zip: {e}", path.display()))?;
            loop {
                let n = f
                    .read(&mut buf)
                    .map_err(|e| format!("Erro lendo bytes para zip: {e}"))?;
                if n == 0 {
                    break;
                }
                zip.write_all(&buf[..n])
                    .map_err(|e| format!("Erro escrevendo zip: {e}"))?;
            }
            file_count += 1;
        }
    }

    zip.finish()
        .map_err(|e| format!("Erro finalizando arquivo zip: {e}"))?;

    let size = fs::metadata(zip_path).map(|m| m.len()).unwrap_or(0);
    let mb = size as f64 / (1024.0 * 1024.0);
    log(
        "success",
        &format!(
            "Compactação concluída: {file_count} arquivos em {} ({mb:.1} MB).",
            zip_path.display()
        ),
    );
    Ok(size)
}

/// Folder every entry of the archive lives in, if there is a single one.
fn archive_wrapper_dir<R: Read + std::io::Seek>(archive: &ZipArchive<R>) -> Option<PathBuf> {
    let mut wrapper: Option<&str> = None;
    for name in archive.file_names() {
        let (first, rest) = name.split_once('/')?;
        if rest.is_empty() && wrapper.is_none() {
            wrapper = Some(first);
            continue;
        }
        if *wrapper.get_or_insert(first) != first {
            return None;
        }
    }
    wrapper.map(PathBuf::from)
}

/// Extracts a build archive into `dest`, without the folder that wraps it, so paths stay short enough for steamcmd.
pub fn extract_build_zip(
    zip_path: &Path,
    dest: &Path,
    on_percent: &mut dyn FnMut(u8),
    is_cancelled: &dyn Fn() -> bool,
) -> Result<(), String> {
    let file = File::open(zip_path)
        .map_err(|e| format!("Erro abrindo {}: {e}", zip_path.display()))?;
    let mut archive = ZipArchive::new(BufReader::new(file))
        .map_err(|e| format!("{} não é um .zip válido: {e}", zip_path.display()))?;
    let wrapper = archive_wrapper_dir(&archive);
    let total_bytes: u64 = (0..archive.len())
        .filter_map(|index| archive.by_index_raw(index).ok().map(|entry| entry.size()))
        .sum();

    fs::create_dir_all(dest).map_err(|e| format!("Erro criando {}: {e}", dest.display()))?;
    let (free_bytes, volume_bytes) = get_volume_space(dest);
    if volume_bytes > 0 && free_bytes < total_bytes {
        return Err(format!(
            "Espaço insuficiente em {} para extrair a build: precisa de {:.1} GB livres.",
            dest.display(),
            total_bytes as f64 / 1_073_741_824.0
        ));
    }

    let mut buf = vec![0u8; 256 * 1024];
    let mut extracted_bytes = 0u64;
    let mut last_percent = 0u8;
    for index in 0..archive.len() {
        let mut entry = archive
            .by_index(index)
            .map_err(|e| format!("Erro lendo {}: {e}", zip_path.display()))?;
        let name = entry
            .enclosed_name()
            .ok_or_else(|| format!("O .zip tem um caminho inválido: {}", entry.name()))?;
        let relative = match &wrapper {
            Some(root) => name.strip_prefix(root).unwrap_or(&name).to_path_buf(),
            None => name,
        };
        let target = dest.join(relative);
        if entry.is_dir() {
            fs::create_dir_all(&target)
                .map_err(|e| format!("Erro criando {}: {e}", target.display()))?;
            continue;
        }
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)
                .map_err(|e| format!("Erro criando {}: {e}", parent.display()))?;
        }
        let mut output = File::create(&target)
            .map_err(|e| format!("Erro criando {}: {e}", target.display()))?;
        loop {
            if is_cancelled() {
                return Err("Execução cancelada pelo usuário.".to_string());
            }
            let read = entry
                .read(&mut buf)
                .map_err(|e| format!("Erro extraindo {}: {e}", target.display()))?;
            if read == 0 {
                break;
            }
            output
                .write_all(&buf[..read])
                .map_err(|e| format!("Erro gravando {}: {e}", target.display()))?;
            extracted_bytes += read as u64;
            let percent = (extracted_bytes * 100 / total_bytes.max(1)).min(100) as u8;
            if percent > last_percent {
                last_percent = percent;
                on_percent(percent);
            }
        }
    }
    Ok(())
}

/// Removes the uncompressed build folder once the `.zip` exists and downstream stages
/// (copies, cloud upload, SteamPipe, hooks) no longer need the loose files.
pub fn cleanup_folder_after_zip<F>(
    cfg: &OutputConfig,
    output_dir: &Path,
    zip_path: Option<&Path>,
    mut log: F,
) -> bool
where
    F: FnMut(&str, &str),
{
    if !cfg.delete_folder_after_zip {
        return false;
    }
    let Some(zp) = zip_path.filter(|p| p.is_file()) else {
        return false;
    };
    if !output_dir.is_dir() {
        return false;
    }
    let out_norm = normalize_path_key(&output_dir.to_string_lossy());
    let zip_norm = normalize_path_key(&zp.to_string_lossy());
    if !out_norm.is_empty()
        && zip_norm.starts_with(&out_norm)
        && zip_norm.as_bytes().get(out_norm.len()) == Some(&b'\\')
    {
        log(
            "warn",
            "Pasta da build preservada porque o arquivo .zip foi salvo dentro dela.",
        );
        return false;
    }
    match fs::remove_dir_all(output_dir) {
        Ok(_) => {
            log(
                "info",
                &format!(
                    "Pasta descompactada removida para economizar espaço (mantido somente {}).",
                    zp.display()
                ),
            );
            true
        }
        Err(e) => {
            log(
                "warn",
                &format!(
                    "Não foi possível remover a pasta descompactada {}: {e}",
                    output_dir.display()
                ),
            );
            false
        }
    }
}

#[cfg(windows)]
pub fn get_volume_space(root_path: &Path) -> (u64, u64) {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;

    let mut check = root_path.to_path_buf();
    while !check.exists() {
        if let Some(parent) = check.parent() {
            if parent == check {
                break;
            }
            check = parent.to_path_buf();
        } else {
            break;
        }
    }
    let wide: Vec<u16> = check
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let mut free_avail: u64 = 0;
    let mut total_bytes: u64 = 0;
    let mut total_free: u64 = 0;
    let ok = unsafe {
        GetDiskFreeSpaceExW(
            wide.as_ptr(),
            &mut free_avail as *mut u64,
            &mut total_bytes as *mut u64,
            &mut total_free as *mut u64,
        )
    };
    if ok != 0 {
        (free_avail, total_bytes)
    } else {
        (0, 0)
    }
}

#[cfg(not(windows))]
pub fn get_volume_space(_root_path: &Path) -> (u64, u64) {
    (0, 0)
}

pub fn collect_disk_volume_info(root_path: &str, history: &[BuildHistoryEntry]) -> DiskVolumeInfo {
    let root = resolve_root_dir(root_path);
    let (free_bytes, total_bytes) = get_volume_space(&root);
    let mut seen_paths = HashSet::new();
    let mut items = Vec::new();
    let mut tracked_builds_bytes = 0u64;

    for entry in history {
        let out_trimmed = entry.output_path.trim();
        if out_trimmed.is_empty() || entry.used_finished_build() {
            continue;
        }
        let norm = normalize_path_key(out_trimmed);
        if !seen_paths.insert(norm) {
            continue;
        }
        let p = Path::new(out_trimmed);
        let dir_exists = p.exists();
        let zip_exists = entry
            .zip_path
            .as_deref()
            .map(|z| !z.trim().is_empty() && Path::new(z).exists())
            .unwrap_or(false);
        if !dir_exists && !zip_exists {
            continue;
        }
        let mut size = if dir_exists {
            if entry.output_size_bytes > 0 {
                entry.output_size_bytes
            } else {
                dir_size_bytes(p)
            }
        } else {
            0
        };
        if let Some(zp) = entry.zip_path.as_deref() {
            if let Ok(meta) = fs::metadata(zp) {
                size = size.saturating_add(meta.len());
            }
        }
        tracked_builds_bytes = tracked_builds_bytes.saturating_add(size);
        let folder_label = p
            .strip_prefix(&root)
            .ok()
            .filter(|rel| !rel.as_os_str().is_empty())
            .map(|rel| rel.to_string_lossy().to_string())
            .unwrap_or_else(|| {
                p.file_name()
                    .and_then(|s| s.to_str())
                    .unwrap_or(&entry.version)
                    .to_string()
            });
        items.push(StoredBuildFolderInfo {
            history_id: entry.id.clone(),
            project_name: entry.project_name.clone(),
            version: entry.version.clone(),
            build_number: entry.build_number,
            label: folder_label,
            output_path: entry.output_path.clone(),
            zip_path: entry.zip_path.clone(),
            size_bytes: size,
            pinned: entry.pinned,
            status: entry.status.clone(),
            finished_at: entry.finished_at.clone(),
        });
    }

    DiskVolumeInfo {
        root_path: root.to_string_lossy().to_string(),
        free_bytes,
        total_bytes,
        tracked_builds_bytes,
        items,
    }
}

pub fn delete_artifacts_for_entries(
    history: &mut [BuildHistoryEntry],
    ids: &[String],
    stop_roots: &[PathBuf],
) -> ArtifactCleanupResult {
    let target_ids: HashSet<&str> = ids.iter().map(|s| s.as_str()).collect();
    let mut deleted_count = 0usize;
    let mut freed_bytes = 0u64;
    let mut errors = Vec::new();

    for entry in history.iter_mut() {
        if !target_ids.contains(entry.id.as_str()) {
            continue;
        }
        if entry.pinned {
            errors.push(format!(
                "Build #{} está fixada e foi ignorada.",
                entry.build_number
            ));
            continue;
        }
        let mut removed_any = false;
        let out = entry.output_path.trim().to_string();
        if !out.is_empty() {
            let p = Path::new(&out);
            if p.exists() {
                let sz = if entry.output_size_bytes > 0 {
                    entry.output_size_bytes
                } else {
                    dir_size_bytes(p)
                };
                match fs::remove_dir_all(p) {
                    Ok(_) => {
                        freed_bytes = freed_bytes.saturating_add(sz);
                        entry.output_size_bytes = 0;
                        removed_any = true;
                        prune_empty_ancestor_dirs(p.parent(), stop_roots);
                    }
                    Err(e) => errors.push(format!("Erro removendo {}: {e}", p.display())),
                }
            }
        }
        if let Some(zp) = entry.zip_path.clone() {
            let zp_path = Path::new(zp.trim());
            if !zp.trim().is_empty() && zp_path.exists() {
                let sz = fs::metadata(zp_path).map(|m| m.len()).unwrap_or(0);
                match fs::remove_file(zp_path) {
                    Ok(_) => {
                        freed_bytes = freed_bytes.saturating_add(sz);
                        entry.zip_path = None;
                        removed_any = true;
                        prune_empty_ancestor_dirs(zp_path.parent(), stop_roots);
                    }
                    Err(e) => {
                        errors.push(format!("Erro removendo ZIP {}: {e}", zp_path.display()))
                    }
                }
            }
        }
        if removed_any {
            deleted_count += 1;
        }
    }

    ArtifactCleanupResult {
        deleted_count,
        freed_bytes,
        errors,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{
        BuildSource, BuildStatus, BuildTrigger, EnqueueBuildRequest, PipelineActionMode, ScheduleBuildOverrides,
    };
    use chrono::TimeZone;
    use uuid::Uuid;

    fn sample_output_config(root: &Path) -> OutputConfig {
        OutputConfig {
            output_root_dir: root.to_string_lossy().to_string(),
            folder_name_pattern: "{ProjectName}_{Config}_v{Version}-{Stage}".to_string(),
            retention_policy: OutputRetentionPolicy::KeepLastN,
            keep_last_count: 1,
            create_zip: true,
            delete_folder_after_zip: true,
            zip_name_pattern: "{FolderName}.zip".to_string(),
            zip_output_dir: String::new(),
            organize_builds: false,
            organization_pattern: DEFAULT_ORGANIZATION_PATTERN.to_string(),
            date_format: OutputDateFormat::DdMmYyyy,
            platform_format: OutputPlatformFormat::Friendly,
            channel: String::new(),
            storage_target_ids: Vec::new(),
            cloud_target: Default::default(),
        }
    }

    fn sample_context() -> OutputRenderContext<'static> {
        OutputRenderContext {
            project_name: "MyGame",
            config_name: "Development",
            platform: "Win64",
            version: "1.0.11",
            stage: "dev",
            build_number: 42,
            branch: "feature/ui",
            short_commit: "abc1234",
            config_variant: None,
            channel: "",
            steam_branch: "",
            target: "",
            disambiguate_config: false,
        }
    }

    fn fixed_now() -> DateTime<Local> {
        Local.with_ymd_and_hms(2026, 12, 7, 14, 5, 0).unwrap()
    }

    #[test]
    fn organized_layout_places_project_folder_and_zip_inside_release_folder() {
        let root = PathBuf::from("C:\\Builds");
        let mut cfg = sample_output_config(&root);
        cfg.organize_builds = true;
        cfg.folder_name_pattern = "{ProjectName}".to_string();

        let layout = resolve_output_layout_with_now(&cfg, &sample_context(), fixed_now());
        assert_eq!(
            layout.group_dir.as_deref(),
            Some(Path::new("C:\\Builds\\07-12-2026-PC-v1.0.11-dev"))
        );
        assert_eq!(
            layout.output_dir,
            Path::new("C:\\Builds\\07-12-2026-PC-v1.0.11-dev\\MyGame")
        );
        assert_eq!(
            layout.zip_path,
            Path::new("C:\\Builds\\07-12-2026-PC-v1.0.11-dev\\MyGame.zip")
        );
        assert_eq!(existing_group_dir(&layout.root_dir, &layout.output_dir), layout.group_dir);
    }

    #[test]
    fn a_build_outside_a_version_folder_has_no_group() {
        let root = Path::new("C:\\Builds");
        assert_eq!(existing_group_dir(root, Path::new("C:\\Builds\\MyGame")), None);
        assert_eq!(existing_group_dir(root, Path::new("C:\\BuildsOld\\v1\\MyGame")), None);
        assert_eq!(existing_group_dir(Path::new(""), Path::new("C:\\Builds\\v1\\MyGame")), None);
    }

    #[test]
    fn variant_token_uses_selected_variant_or_default() {
        let root = PathBuf::from("C:\\Builds");
        let mut cfg = sample_output_config(&root);
        cfg.organize_builds = false;
        cfg.folder_name_pattern = "{ProjectName}-{Variant}".to_string();

        let base = resolve_output_layout_with_now(&cfg, &sample_context(), fixed_now());
        assert_eq!(base.output_dir, Path::new("C:\\Builds\\MyGame-Default"));

        let mut ctx = sample_context();
        ctx.config_variant = Some("NoSteam");
        let variant = resolve_output_layout_with_now(&cfg, &ctx, fixed_now());
        assert_eq!(variant.output_dir, Path::new("C:\\Builds\\MyGame-NoSteam"));
    }

    #[test]
    fn unorganized_layout_preserves_flat_structure() {
        let root = PathBuf::from("C:\\Builds");
        let mut cfg = sample_output_config(&root);
        cfg.organize_builds = false;
        cfg.platform_format = OutputPlatformFormat::Unreal;

        let layout = resolve_output_layout_with_now(&cfg, &sample_context(), fixed_now());
        assert!(layout.group_dir.is_none());
        assert_eq!(
            layout.output_dir,
            Path::new("C:\\Builds\\MyGame_Development_v1.0.11-dev")
        );
        assert_eq!(
            layout.zip_path,
            Path::new("C:\\Builds\\MyGame_Development_v1.0.11-dev.zip")
        );
    }

    #[test]
    fn tokens_support_custom_combinations_nested_slashes_and_sanitization() {
        let root = PathBuf::from("C:\\Builds");
        let mut cfg = sample_output_config(&root);
        cfg.organize_builds = true;
        cfg.organization_pattern = "{Date}/{Platform}/{Version}-b{Build}/../escape".to_string();
        cfg.folder_name_pattern = "{Date}{Platform}{Version}{Build}".to_string();
        cfg.zip_name_pattern = "{GroupName}-{ProjectName}.zip".to_string();
        cfg.date_format = OutputDateFormat::YyyyMmDd;
        cfg.platform_format = OutputPlatformFormat::OsName;

        let layout = resolve_output_layout_with_now(&cfg, &sample_context(), fixed_now());
        assert_eq!(
            layout.group_dir.as_deref(),
            Some(Path::new("C:\\Builds\\2026-12-07\\Windows\\1.0.11-b42\\escape"))
        );
        assert_eq!(
            layout.output_dir,
            Path::new(
                "C:\\Builds\\2026-12-07\\Windows\\1.0.11-b42\\escape\\2026-12-07Windows1.0.1142"
            )
        );
        assert_eq!(
            layout.zip_path,
            Path::new(
                "C:\\Builds\\2026-12-07\\Windows\\1.0.11-b42\\escape\\escape-MyGame.zip"
            )
        );
    }

    #[test]
    fn stage_token_is_separate_from_version_and_config() {
        let root = PathBuf::from("C:\\Builds");
        let mut cfg = sample_output_config(&root);
        cfg.folder_name_pattern = "{ProjectName}_v{Version}_{Config}".to_string();
        let layout = resolve_output_layout_with_now(&cfg, &sample_context(), fixed_now());
        assert_eq!(layout.output_dir, Path::new("C:\\Builds\\MyGame_v1.0.11_Development"));

        cfg.folder_name_pattern = "{ProjectName}_v{Version}-{Stage}_{Config}".to_string();
        let layout = resolve_output_layout_with_now(&cfg, &sample_context(), fixed_now());
        assert_eq!(layout.output_dir, Path::new("C:\\Builds\\MyGame_v1.0.11-dev_Development"));
    }

    #[test]
    fn empty_stage_drops_one_neighboring_separator() {
        let root = PathBuf::from("C:\\Builds");
        let mut cfg = sample_output_config(&root);
        let mut ctx = sample_context();
        ctx.stage = "";

        let layout = resolve_output_layout_with_now(&cfg, &ctx, fixed_now());
        assert_eq!(layout.output_dir, Path::new("C:\\Builds\\MyGame_Development_v1.0.11"));

        cfg.folder_name_pattern = "{Stage}_{ProjectName}+{Stage}+b{Build}".to_string();
        let layout = resolve_output_layout_with_now(&cfg, &ctx, fixed_now());
        assert_eq!(layout.output_dir, Path::new("C:\\Builds\\MyGame+b42"));
    }

    #[test]
    fn version_tokens_of_old_patterns_keep_their_stage() {
        assert_eq!(
            split_stage_from_version_token("{ProjectName}_{Config}_v{Version}"),
            "{ProjectName}_{Config}_v{Version}-{Stage}"
        );
        assert_eq!(
            split_stage_from_version_token("{version}/{Platform}-{VERSION}.zip"),
            "{version}-{Stage}/{Platform}-{VERSION}-{Stage}.zip"
        );
        assert_eq!(
            split_stage_from_version_token("v{Version}-{stage}_{Config}"),
            "v{Version}-{stage}_{Config}"
        );
        assert_eq!(split_stage_from_version_token("{FolderName}.zip"), "{FolderName}.zip");
        assert_eq!(split_stage_from_version_token("broken{Version"), "broken{Version");

        let root = PathBuf::from("C:\\Builds");
        let mut cfg = sample_output_config(&root);
        cfg.organize_builds = true;
        cfg.folder_name_pattern = "{ProjectName}_{Config}_v{Version}".to_string();
        cfg.organization_pattern = "{Date}-{Platform}-v{Version}".to_string();
        split_stage_from_version_tokens(&mut cfg);
        let layout = resolve_output_layout_with_now(&cfg, &sample_context(), fixed_now());
        assert_eq!(
            layout.output_dir,
            Path::new("C:\\Builds\\07-12-2026-PC-v1.0.11-dev\\MyGame_Development_v1.0.11-dev")
        );
    }

    #[test]
    fn legacy_output_config_json_deserializes_with_safe_defaults() {
        let legacy_json = r#"{
            "outputRootDir": "D:\\Builds",
            "folderNamePattern": "{ProjectName}_{Config}_v{Version}",
            "retentionPolicy": "keep_last_n",
            "keepLastCount": 3,
            "createZip": true,
            "zipNamePattern": "{FolderName}.zip",
            "zipOutputDir": ""
        }"#;
        let parsed: OutputConfig = serde_json::from_str(legacy_json).unwrap();
        assert!(!parsed.organize_builds);
        assert!(parsed.delete_folder_after_zip);
        assert_eq!(parsed.organization_pattern, DEFAULT_ORGANIZATION_PATTERN);
        assert_eq!(parsed.date_format, OutputDateFormat::DdMmYyyy);
        assert_eq!(parsed.platform_format, OutputPlatformFormat::Unreal);
    }

    #[test]
    fn retention_and_cleanup_prune_empty_organized_folders_only() {
        let root = std::env::temp_dir().join(format!("ubs_org_clean_{}", Uuid::new_v4()));
        let old_group = root.join("07-12-2026-PC-v1.0.11-dev");
        let old_build = old_group.join("MyGame");
        let old_zip = old_group.join("MyGame.zip");
        let cur_group = root.join("07-12-2026-PC-v1.0.12-dev");
        let cur_build = cur_group.join("MyGame");
        fs::create_dir_all(&old_build).unwrap();
        fs::write(old_build.join("Game.exe"), b"old").unwrap();
        fs::write(&old_zip, b"zip").unwrap();
        fs::create_dir_all(&cur_build).unwrap();
        fs::write(cur_build.join("Game.exe"), b"new").unwrap();

        let mut cfg = sample_output_config(&root);
        cfg.organize_builds = true;
        cfg.retention_policy = OutputRetentionPolicy::ReplacePrevious;

        let history = vec![BuildHistoryEntry {
            id: "h1".to_string(),
            profile_id: "p1".to_string(),
            profile_name: "Dev".to_string(),
            project_name: "MyGame".to_string(),
            started_at: "2026-12-07T10:00:00Z".to_string(),
            finished_at: "2026-12-07T10:05:00Z".to_string(),
            duration_secs: 300.0,
            author: "Spike".to_string(),
            git_branch: "main".to_string(),
            git_commit: "abc".to_string(),
            git_commit_subject: String::new(),
            version: "1.0.11-dev".to_string(),
            build_number: 11,
            engine_version: "5.5".to_string(),
            platform: "Win64".to_string(),
            configuration: "Development".to_string(),
            output_path: old_build.to_string_lossy().to_string(),
            zip_path: Some(old_zip.to_string_lossy().to_string()),
            output_size_bytes: 3,
            steam_uploaded: false,
            steam_app_id: None,
            steam_build_id: None,
            steam_branch: None,
            steam_preview: false,
            stages_executed: Vec::new(),
            status: BuildStatus::Success,
            error_message: None,
            log_file_path: String::new(),
            pinned: false,
            maps_used: Vec::new(),
            trigger: BuildTrigger::default(),
            config_variant: None,
            copies: Vec::new(),
            cloud_uploads: Vec::new(),
            batch: None,
            steam_target_branch: None,
            steam_live: None,
            source_entry_id: None,
            request: None,
        }];

        let scope = RetentionScope {
            profile_id: "p1",
            configuration: "Development",
            platform: "Win64",
        };
        enforce_retention_policy(&cfg, &cur_build, scope, &history, |_, _| {});
        assert!(!old_build.exists());
        assert!(!old_zip.exists());
        assert!(!old_group.exists());
        assert!(cur_build.exists());
        assert!(root.exists());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn auto_cloud_staging_uses_os_temp_and_ignores_foreign_paths() {
        let mut cfg = sample_output_config(Path::new("Z:\\TeammateNonExistentDrive\\Builds"));
        cfg.zip_output_dir = "Z:\\TeammateNonExistentDrive\\Zips".to_string();
        cfg.cloud_target.mode = crate::models::OutputDestinationMode::GoogleDrive;
        cfg.cloud_target.delete_local_after_upload = true;

        let now = Local.with_ymd_and_hms(2026, 12, 18, 18, 30, 0).unwrap();
        let layout = resolve_output_layout_with_now(&cfg, &sample_context(), now);
        let expected_root = crate::cloud_storage::resolve_auto_cloud_staging_root();

        assert_eq!(layout.root_dir, expected_root);
        assert!(layout.output_dir.starts_with(&expected_root));
        assert!(layout.zip_path.starts_with(&expected_root));
    }

    #[test]
    fn cleanup_folder_after_zip_removes_build_folder_and_keeps_zip() {
        let root = std::env::temp_dir().join(format!("ubs_zip_clean_{}", Uuid::new_v4()));
        let group = root.join("18-12-2026-Win64-v1.0.0");
        let build_dir = group.join("MyGame");
        let zip_file = group.join("MyGame.zip");
        fs::create_dir_all(&build_dir).unwrap();
        fs::write(build_dir.join("MyGame.exe"), b"exe").unwrap();
        fs::write(&zip_file, b"zipbytes").unwrap();

        let mut cfg = sample_output_config(&root);
        cfg.delete_folder_after_zip = false;
        assert!(!cleanup_folder_after_zip(&cfg, &build_dir, Some(&zip_file), |_, _| {}));
        assert!(build_dir.is_dir());

        cfg.delete_folder_after_zip = true;
        assert!(!cleanup_folder_after_zip(&cfg, &build_dir, None, |_, _| {}));
        assert!(build_dir.is_dir());

        assert!(cleanup_folder_after_zip(&cfg, &build_dir, Some(&zip_file), |_, _| {}));
        assert!(!build_dir.exists());
        assert!(zip_file.is_file());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn multi_config_disambiguates_separate_folders_and_zips_without_duplicating_config() {
        let root = PathBuf::from("C:\\Builds");
        let mut cfg = sample_output_config(&root);
        cfg.organize_builds = true;
        cfg.organization_pattern = "{Date}-{Platform}-v{Version}-{Stage}".to_string();
        cfg.folder_name_pattern = "{ProjectName}".to_string();
        cfg.zip_name_pattern = "{FolderName}.zip".to_string();

        let mut dev_ctx = sample_context();
        dev_ctx.config_name = "Development";
        dev_ctx.disambiguate_config = true;

        let mut ship_ctx = sample_context();
        ship_ctx.config_name = "Shipping";
        ship_ctx.disambiguate_config = true;

        let dev = resolve_output_layout_with_now(&cfg, &dev_ctx, fixed_now());
        let ship = resolve_output_layout_with_now(&cfg, &ship_ctx, fixed_now());

        assert_eq!(
            dev.output_dir,
            Path::new("C:\\Builds\\07-12-2026-PC-v1.0.11-dev\\MyGame_Development")
        );
        assert_eq!(
            dev.zip_path,
            Path::new("C:\\Builds\\07-12-2026-PC-v1.0.11-dev\\MyGame_Development.zip")
        );
        assert_eq!(
            ship.output_dir,
            Path::new("C:\\Builds\\07-12-2026-PC-v1.0.11-dev\\MyGame_Shipping")
        );
        assert_eq!(
            ship.zip_path,
            Path::new("C:\\Builds\\07-12-2026-PC-v1.0.11-dev\\MyGame_Shipping.zip")
        );

        // Patterns that omit {FolderName} and {Config} in zip still get separate zips.
        cfg.zip_name_pattern = "{ProjectName}_v{Version}.zip".to_string();
        let dev2 = resolve_output_layout_with_now(&cfg, &dev_ctx, fixed_now());
        let ship2 = resolve_output_layout_with_now(&cfg, &ship_ctx, fixed_now());
        assert_eq!(
            dev2.zip_path,
            Path::new("C:\\Builds\\07-12-2026-PC-v1.0.11-dev\\MyGame_v1.0.11_Development.zip")
        );
        assert_eq!(
            ship2.zip_path,
            Path::new("C:\\Builds\\07-12-2026-PC-v1.0.11-dev\\MyGame_v1.0.11_Shipping.zip")
        );
    }

    #[test]
    fn scoped_retention_preserves_sibling_configuration_artifacts() {
        let root = std::env::temp_dir().join(format!("ubs_multi_ret_{}", Uuid::new_v4()));
        let dev_zip = root.join("MyGame_Development.zip");
        let ship_old_zip = root.join("MyGame_Shipping_old.zip");
        let ship_cur = root.join("MyGame_Shipping_cur");
        fs::create_dir_all(&ship_cur).unwrap();
        fs::write(&dev_zip, b"devzip").unwrap();
        fs::write(&ship_old_zip, b"oldship").unwrap();

        let mut cfg = sample_output_config(&root);
        cfg.retention_policy = OutputRetentionPolicy::ReplacePrevious;

        let make_entry = |id: &str, config: &str, out: &Path, zip: &Path| BuildHistoryEntry {
            id: id.to_string(),
            profile_id: "p1".to_string(),
            profile_name: "Egg Smash".to_string(),
            project_name: "MyGame".to_string(),
            started_at: "2026-12-18T10:00:00Z".to_string(),
            finished_at: "2026-12-18T10:05:00Z".to_string(),
            duration_secs: 60.0,
            author: "Dev".to_string(),
            git_branch: "main".to_string(),
            git_commit: "abc".to_string(),
            git_commit_subject: String::new(),
            version: "1.0.0".to_string(),
            build_number: 1,
            engine_version: "5.9".to_string(),
            platform: "Win64".to_string(),
            configuration: config.to_string(),
            output_path: out.to_string_lossy().to_string(),
            zip_path: Some(zip.to_string_lossy().to_string()),
            output_size_bytes: 10,
            steam_uploaded: false,
            steam_app_id: None,
            steam_build_id: None,
            steam_branch: None,
            steam_preview: false,
            stages_executed: Vec::new(),
            status: BuildStatus::Success,
            error_message: None,
            log_file_path: String::new(),
            pinned: false,
            maps_used: Vec::new(),
            trigger: BuildTrigger::default(),
            config_variant: None,
            copies: Vec::new(),
            cloud_uploads: Vec::new(),
            batch: None,
            steam_target_branch: None,
            steam_live: None,
            source_entry_id: None,
            request: None,
        };

        let picked_dir = root.join("Picked by hand");
        fs::create_dir_all(&picked_dir).unwrap();
        let mut sent_folder = make_entry("h-sent", "Shipping", &picked_dir, &root.join("none.zip"));
        let mut request = EnqueueBuildRequest::new(
            "p1",
            PipelineActionMode::SteamOnly,
            ScheduleBuildOverrides::default(),
        );
        request.source = Some(BuildSource::Path { path: picked_dir.to_string_lossy().to_string() });
        sent_folder.request = Some(request);

        let history = vec![
            sent_folder,
            make_entry("h-dev", "Development", &root.join("MyGame_Development"), &dev_zip),
            make_entry("h-ship", "Shipping", &root.join("MyGame_Shipping_old"), &ship_old_zip),
        ];

        let scope = RetentionScope {
            profile_id: "p1",
            configuration: "Shipping",
            platform: "Win64",
        };
        enforce_retention_policy(&cfg, &ship_cur, scope, &history, |_, _| {});

        assert!(dev_zip.is_file(), "Sibling Development zip must stay untouched");
        assert!(!ship_old_zip.exists(), "Older Shipping zip should be replaced");
        assert!(picked_dir.is_dir(), "A folder that was only sent to Steam is not a build to replace");
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn platforms_never_share_folders_or_archives() {
        let root = std::env::temp_dir();
        let names = |cfg: &OutputConfig| {
            let mut separated = cfg.clone();
            add_platform_to_names(&mut separated);
            (separated.folder_name_pattern, separated.zip_name_pattern)
        };

        let mut cfg = sample_output_config(&root);
        cfg.folder_name_pattern = "{ProjectName}_{Config}".to_string();
        assert_eq!(
            names(&cfg),
            ("{ProjectName}_{Config}_{Platform}".to_string(), "{FolderName}.zip".to_string())
        );

        cfg.zip_name_pattern = "{ProjectName}-latest.zip".to_string();
        assert_eq!(names(&cfg).1, "{ProjectName}-latest_{Platform}.zip");

        cfg.organize_builds = true;
        cfg.organization_pattern = "{Date}-{platform}".to_string();
        assert_eq!(names(&cfg), (cfg.folder_name_pattern.clone(), cfg.zip_name_pattern.clone()));

        cfg.zip_output_dir = "D:\\Zips".to_string();
        assert_eq!(names(&cfg).1, "{ProjectName}-latest_{Platform}.zip");
    }
}
