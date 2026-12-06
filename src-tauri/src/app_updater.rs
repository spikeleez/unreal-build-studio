use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::fs;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, Url};
use tauri_plugin_updater::{Update, UpdaterExt};

use crate::changelog::{self, SemVer};
use crate::models::{AppLanguage, ReleaseKind, ReleasePatchNotes, UpdateChannel};
use crate::{storage, AppState};

pub const BUNDLED_CHANGELOG_MD: &str = include_str!("../../CHANGELOG.md");

pub const REPO_URL: &str = "https://github.com/spikeleez/unreal-build-studio";
pub const REPO_API_BASE: &str = "https://api.github.com/repos/spikeleez/unreal-build-studio";
const REOPEN_CHECK_COOLDOWN: Duration = Duration::from_secs(15 * 60);
const PERIODIC_CHECK_INTERVAL: Duration = Duration::from_secs(4 * 60 * 60);

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum AppUpdatePhase {
    Idle,
    Checking,
    Available,
    Downloading,
    Ready,
    Installing,
    UpToDate,
    Unconfigured,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppUpdaterSnapshot {
    pub current_version: String,
    pub updater_configured: bool,
    pub repo_url: String,
    pub channel: UpdateChannel,
    pub phase: AppUpdatePhase,
    pub available_version: Option<String>,
    pub release_notes: Option<String>,
    pub release_date: Option<String>,
    pub progress_percent: u8,
    pub downloaded_bytes: u64,
    pub total_bytes: Option<u64>,
    pub message: Option<String>,
    pub last_checked_at: Option<String>,
    pub is_prerelease: bool,
    pub is_hotfix: bool,
}

struct PendingUpdatePackage {
    update: Update,
    bytes: Vec<u8>,
    version: String,
    channel: UpdateChannel,
}

pub(crate) struct AppUpdaterState {
    snapshot: Mutex<AppUpdaterSnapshot>,
    available: Mutex<Option<(Update, bool)>>,
    pending: Mutex<Option<PendingUpdatePackage>>,
    last_check_at: Mutex<Option<Instant>>,
    op_lock: Arc<tokio::sync::Mutex<()>>,
}

#[derive(Deserialize)]
struct GitHubReleaseAsset {
    name: String,
    browser_download_url: String,
}

#[derive(Deserialize)]
struct GitHubReleaseItem {
    tag_name: String,
    #[serde(default)]
    name: Option<String>,
    body: Option<String>,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    published_at: Option<String>,
    #[serde(default)]
    assets: Vec<GitHubReleaseAsset>,
}

pub fn is_pubkey_configured(app: &AppHandle) -> bool {
    app.config()
        .plugins
        .0
        .get("updater")
        .and_then(|v| v.get("pubkey"))
        .and_then(|v| v.as_str())
        .map(|s| {
            let trimmed = s.trim();
            !trimmed.is_empty() && !trimmed.contains("REPLACE_WITH")
        })
        .unwrap_or(false)
}

fn load_settings_or_default(app: &AppHandle) -> crate::models::GlobalSettings {
    if let Some(st) = app.try_state::<AppState>() {
        if let Ok(cfg) = storage::load_settings(&st.data_dir) {
            return cfg;
        }
    }
    storage::default_global_settings()
}

fn is_pipeline_running_now(app: &AppHandle) -> bool {
    app.try_state::<AppState>()
        .and_then(|st| st.active_run.lock().ok().map(|g| g.is_some()))
        .unwrap_or(false)
}

fn l10n(lang: &AppLanguage, pt: String, en: String) -> String {
    match lang {
        AppLanguage::En => en,
        AppLanguage::PtBr => pt,
    }
}

fn is_hotfix_notes(notes: Option<&str>) -> bool {
    notes
        .map(|md| changelog::classify_release_kind(md) == ReleaseKind::Hotfix)
        .unwrap_or(false)
}

fn format_ver_tag(v: &str) -> String {
    let trimmed = v.trim().trim_start_matches(['v', 'V']);
    format!("v{trimmed}")
}

impl AppUpdaterState {
    pub fn new(app: &AppHandle) -> Self {
        let cfg = load_settings_or_default(app);
        let configured = is_pubkey_configured(app);
        let current_version = app.package_info().version.to_string();
        let snapshot = AppUpdaterSnapshot {
            current_version,
            updater_configured: configured,
            repo_url: REPO_URL.to_string(),
            channel: cfg.update_channel,
            phase: if configured {
                AppUpdatePhase::Idle
            } else {
                AppUpdatePhase::Unconfigured
            },
            available_version: None,
            release_notes: None,
            release_date: None,
            progress_percent: 0,
            downloaded_bytes: 0,
            total_bytes: None,
            message: None,
            last_checked_at: None,
            is_prerelease: false,
            is_hotfix: false,
        };
        Self {
            snapshot: Mutex::new(snapshot),
            available: Mutex::new(None),
            pending: Mutex::new(None),
            last_check_at: Mutex::new(None),
            op_lock: Arc::new(tokio::sync::Mutex::new(())),
        }
    }
}

fn update_snapshot_with<F>(app: &AppHandle, f: F) -> AppUpdaterSnapshot
where
    F: FnOnce(&mut AppUpdaterSnapshot),
{
    let next = if let Some(updater_state) = app.try_state::<AppUpdaterState>() {
        if let Ok(mut guard) = updater_state.snapshot.lock() {
            f(&mut guard);
            guard.clone()
        } else {
            AppUpdaterState::new(app)
                .snapshot
                .into_inner()
                .expect("fresh mutex")
        }
    } else {
        AppUpdaterState::new(app)
            .snapshot
            .into_inner()
            .expect("fresh mutex")
    };
    let _ = app.emit("app-updater-changed", next.clone());
    next
}

pub fn current_snapshot(app: &AppHandle) -> AppUpdaterSnapshot {
    if let Some(updater_state) = app.try_state::<AppUpdaterState>() {
        if let Ok(guard) = updater_state.snapshot.lock() {
            return guard.clone();
        }
    }
    AppUpdaterState::new(app)
        .snapshot
        .into_inner()
        .expect("fresh mutex")
}

pub fn has_pending_update(app: &AppHandle) -> bool {
    app.try_state::<AppUpdaterState>()
        .and_then(|st| st.pending.lock().ok().map(|g| g.is_some()))
        .unwrap_or(false)
}

fn build_github_client() -> Result<reqwest::Client, String> {
    let mut client_builder = reqwest::Client::builder()
        .user_agent("UnrealBuildStudio/1.0")
        .timeout(Duration::from_secs(10));
    if let Ok(cert_path) = std::env::var("SSL_CERT_FILE") {
        if let Ok(bytes) = fs::read(&cert_path) {
            if let Ok(cert) = reqwest::Certificate::from_pem(&bytes) {
                client_builder = client_builder.add_root_certificate(cert);
            }
        }
    }
    client_builder
        .build()
        .map_err(|e| format!("Erro criando cliente HTTP: {e}"))
}

async fn fetch_github_releases(channel: &UpdateChannel) -> Result<Vec<GitHubReleaseItem>, String> {
    let client = build_github_client()?;
    let url = match channel {
        UpdateChannel::Beta => format!("{REPO_API_BASE}/releases?per_page=10"),
        UpdateChannel::Stable => format!("{REPO_API_BASE}/releases/latest"),
    };
    let res = client
        .get(&url)
        .header("Accept", "application/vnd.github+json")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("GitHub HTTP {}", res.status()));
    }
    match channel {
        UpdateChannel::Beta => res
            .json::<Vec<GitHubReleaseItem>>()
            .await
            .map_err(|e| e.to_string()),
        UpdateChannel::Stable => {
            let item = res
                .json::<GitHubReleaseItem>()
                .await
                .map_err(|e| e.to_string())?;
            Ok(vec![item])
        }
    }
}

fn pick_beta_manifest_from_releases(releases: Vec<GitHubReleaseItem>) -> Option<(Url, bool)> {
    for rel in releases {
        if rel.draft {
            continue;
        }
        if let Some(asset) = rel
            .assets
            .into_iter()
            .find(|a| a.name.eq_ignore_ascii_case("latest.json"))
        {
            if let Ok(parsed) = Url::parse(&asset.browser_download_url) {
                return Some((parsed, rel.prerelease));
            }
        }
    }
    None
}

async fn resolve_beta_manifest_endpoint() -> Option<(Url, bool)> {
    let releases = fetch_github_releases(&UpdateChannel::Beta).await.ok()?;
    pick_beta_manifest_from_releases(releases)
}

async fn check_unconfigured_github(
    app: &AppHandle,
    channel: UpdateChannel,
    lang: &AppLanguage,
    manual: bool,
) -> AppUpdaterSnapshot {
    let now_iso = Utc::now().to_rfc3339();
    match fetch_github_releases(&channel).await {
        Ok(items) => {
            let newest = items.into_iter().find(|r| !r.draft);
            if let Some(rel) = newest {
                let tag_disp = format_ver_tag(&rel.tag_name);
                let msg = l10n(
                    lang,
                    format!(
                        "Última release publicada no GitHub: {tag_disp}. Configure TAURI_SIGNING_PRIVATE_KEY e pubkey no tauri.conf.json para habilitar atualização automática assinada."
                    ),
                    format!(
                        "Latest release published on GitHub: {tag_disp}. Configure TAURI_SIGNING_PRIVATE_KEY and pubkey in tauri.conf.json to enable signed auto-updates."
                    ),
                );
                update_snapshot_with(app, |snap| {
                    snap.updater_configured = false;
                    snap.channel = channel;
                    snap.phase = AppUpdatePhase::Unconfigured;
                    snap.available_version = Some(tag_disp);
                    snap.is_hotfix = is_hotfix_notes(rel.body.as_deref());
                    snap.release_notes = rel.body;
                    snap.release_date = rel.published_at;
                    snap.is_prerelease = rel.prerelease;
                    snap.last_checked_at = Some(now_iso);
                    snap.message = Some(msg);
                })
            } else {
                let msg = l10n(
                    lang,
                    "Conectado ao repositório de releases. Nenhuma release assinada encontrada ainda.".to_string(),
                    "Connected to releases repository. No signed release found yet.".to_string(),
                );
                update_snapshot_with(app, |snap| {
                    snap.updater_configured = false;
                    snap.channel = channel;
                    snap.phase = AppUpdatePhase::Unconfigured;
                    snap.available_version = None;
                    snap.last_checked_at = Some(now_iso);
                    snap.message = if manual { Some(msg) } else { None };
                })
            }
        }
        Err(err) => {
            let msg = if manual {
                Some(l10n(
                    lang,
                    format!("Não foi possível consultar o GitHub agora: {err}"),
                    format!("Could not reach GitHub right now: {err}"),
                ))
            } else {
                None
            };
            update_snapshot_with(app, |snap| {
                snap.updater_configured = false;
                snap.channel = channel;
                snap.phase = AppUpdatePhase::Unconfigured;
                snap.message = msg;
            })
        }
    }
}

fn hide_all_windows_for_exit(app: &AppHandle) {
    for label in ["main", "tray", "notify", "prompt"] {
        if let Some(win) = app.get_webview_window(label) {
            let _ = win.hide();
        }
    }
}

fn install_pending_internal(app: &AppHandle, restart_after_install: bool) -> Result<bool, String> {
    let lang = load_settings_or_default(app).language;
    if is_pipeline_running_now(app) {
        return Err(l10n(
            &lang,
            "Há uma build ou envio em andamento. Aguarde concluir antes de aplicar a atualização."
                .to_string(),
            "A build or upload is currently running. Wait for it to finish before updating."
                .to_string(),
        ));
    }

    let Some(updater_state) = app.try_state::<AppUpdaterState>() else {
        return Ok(false);
    };
    let pkg_opt = updater_state
        .pending
        .lock()
        .ok()
        .and_then(|mut g| g.take());
    let Some(pkg) = pkg_opt else {
        return Ok(false);
    };

    if let Some(app_state) = app.try_state::<AppState>() {
        app_state.allow_exit.store(true, Ordering::SeqCst);
        app_state.release_single_instance();
    }

    let ver_tag = format_ver_tag(&pkg.version);
    update_snapshot_with(app, |snap| {
        snap.phase = AppUpdatePhase::Installing;
        snap.progress_percent = 100;
        snap.message = Some(if restart_after_install {
            l10n(
                &lang,
                format!("Instalando {ver_tag} e reiniciando…"),
                format!("Installing {ver_tag} and restarting…"),
            )
        } else {
            l10n(
                &lang,
                format!("Aplicando atualização {ver_tag} ao encerrar…"),
                format!("Applying {ver_tag} update on exit…"),
            )
        });
    });

    if !restart_after_install {
        hide_all_windows_for_exit(app);
        let _ = app.remove_tray_by_id(crate::tray_manager::MAIN_TRAY_ID);
    }

    let install_res = pkg
        .update
        .clone()
        .restart_after_install(restart_after_install)
        .install(&pkg.bytes);

    match install_res {
        Ok(()) => Ok(true),
        Err(err) => {
            if let Some(app_state) = app.try_state::<AppState>() {
                if restart_after_install {
                    app_state.allow_exit.store(false, Ordering::SeqCst);
                    app_state.reacquire_single_instance(app);
                }
            }
            if let Ok(mut guard) = updater_state.pending.lock() {
                *guard = Some(pkg);
            }
            let err_msg = l10n(
                &lang,
                format!("Erro aplicando atualização {ver_tag}: {err}"),
                format!("Failed installing update {ver_tag}: {err}"),
            );
            update_snapshot_with(app, |snap| {
                snap.phase = AppUpdatePhase::Ready;
                snap.message = Some(err_msg.clone());
            });
            Err(err_msg)
        }
    }
}

async fn download_update_to_pending(
    app: &AppHandle,
    update: Update,
    is_prerelease: bool,
    channel: UpdateChannel,
    lang: &AppLanguage,
) -> Result<String, String> {
    let ver_str = update.version.clone();
    let ver_tag = format_ver_tag(&ver_str);
    let release_notes = update.body.clone();
    let release_date = update.date.map(|d| d.to_string());

    update_snapshot_with(app, |snap| {
        snap.phase = AppUpdatePhase::Downloading;
        snap.available_version = Some(ver_tag.clone());
        snap.is_hotfix = is_hotfix_notes(release_notes.as_deref());
        snap.release_notes = release_notes.clone();
        snap.release_date = release_date.clone();
        snap.is_prerelease = is_prerelease;
        snap.progress_percent = 0;
        snap.downloaded_bytes = 0;
        snap.total_bytes = None;
        snap.message = Some(l10n(
            lang,
            format!("Baixando atualização {ver_tag}…"),
            format!("Downloading update {ver_tag}…"),
        ));
    });

    let total_bytes = Arc::new(Mutex::new(None::<u64>));
    let downloaded_bytes = Arc::new(Mutex::new(0u64));
    let last_emit = Arc::new(Mutex::new((0u8, Instant::now())));

    let app_for_chunk = app.clone();
    let total_for_chunk = Arc::clone(&total_bytes);
    let dl_for_chunk = Arc::clone(&downloaded_bytes);
    let emit_for_chunk = Arc::clone(&last_emit);
    let ver_for_chunk = ver_tag.clone();
    let lang_for_chunk = lang.clone();

    let app_for_done = app.clone();
    let ver_for_done = ver_tag.clone();
    let lang_for_done = lang.clone();

    let bytes = update
        .download(
            move |chunk_len, content_len| {
                if let Some(len) = content_len {
                    if let Ok(mut t) = total_for_chunk.lock() {
                        *t = Some(len);
                    }
                }
                let dl_now = if let Ok(mut d) = dl_for_chunk.lock() {
                    *d = d.saturating_add(chunk_len as u64);
                    *d
                } else {
                    0
                };
                let tot_now = total_for_chunk.lock().ok().and_then(|g| *g);
                let pct = match tot_now {
                    Some(t) if t > 0 => ((dl_now.saturating_mul(100)) / t).min(99) as u8,
                    _ => 50,
                };
                let should_emit = if let Ok(mut guard) = emit_for_chunk.lock() {
                    let (prev_pct, prev_at) = *guard;
                    if pct >= prev_pct.saturating_add(2)
                        || prev_at.elapsed() >= Duration::from_millis(160)
                    {
                        *guard = (pct, Instant::now());
                        true
                    } else {
                        false
                    }
                } else {
                    false
                };
                if should_emit {
                    update_snapshot_with(&app_for_chunk, |snap| {
                        snap.phase = AppUpdatePhase::Downloading;
                        snap.progress_percent = pct;
                        snap.downloaded_bytes = dl_now;
                        snap.total_bytes = tot_now;
                        snap.message = Some(l10n(
                            &lang_for_chunk,
                            format!("Baixando atualização {ver_for_chunk} ({pct}%)…"),
                            format!("Downloading update {ver_for_chunk} ({pct}%)…"),
                        ));
                    });
                }
            },
            move || {
                update_snapshot_with(&app_for_done, |snap| {
                    snap.progress_percent = 100;
                    snap.message = Some(l10n(
                        &lang_for_done,
                        format!("Download de {ver_for_done} concluído. Assinatura verificada ✓"),
                        format!("Download of {ver_for_done} complete. Signature verified ✓"),
                    ));
                });
            },
        )
        .await
        .map_err(|e| {
            let err_msg = l10n(
                lang,
                format!("Erro baixando atualização {ver_tag}: {e}"),
                format!("Error downloading update {ver_tag}: {e}"),
            );
            update_snapshot_with(app, |snap| {
                snap.phase = AppUpdatePhase::Error;
                snap.message = Some(err_msg.clone());
            });
            err_msg
        })?;

    let final_len = bytes.len() as u64;
    if let Some(updater_state) = app.try_state::<AppUpdaterState>() {
        if let Ok(mut avail) = updater_state.available.lock() {
            *avail = None;
        }
        if let Ok(mut pend) = updater_state.pending.lock() {
            *pend = Some(PendingUpdatePackage {
                update,
                bytes,
                version: ver_str.clone(),
                channel,
            });
        }
    }

    let ready_msg = l10n(
        lang,
        format!(
            "Atualização {ver_tag} baixada e verificada ✓. Será instalada automaticamente ao fechar o app, ou reinicie agora."
        ),
        format!(
            "Update {ver_tag} downloaded and verified ✓. It will install automatically when closing the app, or restart now."
        ),
    );
    update_snapshot_with(app, |snap| {
        snap.phase = AppUpdatePhase::Ready;
        snap.available_version = Some(ver_tag);
        snap.progress_percent = 100;
        snap.downloaded_bytes = final_len;
        snap.total_bytes = Some(final_len);
        snap.message = Some(ready_msg);
    });

    Ok(ver_str)
}

pub async fn check_and_maybe_download(
    app: &AppHandle,
    manual: bool,
    auto_download: bool,
    install_if_ready: bool,
) -> Result<AppUpdaterSnapshot, String> {
    let Some(updater_state) = app.try_state::<AppUpdaterState>() else {
        return Ok(current_snapshot(app));
    };
    let lock = Arc::clone(&updater_state.op_lock);
    let _guard = lock.lock().await;

    let settings = load_settings_or_default(app);
    let lang = settings.language.clone();
    let channel = settings.update_channel.clone();

    if let Ok(mut last) = updater_state.last_check_at.lock() {
        *last = Some(Instant::now());
    }

    // If a verified package is already downloaded for this channel, handle immediately
    let pending_matches_channel = updater_state
        .pending
        .lock()
        .ok()
        .and_then(|g| g.as_ref().map(|p| p.channel == channel))
        .unwrap_or(false);

    if pending_matches_channel {
        if install_if_ready && !is_pipeline_running_now(app) {
            let app_clone = app.clone();
            let _ = tauri::async_runtime::spawn_blocking(move || {
                install_pending_internal(&app_clone, true)
            })
            .await
            .map_err(|e| format!("Erro interno: {e}"))??;
        }
        return Ok(current_snapshot(app));
    }

    if !is_pubkey_configured(app) {
        if manual {
            update_snapshot_with(app, |snap| {
                snap.phase = AppUpdatePhase::Checking;
                snap.channel = channel.clone();
                snap.message = Some(l10n(
                    &lang,
                    "Verificando releases no GitHub…".to_string(),
                    "Checking GitHub releases…".to_string(),
                ));
            });
        }
        let snap = check_unconfigured_github(app, channel, &lang, manual).await;
        return Ok(snap);
    }

    update_snapshot_with(app, |snap| {
        snap.updater_configured = true;
        snap.channel = channel.clone();
        snap.phase = AppUpdatePhase::Checking;
        snap.progress_percent = 0;
        if manual {
            snap.message = Some(l10n(
                &lang,
                "Verificando atualizações no GitHub…".to_string(),
                "Checking GitHub for updates…".to_string(),
            ));
        }
    });

    let mut builder = app.updater_builder().timeout(Duration::from_secs(15));
    let mut is_prerelease = false;
    if channel == UpdateChannel::Beta {
        if let Some((beta_url, pre)) = resolve_beta_manifest_endpoint().await {
            is_prerelease = pre;
            if let Ok(b) = builder.endpoints(vec![beta_url]) {
                builder = b;
            } else {
                builder = app.updater_builder().timeout(Duration::from_secs(15));
            }
        }
    }

    let updater = builder.build().map_err(|e| {
        let msg = l10n(
            &lang,
            format!("Erro inicializando verificador de atualizações: {e}"),
            format!("Failed initializing updater: {e}"),
        );
        update_snapshot_with(app, |snap| {
            snap.phase = AppUpdatePhase::Error;
            snap.message = Some(msg.clone());
        });
        msg
    })?;

    let check_res = updater.check().await;
    let now_iso = Utc::now().to_rfc3339();

    match check_res {
        Ok(None) => {
            if let Ok(mut avail) = updater_state.available.lock() {
                *avail = None;
            }
            if let Ok(mut pend) = updater_state.pending.lock() {
                *pend = None;
            }
            let current_ver = format_ver_tag(&app.package_info().version.to_string());
            let msg = if manual {
                Some(l10n(
                    &lang,
                    format!("Você já está na versão mais recente ({current_ver})."),
                    format!("You are already on the latest version ({current_ver})."),
                ))
            } else {
                None
            };
            let snap = update_snapshot_with(app, |snap| {
                snap.phase = AppUpdatePhase::UpToDate;
                snap.available_version = None;
                snap.release_notes = None;
                snap.release_date = None;
                snap.is_prerelease = false;
                snap.is_hotfix = false;
                snap.progress_percent = 0;
                snap.downloaded_bytes = 0;
                snap.total_bytes = None;
                snap.last_checked_at = Some(now_iso);
                snap.message = msg;
            });
            Ok(snap)
        }
        Ok(Some(update)) => {
            let ver_tag = format_ver_tag(&update.version);
            let release_notes = update.body.clone();
            let release_date = update.date.map(|d| d.to_string());

            if let Ok(mut avail) = updater_state.available.lock() {
                *avail = Some((update.clone(), is_prerelease));
            }

            let snap = update_snapshot_with(app, |snap| {
                snap.phase = AppUpdatePhase::Available;
                snap.available_version = Some(ver_tag.clone());
                snap.is_hotfix = is_hotfix_notes(release_notes.as_deref());
                snap.release_notes = release_notes;
                snap.release_date = release_date;
                snap.is_prerelease = is_prerelease;
                snap.last_checked_at = Some(now_iso);
                snap.message = Some(l10n(
                    &lang,
                    format!("Nova versão {ver_tag} disponível!"),
                    format!("New version {ver_tag} available!"),
                ));
            });

            let should_download = manual || (auto_download && !is_pipeline_running_now(app));
            if should_download {
                download_update_to_pending(app, update, is_prerelease, channel, &lang).await?;
                if install_if_ready && !is_pipeline_running_now(app) {
                    let app_clone = app.clone();
                    let _ = tauri::async_runtime::spawn_blocking(move || {
                        install_pending_internal(&app_clone, true)
                    })
                    .await
                    .map_err(|e| format!("Erro interno: {e}"))??;
                }
                Ok(current_snapshot(app))
            } else {
                Ok(snap)
            }
        }
        Err(err) => {
            let err_msg = if manual {
                Some(l10n(
                    &lang,
                    format!("Erro verificando atualizações: {err}"),
                    format!("Error checking for updates: {err}"),
                ))
            } else {
                None
            };
            let snap = update_snapshot_with(app, |snap| {
                snap.phase = if manual {
                    AppUpdatePhase::Error
                } else {
                    AppUpdatePhase::Idle
                };
                snap.last_checked_at = Some(now_iso);
                snap.message = err_msg.clone();
            });
            if manual {
                Err(err_msg.unwrap_or_else(|| err.to_string()))
            } else {
                Ok(snap)
            }
        }
    }
}

pub fn on_settings_saved(app: &AppHandle, settings: &crate::models::GlobalSettings) {
    let Some(updater_state) = app.try_state::<AppUpdaterState>() else {
        return;
    };
    let (prev_channel, prev_phase) = updater_state
        .snapshot
        .lock()
        .ok()
        .map(|s| (s.channel.clone(), s.phase.clone()))
        .unwrap_or((UpdateChannel::Stable, AppUpdatePhase::Idle));

    let channel_changed = prev_channel != settings.update_channel;
    if channel_changed {
        if let Ok(mut avail) = updater_state.available.lock() {
            *avail = None;
        }
        if let Ok(mut pend) = updater_state.pending.lock() {
            *pend = None;
        }
        if let Ok(mut last) = updater_state.last_check_at.lock() {
            *last = None;
        }
        let configured = is_pubkey_configured(app);
        update_snapshot_with(app, |snap| {
            snap.channel = settings.update_channel.clone();
            snap.phase = if configured {
                AppUpdatePhase::Idle
            } else {
                AppUpdatePhase::Unconfigured
            };
            snap.available_version = None;
            snap.release_notes = None;
            snap.release_date = None;
            snap.is_hotfix = false;
            snap.progress_percent = 0;
            snap.downloaded_bytes = 0;
            snap.total_bytes = None;
            snap.message = None;
        });

        if settings.auto_check_updates {
            let app_clone = app.clone();
            let auto_dl = settings.auto_download_updates;
            tauri::async_runtime::spawn(async move {
                let _ = check_and_maybe_download(&app_clone, false, auto_dl, false).await;
            });
            return;
        }
    }

    if settings.auto_download_updates
        && prev_phase == AppUpdatePhase::Available
        && !has_pending_update(app)
        && !is_pipeline_running_now(app)
    {
        let app_clone = app.clone();
        tauri::async_runtime::spawn(async move {
            let _ = download_app_update_inner(&app_clone).await;
        });
    }
}

pub fn schedule_startup_and_periodic_checks(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(3)).await;
        let cfg = load_settings_or_default(&app);
        if cfg.auto_check_updates {
            let _ = check_and_maybe_download(&app, false, cfg.auto_download_updates, false).await;
        }

        loop {
            tokio::time::sleep(PERIODIC_CHECK_INTERVAL).await;
            let cfg = load_settings_or_default(&app);
            if cfg.auto_check_updates && !has_pending_update(&app) && !is_pipeline_running_now(&app)
            {
                let _ =
                    check_and_maybe_download(&app, false, cfg.auto_download_updates, false).await;
            }
        }
    });
}

pub fn trigger_reopen_check_if_stale(app: AppHandle) {
    let cfg = load_settings_or_default(&app);
    if !cfg.auto_check_updates {
        return;
    }
    let Some(updater_state) = app.try_state::<AppUpdaterState>() else {
        return;
    };
    let should_skip = updater_state
        .snapshot
        .lock()
        .ok()
        .map(|s| {
            matches!(
                s.phase,
                AppUpdatePhase::Checking
                    | AppUpdatePhase::Downloading
                    | AppUpdatePhase::Ready
                    | AppUpdatePhase::Installing
            )
        })
        .unwrap_or(false);
    if should_skip {
        return;
    }
    let recently_checked = updater_state
        .last_check_at
        .lock()
        .ok()
        .and_then(|g| *g)
        .map(|inst| inst.elapsed() < REOPEN_CHECK_COOLDOWN)
        .unwrap_or(false);
    if recently_checked {
        return;
    }

    tauri::async_runtime::spawn(async move {
        let _ = check_and_maybe_download(&app, false, cfg.auto_download_updates, false).await;
    });
}

pub fn trigger_post_pipeline_download(app: AppHandle) {
    let cfg = load_settings_or_default(&app);
    if !cfg.auto_download_updates || has_pending_update(&app) {
        return;
    }
    let Some(updater_state) = app.try_state::<AppUpdaterState>() else {
        return;
    };
    let has_avail = updater_state
        .available
        .lock()
        .ok()
        .map(|g| g.is_some())
        .unwrap_or(false);
    if !has_avail {
        return;
    }

    tauri::async_runtime::spawn(async move {
        let _ = download_app_update_inner(&app).await;
    });
}

async fn download_app_update_inner(app: &AppHandle) -> Result<AppUpdaterSnapshot, String> {
    let Some(updater_state) = app.try_state::<AppUpdaterState>() else {
        return Ok(current_snapshot(app));
    };
    let lock = Arc::clone(&updater_state.op_lock);
    let _guard = lock.lock().await;

    if has_pending_update(app) {
        return Ok(current_snapshot(app));
    }
    let avail_opt = updater_state.available.lock().ok().and_then(|g| g.clone());
    let Some((update, is_prerelease)) = avail_opt else {
        return Ok(current_snapshot(app));
    };
    let cfg = load_settings_or_default(app);
    download_update_to_pending(app, update, is_prerelease, cfg.update_channel, &cfg.language)
        .await?;
    Ok(current_snapshot(app))
}

pub fn try_install_pending_on_exit(app: &AppHandle) -> bool {
    let cfg = load_settings_or_default(app);
    if !cfg.auto_install_on_exit || is_pipeline_running_now(app) || !has_pending_update(app) {
        return false;
    }
    match install_pending_internal(app, false) {
        Ok(installed) => installed,
        Err(_) => false,
    }
}

#[tauri::command]
pub fn get_app_updater_snapshot(app: AppHandle) -> AppUpdaterSnapshot {
    current_snapshot(&app)
}

#[tauri::command]
pub async fn check_app_updates(
    app: AppHandle,
    manual: bool,
    install_if_ready: bool,
) -> Result<AppUpdaterSnapshot, String> {
    let cfg = load_settings_or_default(&app);
    let auto_dl = manual || cfg.auto_download_updates;
    check_and_maybe_download(&app, manual, auto_dl, install_if_ready).await
}

#[tauri::command]
pub async fn download_app_update(app: AppHandle) -> Result<AppUpdaterSnapshot, String> {
    if !is_pubkey_configured(&app) {
        return Ok(current_snapshot(&app));
    }
    let snap = download_app_update_inner(&app).await?;
    if !has_pending_update(&app) {
        return check_and_maybe_download(&app, true, true, false).await;
    }
    Ok(snap)
}

#[tauri::command]
pub async fn install_pending_update(
    app: AppHandle,
    restart_after_install: Option<bool>,
) -> Result<bool, String> {
    let restart = restart_after_install.unwrap_or(true);
    let app_clone = app.clone();
    tauri::async_runtime::spawn_blocking(move || install_pending_internal(&app_clone, restart))
        .await
        .map_err(|e| format!("Erro interno: {e}"))?
}

pub fn extract_bundled_changelog_section(target_version: &str) -> Option<(String, String)> {
    let sections = changelog::parse_sections(BUNDLED_CHANGELOG_MD);
    let found = SemVer::parse(target_version)
        .and_then(|version| changelog::find_section(&sections, &version))
        .or_else(|| sections.first())?;
    Some((found.title.clone(), found.markdown.clone()))
}

fn release_title_kind(title: &str, markdown: &str) -> ReleaseKind {
    if changelog::classify_release_kind(title) == ReleaseKind::Hotfix {
        ReleaseKind::Hotfix
    } else {
        changelog::classify_release_kind(markdown)
    }
}

#[tauri::command]
pub fn list_hotfix_patch_notes(app: AppHandle, version: Option<String>) -> Vec<ReleasePatchNotes> {
    let target = version
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| app.package_info().version.to_string());
    let Some(current) = SemVer::parse(&target) else {
        return Vec::new();
    };
    let sections = changelog::parse_sections(BUNDLED_CHANGELOG_MD);
    changelog::hotfixes_for_line(&sections, &current)
        .into_iter()
        .map(|section| ReleasePatchNotes {
            version: section
                .version
                .map(|v| format_ver_tag(&v.to_string()))
                .unwrap_or_default(),
            title: section.title.clone(),
            published_at: None,
            markdown: section.markdown.clone(),
            source: "bundled".to_string(),
            kind: ReleaseKind::Hotfix,
        })
        .collect()
}

#[tauri::command]
pub async fn get_release_patch_notes(
    app: AppHandle,
    version: Option<String>,
) -> Result<ReleasePatchNotes, String> {
    let target_ver = version
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| app.package_info().version.to_string());
    let tag = format_ver_tag(&target_ver);

    if let Ok(client) = reqwest::Client::builder()
        .user_agent("UnrealBuildStudio/1.1")
        .timeout(Duration::from_secs(4))
        .build()
    {
        let tag_url = format!("{REPO_API_BASE}/releases/tags/{tag}");
        if let Ok(res) = client
            .get(&tag_url)
            .header("Accept", "application/vnd.github+json")
            .send()
            .await
        {
            if res.status().is_success() {
                if let Ok(rel) = res.json::<GitHubReleaseItem>().await {
                    // Prefer dedicated PATCH_NOTES.md / .md asset if attached to release
                    if let Some(md_asset) = rel.assets.iter().find(|a| {
                        let low = a.name.to_ascii_lowercase();
                        low == "patch_notes.md" || low == "changelog.md" || low.ends_with(".md")
                    }) {
                        if let Ok(asset_res) =
                            client.get(&md_asset.browser_download_url).send().await
                        {
                            if asset_res.status().is_success() {
                                if let Ok(md_text) = asset_res.text().await {
                                    if !md_text.trim().is_empty() {
                                        let title = rel.name.unwrap_or_else(|| {
                                            format!("Unreal Build Studio {tag}")
                                        });
                                        let kind = release_title_kind(&title, &md_text);
                                        return Ok(ReleasePatchNotes {
                                            version: tag.clone(),
                                            title,
                                            published_at: rel.published_at,
                                            markdown: md_text,
                                            source: "github".to_string(),
                                            kind,
                                        });
                                    }
                                }
                            }
                        }
                    }

                    if let Some(body) = rel.body {
                        let trimmed = body.trim();
                        let is_generic_stub =
                            trimmed.starts_with("Instalador Windows NSIS") && trimmed.len() < 140;
                        if !trimmed.is_empty() && !is_generic_stub {
                            let title = rel
                                .name
                                .unwrap_or_else(|| format!("Unreal Build Studio {tag}"));
                            let kind = release_title_kind(&title, trimmed);
                            return Ok(ReleasePatchNotes {
                                version: tag.clone(),
                                title,
                                published_at: rel.published_at,
                                markdown: trimmed.to_string(),
                                source: "github".to_string(),
                                kind,
                            });
                        }
                    }
                }
            }
        }
    }

    if let Some((sec_title, md)) = extract_bundled_changelog_section(&target_ver) {
        let kind = changelog::classify_release_kind(&md);
        return Ok(ReleasePatchNotes {
            version: tag.clone(),
            title: sec_title,
            published_at: None,
            markdown: md,
            source: "bundled".to_string(),
            kind,
        });
    }

    Ok(ReleasePatchNotes {
        version: tag.clone(),
        title: format!("Unreal Build Studio {tag}"),
        published_at: None,
        markdown: BUNDLED_CHANGELOG_MD.to_string(),
        source: "bundled".to_string(),
        kind: ReleaseKind::Release,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::GlobalSettings;

    #[test]
    fn legacy_settings_json_defaults_auto_updater_flags_to_true() {
        let raw = r#"{
            "defaultSteamSdkPath": "",
            "customEngines": [],
            "customIdes": [],
            "defaultBuildsRoot": "C:\\Builds",
            "defaultWorktreeRoot": "C:\\Worktrees",
            "activeProfileId": null,
            "authorDisplayName": "Dev",
            "compactLogs": false,
            "autoScrollLogs": true,
            "maxHistoryEntries": 200
        }"#;
        let parsed: GlobalSettings = serde_json::from_str(raw).expect("parse legacy settings");
        assert!(parsed.auto_check_updates);
        assert!(parsed.auto_download_updates);
        assert!(parsed.auto_install_on_exit);
    }

    #[test]
    fn beta_manifest_selection_skips_drafts_and_picks_newest_with_latest_json() {
        let raw = r#"[
            {
                "tag_name": "v1.0.3-draft",
                "draft": true,
                "prerelease": true,
                "assets": [{ "name": "latest.json", "browser_download_url": "https://example.com/draft/latest.json" }]
            },
            {
                "tag_name": "v1.0.2-beta.1",
                "draft": false,
                "prerelease": true,
                "assets": [{ "name": "latest.json", "browser_download_url": "https://example.com/beta/latest.json" }]
            },
            {
                "tag_name": "v1.0.1",
                "draft": false,
                "prerelease": false,
                "assets": [{ "name": "latest.json", "browser_download_url": "https://example.com/stable/latest.json" }]
            }
        ]"#;
        let releases: Vec<GitHubReleaseItem> = serde_json::from_str(raw).unwrap();
        let (url, is_pre) = pick_beta_manifest_from_releases(releases).expect("must resolve beta");
        assert_eq!(url.as_str(), "https://example.com/beta/latest.json");
        assert!(is_pre);
    }

    #[test]
    fn legacy_settings_json_defaults_new_ui_fields() {
        let raw = r#"{
            "defaultSteamSdkPath": "",
            "customEngines": [],
            "customIdes": [],
            "defaultBuildsRoot": "C:\\Builds",
            "defaultWorktreeRoot": "C:\\Worktrees",
            "activeProfileId": null,
            "authorDisplayName": "Dev",
            "compactLogs": false,
            "autoScrollLogs": true,
            "maxHistoryEntries": 200
        }"#;
        let parsed: GlobalSettings = serde_json::from_str(raw).expect("parse legacy settings");
        // Upgrade must force the one-time welcome screen
        assert!(!parsed.has_completed_welcome);
        assert!(parsed.last_seen_app_version.is_empty());
    }

    #[test]
    fn bundled_changelog_section_extracts_current_version() {
        let (title, md) = extract_bundled_changelog_section("1.1.0").expect("1.1.0 section");
        assert!(title.contains("1.1.0"));
        assert!(md.starts_with("## "));
        assert!(
            !md.contains("1.0.5"),
            "must not leak the previous version section"
        );
        assert!(extract_bundled_changelog_section("v1.1.0").is_some());
        // Unknown versions fall back to the newest section instead of failing
        let (fallback_title, _) =
            extract_bundled_changelog_section("99.99.99").expect("fallback to newest section");
        let newest = changelog::parse_sections(BUNDLED_CHANGELOG_MD)
            .into_iter()
            .next()
            .expect("changelog has sections");
        assert_eq!(fallback_title, newest.title);
    }

    #[test]
    fn format_ver_tag_normalizes_leading_v() {
        assert_eq!(format_ver_tag("1.0.2"), "v1.0.2");
        assert_eq!(format_ver_tag("v1.0.2"), "v1.0.2");
        assert_eq!(format_ver_tag("V2.1.0-beta.1"), "v2.1.0-beta.1");
    }
}
