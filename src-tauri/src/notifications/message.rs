use crate::models::{
    AppLanguage, BuildHistoryEntry, BuildProfile, BuildStatus, BuildTrigger, BuildTriggerKind,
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
}

fn non_empty(value: &str) -> Option<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

fn project_name_of(profile: &BuildProfile) -> String {
    Path::new(&profile.uproject_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .map(str::to_string)
        .unwrap_or_else(|| profile.name.clone())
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
            git_branch: non_empty(&profile.git_config.target_branch),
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
        }
    }

    pub fn finished(entry: &BuildHistoryEntry, language: AppLanguage) -> Self {
        Self {
            event: BuildNotificationEvent::from_status(&entry.status),
            language,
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
            steam_branch: entry.steam_branch.as_deref().and_then(non_empty),
            error_message: entry.error_message.as_deref().and_then(non_empty),
            trigger: entry.trigger.clone(),
            timestamp: entry.finished_at.clone(),
        }
    }

    pub fn with_trigger(mut self, trigger: &BuildTrigger) -> Self {
        self.trigger = trigger.clone();
        self
    }

    fn trigger_label(&self) -> Option<String> {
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

    pub fn test(profile: &BuildProfile, author: &str, language: AppLanguage) -> Self {
        let version = crate::versioning::format_version(&profile.version_config);
        let mut notification = Self::started("test", profile, &version, author, language);
        notification.event = BuildNotificationEvent::Test;
        notification
    }

    pub fn tr(&self, pt: &'static str, en: &'static str) -> &'static str {
        match self.language {
            AppLanguage::En => en,
            AppLanguage::PtBr => pt,
        }
    }

    pub fn title(&self) -> String {
        let headline = match self.event {
            BuildNotificationEvent::Started => self.tr("Build iniciada", "Build started"),
            BuildNotificationEvent::Succeeded => self.tr("Build concluída", "Build succeeded"),
            BuildNotificationEvent::Failed => self.tr("Build falhou", "Build failed"),
            BuildNotificationEvent::Cancelled => self.tr("Build cancelada", "Build cancelled"),
            BuildNotificationEvent::Test => self.tr("Teste de notificação", "Notification test"),
        };
        format!(
            "{} {headline} · {} v{} (#{})",
            self.event.emoji(),
            self.project_name,
            self.version,
            self.build_number
        )
    }

    pub fn summary_fields(&self) -> Vec<(&'static str, String)> {
        let mut fields: Vec<(&'static str, String)> = vec![
            (self.tr("Perfil", "Profile"), self.profile_name.clone()),
            (
                self.tr("Versão", "Version"),
                format!("{} (#{})", self.version, self.build_number),
            ),
            (
                self.tr("Plataforma", "Platform"),
                format!("{} · {}", self.platform, self.configuration),
            ),
        ];
        if let Some(branch) = &self.git_branch {
            let label = match &self.git_commit {
                Some(commit) => format!("{branch} @ {commit}"),
                None => branch.clone(),
            };
            fields.push(("Git", label));
        }
        if let Some(secs) = self.duration_secs {
            fields.push((self.tr("Duração", "Duration"), format_duration(secs)));
        }
        if let Some(app_id) = &self.steam_app_id {
            fields.push(("Steam AppID", app_id.clone()));
        }
        if let Some(build_id) = &self.steam_build_id {
            fields.push(("Steam BuildID", build_id.clone()));
        }
        if let Some(branch) = &self.steam_branch {
            fields.push((self.tr("Branch Steam", "Steam branch"), branch.clone()));
        }
        if let Some(trigger) = self.trigger_label() {
            fields.push((self.tr("Disparo", "Trigger"), trigger));
        }
        if let Some(author) = &self.author {
            fields.push((self.tr("Autor", "Author"), author.clone()));
        }
        fields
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
