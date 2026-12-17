use super::message::BuildNotification;
use super::template::{render_notification, LinkSyntax};
use super::WebhookFormatter;
use crate::models::WebhookTarget;
use serde_json::{json, Value};

pub const GENERIC_SCHEMA_VERSION: u32 = 1;

pub struct GenericJsonFormatter;

impl WebhookFormatter for GenericJsonFormatter {
    fn format(&self, notification: &BuildNotification, target: &WebhookTarget) -> Value {
        let rendered = render_notification(notification, target, LinkSyntax::Plain);
        json!({
            "schemaVersion": GENERIC_SCHEMA_VERSION,
            "source": "unreal-build-studio",
            "event": notification.event.event_key(),
            "title": rendered.title,
            "body": rendered.body,
            "footer": rendered.footer,
            "mention": rendered.mention,
            "cloud": rendered.cloud_link,
            "fields": rendered.fields,
            "build": notification,
        })
    }
}
