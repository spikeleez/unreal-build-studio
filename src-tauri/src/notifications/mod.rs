mod discord;
mod dispatcher;
mod generic_json;
mod message;
mod slack;
mod template;
mod transport;

pub use dispatcher::{send_test_notification, BuildNotifier};
pub use message::{BuildNotification, BuildNotificationEvent};
pub use template::{render_notification, LinkSyntax};
pub use transport::validate_webhook_url;

use crate::models::{WebhookMessagePreview, WebhookProvider, WebhookTarget};
use serde_json::Value;

pub trait WebhookFormatter: Send + Sync {
    fn format(&self, notification: &BuildNotification, target: &WebhookTarget) -> Value;
}

pub fn formatter_for(provider: &WebhookProvider) -> Box<dyn WebhookFormatter> {
    match provider {
        WebhookProvider::Discord => Box::new(discord::DiscordFormatter),
        WebhookProvider::Slack => Box::new(slack::SlackFormatter),
        WebhookProvider::GenericJson => Box::new(generic_json::GenericJsonFormatter),
    }
}

pub fn build_preview(
    notification: &BuildNotification,
    target: &WebhookTarget,
) -> WebhookMessagePreview {
    let syntax = LinkSyntax::for_provider(&target.provider);
    let rendered = render_notification(notification, target, syntax);
    let raw_payload = formatter_for(&target.provider).format(notification, target);
    WebhookMessagePreview {
        event_key: notification.event.event_key().to_string(),
        accent_rgb: notification.event.accent_rgb(),
        mention: rendered.mention,
        title: rendered.title,
        body: rendered.body,
        fields: rendered.fields,
        footer: rendered.footer,
        timestamp: notification.timestamp.clone(),
        cloud_link: rendered.cloud_link,
        raw_payload,
    }
}
