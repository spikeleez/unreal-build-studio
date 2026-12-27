use crate::models::{
    AppLanguage, BuildHistoryEntry, BuildProfile, BuildStatus, BuildTrigger, BuildTriggerKind,
    CloudLinkInfo, SteamLiveStatus,
};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum BuildNotificationEvent {
    Started,
    Succeeded,
    Failed,
    Cancelled,
    Test,
}

impl BuildNotificationEvent {
    pub fn from_preview_key(raw: &str) -> Self {
        match raw.trim().to_ascii_lowercase().as_str() {
            "started" | "build.started" => Self::Started,
            "failed" | "build.failed" => Self::Failed,
            "cancelled" | "canceled" | "build.cancelled" => Self::Cancelled,
            "test" | "build.test" => Self::Test,
            _ => Self::Succeeded,
        }
    }

    pub fn event_key(&self) -> &'static str {
        match self {
            BuildNotificationEvent::Started => "build.started",
            BuildNotificationEvent::Succeeded => "build.succeeded",
            BuildNotificationEvent::Failed => "build.failed",
            BuildNotificationEvent::Cancelled => "build.cancelled",
            BuildNotificationEvent::Test => "build.test",
        }
    }

    pub fn from_status(status: &BuildStatus) -> Self {
        match status {
            BuildStatus::Success => BuildNotificationEvent::Succeeded,
            BuildStatus::Failed => BuildNotificationEvent::Failed,
            BuildStatus::Cancelled => BuildNotificationEvent::Cancelled,
        }
    }

    pub fn accent_rgb(&self) -> u32 {
        match self {
            BuildNotificationEvent::Started => 0x3B82F6,
            BuildNotificationEvent::Succeeded => 0x22C55E,
            BuildNotificationEvent::Failed => 0xEF4444,
            BuildNotificationEvent::Cancelled => 0xF59E0B,
            BuildNotificationEvent::Test => 0x8B5CF6,
        }
    }

    pub fn emoji(&self) -> &'static str {
        match self {
            BuildNotificationEvent::Started => "🚀",
            BuildNotificationEvent::Succeeded => "✅",
            BuildNotificationEvent::Failed => "❌",
            BuildNotificationEvent::Cancelled => "⏹️",
            BuildNotificationEvent::Test => "🔔",
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildNotification {
    pub event: BuildNotificationEvent,
    #[serde(skip)]
    pub language: AppLanguage,
    pub run_id: String,
    pub profile_name: String,
    pub project_name: String,
    pub version: String,
    pub build_number: u32,
    pub platform: String,
    pub configuration: String,
    pub git_branch: Option<String>,
    pub git_commit: Option<String>,
    pub author: Option<String>,
    pub duration_secs: Option<f64>,
    pub steam_app_id: Option<String>,
    pub steam_build_id: Option<String>,
    pub steam_branch: Option<String>,
    pub error_message: Option<String>,
    pub trigger: BuildTrigger,
    pub timestamp: String,
    #[serde(default)]
    pub output_folder: Option<String>,
    #[serde(default)]
    pub zip_name: Option<String>,
    #[serde(default)]
    pub output_size_bytes: Option<u64>,
    #[serde(default)]
    pub release_notes: Option<String>,
    #[serde(default)]
    pub cloud_link: Option<CloudLinkInfo>,
}

fn non_empty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn basename_of(path_str: &str) -> Option<String> {
    let trimmed = path_str.trim();
    if trimmed.is_empty() {
        return None;
    }
    Path::new(trimmed)
        .file_name()
        .and_then(|s| s.to_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
}

fn project_name_of(profile: &BuildProfile) -> String {
    Path::new(&profile.uproject_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .map(str::to_string)
        .unwrap_or_else(|| profile.name.clone())
}

/// Steam branch of a finished upload, saying what is missing when the build is not live there yet.
fn steam_branch_of(entry: &BuildHistoryEntry, language: &AppLanguage) -> Option<String> {
    let missing = match entry.steam_live {
        None | Some(SteamLiveStatus::Live) => return entry.steam_branch.as_deref().and_then(non_empty),
        Some(SteamLiveStatus::AwaitingConfirmation) => {
            ("falta confirmar no celular", "waiting for phone confirmation")
        }
        Some(SteamLiveStatus::Manual | SteamLiveStatus::Failed) => {
            ("falta publicar na Steam", "not published on Steam yet")
        }
    };
    let missing = match language {
        AppLanguage::PtBr => missing.0,
        AppLanguage::En => missing.1,
    };
    let branch = entry.steam_target_branch.as_deref().and_then(non_empty)?;
    Some(format!("{branch} ({missing})"))
}

impl BuildNotification {
    pub fn started(
        run_id: &str,
        profile: &BuildProfile,
        version: &str,
        author: &str,
        language: AppLanguage,
    ) -> Self {
        Self {
            event: BuildNotificationEvent::Started,
            language,
            run_id: run_id.to_string(),
            profile_name: profile.name.clone(),
            project_name: project_name_of(profile),
            version: version.to_string(),
            build_number: profile.version_config.build_number,
            platform: profile.unreal_config.platform.clone(),
            configuration: profile.unreal_config.configuration.as_str().to_string(),
            git_branch: profile.git_config.chosen_branch().map(str::to_string),
            git_commit: profile
                .git_config
                .target_commit
                .as_deref()
                .and_then(non_empty),
            author: non_empty(author),
            duration_secs: None,
            steam_app_id: if profile.steam_config.enabled_in_pipeline {
                non_empty(&profile.steam_config.app_id)
            } else {
                None
            },
            steam_build_id: None,
            steam_branch: None,
            error_message: None,
            trigger: BuildTrigger::default(),
            timestamp: chrono::Utc::now().to_rfc3339(),
            output_folder: None,
            zip_name: None,
            output_size_bytes: None,
            release_notes: non_empty(&profile.version_config.release_notes),
            cloud_link: None,
        }
    }

    pub fn finished(entry: &BuildHistoryEntry, language: AppLanguage) -> Self {
        Self {
            event: BuildNotificationEvent::from_status(&entry.status),
            run_id: entry.id.clone(),
            profile_name: entry.profile_name.clone(),
            project_name: entry.project_name.clone(),
            version: entry.version.clone(),
            build_number: entry.build_number,
            platform: entry.platform.clone(),
            configuration: entry.configuration.clone(),
            git_branch: non_empty(&entry.git_branch),
            git_commit: non_empty(&entry.git_commit).map(|c| c.chars().take(10).collect()),
            author: non_empty(&entry.author),
            duration_secs: Some(entry.duration_secs),
            steam_app_id: entry.steam_app_id.as_deref().and_then(non_empty),
            steam_build_id: entry.steam_build_id.as_deref().and_then(non_empty),
            steam_branch: steam_branch_of(entry, &language),
            language,
            error_message: entry.error_message.as_deref().and_then(non_empty),
            trigger: entry.trigger.clone(),
            timestamp: entry.finished_at.clone(),
            output_folder: basename_of(&entry.output_path),
            zip_name: entry.zip_path.as_deref().and_then(basename_of),
            output_size_bytes: if entry.output_size_bytes > 0 {
                Some(entry.output_size_bytes)
            } else {
                None
            },
            release_notes: None,
            cloud_link: None,
        }
    }

    pub fn with_trigger(mut self, trigger: &BuildTrigger) -> Self {
        self.trigger = trigger.clone();
        self
    }

    pub fn with_release_notes(mut self, notes: &str) -> Self {
        self.release_notes = non_empty(notes);
        self
    }

    pub fn with_cloud_link(mut self, cloud_link: Option<CloudLinkInfo>) -> Self {
        self.cloud_link = cloud_link;
        self
    }

    pub fn trigger_label(&self) -> Option<String> {
        let kind = match self.trigger.kind {
            BuildTriggerKind::Manual => return None,
            BuildTriggerKind::Queue => self.tr("Fila", "Queue"),
            BuildTriggerKind::Schedule => self.tr("Agendamento", "Schedule"),
            BuildTriggerKind::GitCommit => self.tr("Novo commit", "New commit"),
            BuildTriggerKind::Mcp => self.tr("MCP", "MCP"),
        };
        match non_empty(&self.trigger.label) {
            Some(label) => Some(format!("{kind} · {label}")),
            None => Some(kind.to_string()),
        }
    }

    pub fn preview_sample(
        profile: &BuildProfile,
        event: BuildNotificationEvent,
        author: &str,
        language: AppLanguage,
        cloud_link: Option<CloudLinkInfo>,
    ) -> Self {
        let version_parts = crate::versioning::VersionParts::from_config(&profile.version_config);
        let version = version_parts.full();
        let project_name = project_name_of(profile);
        let branch_str = profile.git_config.chosen_branch().unwrap_or("main").to_string();
        let commit_str = profile
            .git_config
            .target_commit
            .as_deref()
            .and_then(non_empty)
            .map(|c| c.chars().take(10).collect())
            .unwrap_or_else(|| "51d4536123".to_string());

        let out_ctx = crate::output_mgr::OutputRenderContext::for_profile(
            profile,
            &project_name,
            &version_parts,
            &branch_str,
            &commit_str,
        );
        let layout = crate::output_mgr::resolve_output_layout(&profile.output_config, &out_ctx);
        let output_folder = basename_of(&layout.output_dir.to_string_lossy());
        let zip_name = if profile.output_config.create_zip {
            basename_of(&layout.zip_path.to_string_lossy())
        } else {
            None
        };

        let is_finished = !matches!(event, BuildNotificationEvent::Started);
        let is_success_like = matches!(
            event,
            BuildNotificationEvent::Succeeded | BuildNotificationEvent::Test
        );
        let steam_enabled = profile.steam_config.enabled_in_pipeline;

        Self {
            event,
            language: language.clone(),
            run_id: "preview".to_string(),
            profile_name: profile.name.clone(),
            project_name,
            version,
            build_number: profile.version_config.build_number,
            platform: profile.unreal_config.platform.clone(),
            configuration: profile.unreal_config.configuration.as_str().to_string(),
            git_branch: Some(branch_str),
            git_commit: if is_finished { Some(commit_str) } else { None },
            author: non_empty(author).or_else(|| Some("Dev".to_string())),
            duration_secs: if is_finished { Some(449.0) } else { None },
            steam_app_id: if steam_enabled {
                non_empty(&profile.steam_config.app_id)
            } else {
                None
            },
            steam_build_id: if steam_enabled && is_success_like {
                Some("27421449".to_string())
            } else {
                None
            },
            steam_branch: if steam_enabled && is_success_like {
                profile.steam_config.auto_live_branch().map(str::to_string)
            } else {
                None
            },
            error_message: if matches!(event, BuildNotificationEvent::Failed) {
                Some(match language {
                    AppLanguage::En => {
                        "Unreal BuildCookRun failed with exit code 25 (packaging error).".to_string()
                    }
                    AppLanguage::PtBr => {
                        "Unreal BuildCookRun falhou com código 25 (erro durante o empacotamento)."
                            .to_string()
                    }
                })
            } else {
                None
            },
            trigger: BuildTrigger::default(),
            timestamp: chrono::Utc::now().to_rfc3339(),
            output_folder,
            zip_name,
            output_size_bytes: if is_success_like {
                Some(1_520_000_000)
            } else {
                None
            },
            release_notes: non_empty(&profile.version_config.release_notes),
            cloud_link,
        }
    }

    pub fn tr(&self, pt: &'static str, en: &'static str) -> &'static str {
        match self.language {
            AppLanguage::En => en,
            AppLanguage::PtBr => pt,
        }
    }

    pub fn event_headline(&self) -> &'static str {
        match self.event {
            BuildNotificationEvent::Started => self.tr("Build iniciada", "Build started"),
            BuildNotificationEvent::Succeeded => self.tr("Build concluída", "Build succeeded"),
            BuildNotificationEvent::Failed => self.tr("Build falhou", "Build failed"),
            BuildNotificationEvent::Cancelled => self.tr("Build cancelada", "Build cancelled"),
            BuildNotificationEvent::Test => self.tr("Teste de notificação", "Notification test"),
        }
    }

    pub fn title(&self) -> String {
        format!(
            "{} {} · {} v{} (#{})",
            self.event.emoji(),
            self.event_headline(),
            self.project_name,
            self.version,
            self.build_number
        )
    }

    pub fn error_excerpt(&self, max_chars: usize) -> Option<String> {
        self.error_message.as_ref().map(|err| {
            if err.chars().count() <= max_chars {
                err.clone()
            } else {
                let cut: String = err.chars().take(max_chars.saturating_sub(1)).collect();
                format!("{cut}…")
            }
        })
    }
}

pub fn format_duration(secs: f64) -> String {
    let total = secs.max(0.0).round() as u64;
    let hours = total / 3600;
    let minutes = (total % 3600) / 60;
    let seconds = total % 60;
    if hours > 0 {
        format!("{hours}h {minutes:02}m {seconds:02}s")
    } else if minutes > 0 {
        format!("{minutes}m {seconds:02}s")
    } else {
        format!("{seconds}s")
    }
}
