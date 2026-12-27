use super::message::{format_duration, BuildNotification, BuildNotificationEvent};
use crate::cloud_links::parse_custom_cloud_url;
use crate::models::{
    AppLanguage, CloudLinkInfo, CloudLinkMatchScope, WebhookMessageMode, WebhookPreviewField,
    WebhookProvider, WebhookTarget,
};

pub const DEFAULT_FOOTER: &str = "Unreal Build Studio";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LinkSyntax {
    Discord,
    Slack,
    Plain,
}

impl LinkSyntax {
    pub fn for_provider(provider: &WebhookProvider) -> Self {
        match provider {
            WebhookProvider::Discord => Self::Discord,
            WebhookProvider::Slack => Self::Slack,
            WebhookProvider::GenericJson => Self::Plain,
        }
    }
}

#[derive(Debug, Clone)]
pub struct RenderedNotification {
    pub title: String,
    pub body: Option<String>,
    pub fields: Vec<WebhookPreviewField>,
    pub footer: String,
    pub mention: Option<String>,
    pub cloud_link: Option<CloudLinkInfo>,
}

pub fn format_bytes_human(bytes: u64) -> String {
    const KB: f64 = 1024.0;
    const MB: f64 = KB * 1024.0;
    const GB: f64 = MB * 1024.0;
    let b = bytes as f64;
    if b >= GB {
        format!("{:.2} GB", b / GB)
    } else if b >= MB {
        format!("{:.1} MB", b / MB)
    } else if b >= KB {
        format!("{:.0} KB", b / KB)
    } else {
        format!("{bytes} B")
    }
}

pub fn effective_cloud_link(
    notification: &BuildNotification,
    target: &WebhookTarget,
) -> Option<CloudLinkInfo> {
    if !target.template.include_cloud_link {
        return None;
    }
    let override_url = target.template.cloud_link_override.trim();
    if !override_url.is_empty() {
        if let Some(custom) = parse_custom_cloud_url(override_url) {
            return Some(custom);
        }
    }
    notification.cloud_link.clone()
}

fn cloud_link_action_label(cloud: &CloudLinkInfo, lang: &AppLanguage) -> String {
    match lang {
        AppLanguage::En => format!("Open in {}", cloud.provider_name),
        AppLanguage::PtBr => format!("Abrir no {}", cloud.provider_name),
    }
}

fn format_cloud_link_token(cloud: &CloudLinkInfo, lang: &AppLanguage, syntax: LinkSyntax) -> String {
    let label = cloud_link_action_label(cloud, lang);
    match syntax {
        LinkSyntax::Discord => format!("[{label}]({})", cloud.url),
        LinkSyntax::Slack => format!("<{}|{label}>", cloud.url),
        LinkSyntax::Plain => cloud.url.clone(),
    }
}

fn format_cloud_field_value(cloud: &CloudLinkInfo, lang: &AppLanguage, syntax: LinkSyntax) -> String {
    let link = format_cloud_link_token(cloud, lang, syntax);
    if cloud.match_scope == CloudLinkMatchScope::ParentFolder {
        if let Some(rel) = cloud.relative_path.as_deref().filter(|r| !r.is_empty()) {
            return format!("{link}\n`{rel}`");
        }
    }
    link
}

fn expand_conditional_sections<F>(input: &str, is_truthy: F) -> String
where
    F: Fn(&str) -> bool,
{
    let mut current = input.to_string();
    // Iterate to resolve sequential or nested `{#section}...{/section}` blocks.
    for _ in 0..32 {
        let Some(open_start) = current.find("{#") else {
            break;
        };
        let after_hash = &current[open_start + 2..];
        let Some(open_end_rel) = after_hash.find('}') else {
            break;
        };
        let section_name = after_hash[..open_end_rel].trim().to_string();
        if section_name.is_empty() {
            break;
        }
        let body_start = open_start + 2 + open_end_rel + 1;
        let close_tag = format!("{{/{section_name}}}");
        let lower_rest = current[body_start..].to_ascii_lowercase();
        let lower_close = close_tag.to_ascii_lowercase();
        let Some(close_rel) = lower_rest.find(&lower_close) else {
            break;
        };
        let body_end = body_start + close_rel;
        let after_close = body_end + close_tag.len();

        let replacement = if is_truthy(&section_name.to_ascii_lowercase()) {
            current[body_start..body_end].to_string()
        } else {
            String::new()
        };

        let mut next = String::with_capacity(current.len());
        next.push_str(&current[..open_start]);
        next.push_str(&replacement);
        next.push_str(&current[after_close..]);
        current = next;
    }
    current
}

fn expand_tokens<F>(template: &str, lookup: F) -> String
where
    F: Fn(&str) -> Option<String>,
{
    let mut out = String::with_capacity(template.len() + 32);
    let mut rest = template;
    while let Some(open) = rest.find('{') {
        out.push_str(&rest[..open]);
        let after_open = &rest[open + 1..];
        if let Some(close) = after_open.find('}') {
            let key = after_open[..close].trim();
            if !key.is_empty() {
                if let Some(val) = lookup(key) {
                    out.push_str(&val);
                    rest = &after_open[close + 1..];
                    continue;
                }
            }
        }
        out.push('{');
        rest = after_open;
    }
    out.push_str(rest);
    out
}

fn normalize_rendered_lines(text: &str) -> String {
    let mut cleaned_lines: Vec<&str> = Vec::new();
    let mut consecutive_empty = 0usize;
    for raw_line in text.lines() {
        let trimmed_end = raw_line.trim_end();
        if trimmed_end.trim().is_empty() {
            consecutive_empty += 1;
            if consecutive_empty <= 1 && !cleaned_lines.is_empty() {
                cleaned_lines.push("");
            }
        } else {
            consecutive_empty = 0;
            cleaned_lines.push(trimmed_end);
        }
    }
    while cleaned_lines.last().is_some_and(|l| l.is_empty()) {
        cleaned_lines.pop();
    }
    cleaned_lines.join("\n")
}

pub fn render_template_string(
    template: &str,
    notification: &BuildNotification,
    cloud_link: Option<&CloudLinkInfo>,
    syntax: LinkSyntax,
) -> String {
    let has_cloud = cloud_link.is_some();
    let has_steam = notification.steam_build_id.is_some()
        || notification.steam_app_id.is_some()
        || notification.steam_branch.is_some();
    let has_git = notification.git_branch.is_some() || notification.git_commit.is_some();
    let has_duration = notification.duration_secs.is_some();
    let has_release_notes = notification
        .release_notes
        .as_deref()
        .is_some_and(|s| !s.trim().is_empty());
    let has_error = notification.error_message.is_some();
    let has_zip = notification.zip_name.is_some();

    let after_conditionals = expand_conditional_sections(template, |section| match section {
        "cloud" | "cloudlink" | "cloudurl" => has_cloud,
        "steam" => has_steam,
        "git" | "branch" => has_git,
        "duration" => has_duration,
        "releasenotes" | "release_notes" | "notes" => has_release_notes,
        "error" => has_error,
        "zip" => has_zip,
        _ => false,
    });

    let duration_str = notification
        .duration_secs
        .map(format_duration)
        .unwrap_or_default();
    let output_size_str = notification
        .output_size_bytes
        .filter(|&b| b > 0)
        .map(format_bytes_human)
        .unwrap_or_default();
    let trigger_str = notification.trigger_label().unwrap_or_else(|| {
        notification.tr("Manual", "Manual").to_string()
    });
    let cloud_link_formatted = cloud_link
        .map(|c| format_cloud_link_token(c, &notification.language, syntax))
        .unwrap_or_default();

    let expanded = expand_tokens(&after_conditionals, |key| {
        match key.to_ascii_lowercase().as_str() {
            "emoji" => Some(notification.event.emoji().to_string()),
            "event" => Some(notification.event.event_key().to_string()),
            "eventlabel" | "event_label" => Some(notification.event_headline().to_string()),
            "profile" | "profilename" | "profile_name" => Some(notification.profile_name.clone()),
            "project" | "projectname" | "project_name" => Some(notification.project_name.clone()),
            "version" => Some(notification.version.clone()),
            "build" | "buildnumber" | "build_number" => Some(notification.build_number.to_string()),
            "platform" => Some(notification.platform.clone()),
            "config" | "configuration" => Some(notification.configuration.clone()),
            "branch" | "gitbranch" | "git_branch" => {
                Some(notification.git_branch.clone().unwrap_or_default())
            }
            "commit" | "gitcommit" | "git_commit" => {
                Some(notification.git_commit.clone().unwrap_or_default())
            }
            "duration" => Some(duration_str.clone()),
            "author" => Some(notification.author.clone().unwrap_or_default()),
            "trigger" => Some(trigger_str.clone()),
            "steamappid" | "steam_app_id" => {
                Some(notification.steam_app_id.clone().unwrap_or_default())
            }
            "steambuildid" | "steam_build_id" => {
                Some(notification.steam_build_id.clone().unwrap_or_default())
            }
            "steambranch" | "steam_branch" => {
                Some(notification.steam_branch.clone().unwrap_or_default())
            }
            "outputfolder" | "output_folder" => {
                Some(notification.output_folder.clone().unwrap_or_default())
            }
            "zipname" | "zip_name" => Some(notification.zip_name.clone().unwrap_or_default()),
            "outputsize" | "output_size" => Some(output_size_str.clone()),
            "cloudprovider" | "cloud_provider" => Some(
                cloud_link
                    .map(|c| c.provider_name.clone())
                    .unwrap_or_default(),
            ),
            "cloudurl" | "cloud_url" => {
                Some(cloud_link.map(|c| c.url.clone()).unwrap_or_default())
            }
            "cloudlabel" | "cloud_label" => Some(
                cloud_link
                    .map(|c| c.display_label.clone())
                    .unwrap_or_default(),
            ),
            "cloudlink" | "cloud_link" => Some(cloud_link_formatted.clone()),
            "releasenotes" | "release_notes" | "notes" => {
                Some(notification.release_notes.clone().unwrap_or_default())
            }
            "error" => Some(notification.error_excerpt(600).unwrap_or_default()),
            _ => None,
        }
    });

    normalize_rendered_lines(&expanded)
}

fn should_include_field(enabled_fields: &[String], key: &str, default_on: bool) -> bool {
    if enabled_fields.is_empty() {
        default_on
    } else {
        enabled_fields
            .iter()
            .any(|k| k.eq_ignore_ascii_case(key))
    }
}

fn build_fields(
    notification: &BuildNotification,
    target: &WebhookTarget,
    cloud_link: Option<&CloudLinkInfo>,
    syntax: LinkSyntax,
) -> Vec<WebhookPreviewField> {
    if target.template.mode == WebhookMessageMode::Custom && !target.template.show_summary_fields {
        return Vec::new();
    }

    let enabled = &target.template.enabled_fields;
    let mut fields: Vec<WebhookPreviewField> = Vec::new();

    if should_include_field(enabled, "profile", true) {
        fields.push(WebhookPreviewField {
            key: "profile".to_string(),
            name: notification.tr("Projeto", "Project").to_string(),
            value: notification.profile_name.clone(),
            inline: true,
            link_url: None,
            link_label: None,
        });
    }
    if should_include_field(enabled, "version", true) {
        fields.push(WebhookPreviewField {
            key: "version".to_string(),
            name: notification.tr("Versão", "Version").to_string(),
            value: format!("{} (#{})", notification.version, notification.build_number),
            inline: true,
            link_url: None,
            link_label: None,
        });
    }
    if should_include_field(enabled, "platform", true) {
        fields.push(WebhookPreviewField {
            key: "platform".to_string(),
            name: notification.tr("Plataforma", "Platform").to_string(),
            value: format!("{} · {}", notification.platform, notification.configuration),
            inline: true,
            link_url: None,
            link_label: None,
        });
    }
    if should_include_field(enabled, "git", true) {
        if let Some(branch) = &notification.git_branch {
            let label = match &notification.git_commit {
                Some(commit) => format!("{branch} @ {commit}"),
                None => branch.clone(),
            };
            fields.push(WebhookPreviewField {
                key: "git".to_string(),
                name: "Git".to_string(),
                value: label,
                inline: true,
                link_url: None,
                link_label: None,
            });
        }
    }
    if should_include_field(enabled, "duration", true) {
        if let Some(secs) = notification.duration_secs {
            fields.push(WebhookPreviewField {
                key: "duration".to_string(),
                name: notification.tr("Duração", "Duration").to_string(),
                value: format_duration(secs),
                inline: true,
                link_url: None,
                link_label: None,
            });
        }
    }
    if should_include_field(enabled, "steam_app_id", true) {
        if let Some(app_id) = &notification.steam_app_id {
            fields.push(WebhookPreviewField {
                key: "steam_app_id".to_string(),
                name: "Steam AppID".to_string(),
                value: app_id.clone(),
                inline: true,
                link_url: None,
                link_label: None,
            });
        }
    }
    if should_include_field(enabled, "steam_build_id", true) {
        if let Some(build_id) = &notification.steam_build_id {
            fields.push(WebhookPreviewField {
                key: "steam_build_id".to_string(),
                name: "Steam BuildID".to_string(),
                value: build_id.clone(),
                inline: true,
                link_url: None,
                link_label: None,
            });
        }
    }
    if should_include_field(enabled, "steam_branch", true) {
        if let Some(branch) = &notification.steam_branch {
            fields.push(WebhookPreviewField {
                key: "steam_branch".to_string(),
                name: notification.tr("Branch Steam", "Steam branch").to_string(),
                value: branch.clone(),
                inline: true,
                link_url: None,
                link_label: None,
            });
        }
    }
    if should_include_field(enabled, "output_size", false) {
        if let Some(size) = notification.output_size_bytes.filter(|&b| b > 0) {
            fields.push(WebhookPreviewField {
                key: "output_size".to_string(),
                name: notification.tr("Tamanho", "Size").to_string(),
                value: format_bytes_human(size),
                inline: true,
                link_url: None,
                link_label: None,
            });
        }
    }
    if should_include_field(enabled, "trigger", true) {
        if let Some(trigger) = notification.trigger_label() {
            fields.push(WebhookPreviewField {
                key: "trigger".to_string(),
                name: notification.tr("Disparo", "Trigger").to_string(),
                value: trigger,
                inline: true,
                link_url: None,
                link_label: None,
            });
        }
    }
    if should_include_field(enabled, "author", true) {
        if let Some(author) = &notification.author {
            fields.push(WebhookPreviewField {
                key: "author".to_string(),
                name: notification.tr("Autor", "Author").to_string(),
                value: author.clone(),
                inline: true,
                link_url: None,
                link_label: None,
            });
        }
    }

    // Automatic cloud link field on build completion / test when output is in cloud storage.
    let cloud_event_eligible = matches!(
        notification.event,
        BuildNotificationEvent::Succeeded | BuildNotificationEvent::Test
    );
    if cloud_event_eligible
        && target.template.include_cloud_link
        && should_include_field(enabled, "cloud", true)
    {
        if let Some(cloud) = cloud_link {
            let body_already_has_cloud_url = target.template.mode == WebhookMessageMode::Custom
                && (target.template.body_template.to_ascii_lowercase().contains("{cloudlink}")
                    || target.template.body_template.to_ascii_lowercase().contains("{cloudurl}"));
            if !body_already_has_cloud_url {
                fields.push(WebhookPreviewField {
                    key: "cloud".to_string(),
                    name: format!("☁️ {}", cloud.provider_name),
                    value: format_cloud_field_value(cloud, &notification.language, syntax),
                    inline: false,
                    link_url: Some(cloud.url.clone()),
                    link_label: Some(cloud_link_action_label(cloud, &notification.language)),
                });
            }
        }
    }

    fields
}

pub fn render_notification(
    notification: &BuildNotification,
    target: &WebhookTarget,
    syntax: LinkSyntax,
) -> RenderedNotification {
    let cloud_link = effective_cloud_link(notification, target);
    let tpl = &target.template;

    let title = if tpl.mode == WebhookMessageMode::Custom && !tpl.title_template.trim().is_empty() {
        let rendered = render_template_string(
            &tpl.title_template,
            notification,
            cloud_link.as_ref(),
            syntax,
        );
        if rendered.is_empty() {
            notification.title()
        } else {
            rendered
        }
    } else {
        notification.title()
    };

    let custom_body = if !tpl.body_template.trim().is_empty()
        && (tpl.mode == WebhookMessageMode::Custom || !tpl.body_template.trim().is_empty())
    {
        let rendered = render_template_string(
            &tpl.body_template,
            notification,
            cloud_link.as_ref(),
            syntax,
        );
        if rendered.is_empty() {
            None
        } else {
            Some(rendered)
        }
    } else {
        None
    };

    let error_block = notification
        .error_excerpt(1000)
        .filter(|_| {
            // Avoid duplicating error text if the custom body already expanded `{error}`.
            !(tpl.mode == WebhookMessageMode::Custom
                && tpl.body_template.to_ascii_lowercase().contains("{error}"))
        })
        .map(|err| match syntax {
            LinkSyntax::Discord => format!("```\n{err}\n```"),
            LinkSyntax::Slack => format!("```{err}```"),
            LinkSyntax::Plain => err,
        });

    let body = match (custom_body, error_block) {
        (Some(b), Some(e)) => Some(format!("{b}\n\n{e}")),
        (Some(b), None) => Some(b),
        (None, Some(e)) => Some(e),
        (None, None) => None,
    };

    let footer = if !tpl.footer_template.trim().is_empty() {
        let rendered = render_template_string(
            &tpl.footer_template,
            notification,
            cloud_link.as_ref(),
            syntax,
        );
        if rendered.is_empty() {
            DEFAULT_FOOTER.to_string()
        } else {
            rendered
        }
    } else {
        DEFAULT_FOOTER.to_string()
    };

    let mention = {
        let trimmed = target.mention.trim();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.to_string())
        }
    };

    let fields = build_fields(notification, target, cloud_link.as_ref(), syntax);

    RenderedNotification {
        title,
        body,
        fields,
        footer,
        mention,
        cloud_link,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{
        BuildTrigger, CloudProviderKind, WebhookMessageTemplate, WebhookProvider,
    };

    fn sample_notification(with_cloud: bool) -> BuildNotification {
        BuildNotification {
            event: BuildNotificationEvent::Succeeded,
            language: AppLanguage::PtBr,
            run_id: "run-1".to_string(),
            profile_name: "Egg Smash".to_string(),
            project_name: "EggSmashGame".to_string(),
            version: "0.1.0.17-dev".to_string(),
            build_number: 17,
            platform: "Win64".to_string(),
            configuration: "Development".to_string(),
            git_branch: Some("feat/ESG-187".to_string()),
            git_commit: Some("51d4536123".to_string()),
            author: Some("Cauã".to_string()),
            duration_secs: Some(449.0),
            steam_app_id: Some("4601710".to_string()),
            steam_build_id: Some("27421449".to_string()),
            steam_branch: Some("rebirth".to_string()),
            error_message: None,
            trigger: BuildTrigger::default(),
            timestamp: "2026-12-15T19:23:00Z".to_string(),
            output_folder: Some("EggSmashGame_Development_v0.1.0.17".to_string()),
            zip_name: Some("EggSmashGame_v0.1.0.17.zip".to_string()),
            output_size_bytes: Some(1_520_000_000),
            release_notes: Some("Ajustes de movimentação e correção de câmera.".to_string()),
            cloud_link: if with_cloud {
                Some(CloudLinkInfo {
                    provider: CloudProviderKind::GoogleDrive,
                    provider_name: "Google Drive".to_string(),
                    url: "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp".to_string(),
                    display_label: "Google Drive · Builds / EggSmash".to_string(),
                    relative_path: None,
                    match_scope: CloudLinkMatchScope::Exact,
                })
            } else {
                None
            },
        }
    }

    fn sample_target() -> WebhookTarget {
        WebhookTarget {
            id: "t1".to_string(),
            label: "Discord".to_string(),
            provider: WebhookProvider::Discord,
            enabled: true,
            notify_on_start: false,
            notify_on_success: true,
            notify_on_failure: true,
            notify_on_cancel: false,
            mention: "@here".to_string(),
            template: WebhookMessageTemplate::default(),
        }
    }

    #[test]
    fn default_template_adds_cloud_field_only_when_cloud_detected() {
        let target = sample_target();
        let with_cloud =
            render_notification(&sample_notification(true), &target, LinkSyntax::Discord);
        let cloud_field = with_cloud.fields.iter().find(|f| f.key == "cloud").unwrap();
        assert_eq!(cloud_field.name, "☁️ Google Drive");
        assert!(cloud_field
            .value
            .contains("[Abrir no Google Drive](https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp)"));

        let local_only =
            render_notification(&sample_notification(false), &target, LinkSyntax::Discord);
        assert!(local_only.fields.iter().all(|f| f.key != "cloud"));
    }

    #[test]
    fn custom_template_expands_tokens_and_conditional_cloud_block() {
        let mut target = sample_target();
        target.template.mode = WebhookMessageMode::Custom;
        target.template.title_template = "{emoji} {project} v{version} (#{build})".to_string();
        target.template.body_template =
            "Build por **{author}** ({duration})\n{#cloud}☁️ Download: {cloudLink}{/cloud}\n{#releaseNotes}📝 {releaseNotes}{/releaseNotes}".to_string();
        target.template.show_summary_fields = false;

        let with_cloud =
            render_notification(&sample_notification(true), &target, LinkSyntax::Discord);
        assert_eq!(with_cloud.title, "✅ EggSmashGame v0.1.0.17-dev (#17)");
        let body = with_cloud.body.unwrap();
        assert!(body.contains("Build por **Cauã** (7m 29s)"));
        assert!(body.contains("☁️ Download: [Abrir no Google Drive](https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp)"));
        assert!(body.contains("📝 Ajustes de movimentação"));
        assert!(with_cloud.fields.is_empty());

        let local_only =
            render_notification(&sample_notification(false), &target, LinkSyntax::Discord);
        let local_body = local_only.body.unwrap();
        assert!(!local_body.contains("Download:"));
        assert!(local_body.contains("📝 Ajustes de movimentação"));
    }
}
