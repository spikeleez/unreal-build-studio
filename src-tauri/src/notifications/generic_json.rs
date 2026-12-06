use super::message::BuildNotification;
use super::WebhookFormatter;
use serde_json::{json, Value};

pub const GENERIC_SCHEMA_VERSION: u32 = 1;

pub struct GenericJsonFormatter;

impl WebhookFormatter for GenericJsonFormatter {
    fn format(&self, notification: &BuildNotification, mention: &str) -> Value {
        json!({
            "schemaVersion": GENERIC_SCHEMA_VERSION,
            "source": "unreal-build-studio",
            "event": notification.event.event_key(),
            "title": notification.title(),
            "mention": if mention.trim().is_empty() { Value::Null } else { Value::String(mention.trim().to_string()) },
            "build": notification,
        })
    }
}
