use super::formatter_for;
use super::message::{BuildNotification, BuildNotificationEvent};
use super::transport::post_json;
use crate::models::{BuildProfile, WebhookTarget, WebhookTestResult};
use crate::vault::get_profile_secrets;
use std::collections::HashMap;
use std::path::Path;

fn target_wants(target: &WebhookTarget, event: BuildNotificationEvent) -> bool {
    if !target.enabled {
        return false;
    }
    match event {
        BuildNotificationEvent::Started => target.notify_on_start,
        BuildNotificationEvent::Succeeded => target.notify_on_success,
        BuildNotificationEvent::Failed => target.notify_on_failure,
        BuildNotificationEvent::Cancelled => target.notify_on_cancel,
        BuildNotificationEvent::Test => true,
    }
}

async fn deliver(
    target: &WebhookTarget,
    url: &str,
    notification: &BuildNotification,
) -> WebhookTestResult {
    let body = formatter_for(&target.provider).format(notification, &target.mention);
    match post_json(url, &body).await {
        Ok(resp) if resp.is_success() => WebhookTestResult {
            target_id: target.id.clone(),
            ok: true,
            status_code: Some(resp.status_code),
            message: format!(
                "Webhook '{}' entregue (HTTP {}).",
                target.label, resp.status_code
            ),
        },
        Ok(resp) => WebhookTestResult {
            target_id: target.id.clone(),
            ok: false,
            status_code: Some(resp.status_code),
            message: format!(
                "Webhook '{}' recusado (HTTP {}): {}",
                target.label, resp.status_code, resp.body_excerpt
            ),
        },
        Err(err) => WebhookTestResult {
            target_id: target.id.clone(),
            ok: false,
            status_code: None,
            message: format!("Webhook '{}': {err}", target.label),
        },
    }
}

pub struct BuildNotifier {
    targets: Vec<WebhookTarget>,
    urls: HashMap<String, String>,
}

impl BuildNotifier {
    pub fn for_profile(data_dir: &Path, profile: &BuildProfile) -> Option<Self> {
        let config = &profile.notification_config;
        if !config.enabled_in_pipeline || config.targets.iter().all(|t| !t.enabled) {
            return None;
        }
        let urls = get_profile_secrets(data_dir, &profile.id)
            .map(|s| s.webhook_urls)
            .unwrap_or_default();
        Some(Self {
            targets: config.targets.clone(),
            urls,
        })
    }

    pub fn notify_blocking(&self, notification: &BuildNotification) -> Vec<WebhookTestResult> {
        let recipients: Vec<(&WebhookTarget, &String)> = self
            .targets
            .iter()
            .filter(|t| target_wants(t, notification.event))
            .filter_map(|t| self.urls.get(&t.id).map(|url| (t, url)))
            .filter(|(_, url)| !url.trim().is_empty())
            .collect();
        if recipients.is_empty() {
            return Vec::new();
        }
        tauri::async_runtime::block_on(async {
            let mut results = Vec::with_capacity(recipients.len());
            for (target, url) in recipients {
                results.push(deliver(target, url, notification).await);
            }
            results
        })
    }
}

pub async fn send_test_notification(
    data_dir: &Path,
    profile: &BuildProfile,
    target_id: &str,
    notification: &BuildNotification,
) -> WebhookTestResult {
    let Some(target) = profile
        .notification_config
        .targets
        .iter()
        .find(|t| t.id == target_id)
    else {
        return WebhookTestResult {
            target_id: target_id.to_string(),
            ok: false,
            status_code: None,
            message: "Destino de webhook não encontrado neste perfil.".to_string(),
        };
    };
    let url = get_profile_secrets(data_dir, &profile.id)
        .ok()
        .and_then(|s| s.webhook_urls.get(target_id).cloned())
        .unwrap_or_default();
    deliver(target, &url, notification).await
}
