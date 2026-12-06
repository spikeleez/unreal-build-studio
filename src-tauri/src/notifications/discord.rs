use super::message::BuildNotification;
use super::WebhookFormatter;
use serde_json::{json, Value};

const DISCORD_FIELD_VALUE_LIMIT: usize = 1000;

pub struct DiscordFormatter;

impl WebhookFormatter for DiscordFormatter {
    fn format(&self, notification: &BuildNotification, mention: &str) -> Value {
        let fields: Vec<Value> = notification
            .summary_fields()
            .into_iter()
            .map(|(name, value)| json!({ "name": name, "value": value, "inline": true }))
            .collect();

        let mut embed = json!({
            "title": notification.title(),
            "color": notification.event.accent_rgb(),
            "fields": fields,
            "timestamp": notification.timestamp,
            "footer": { "text": "Unreal Build Studio" },
        });

        if let Some(err) = notification.error_excerpt(DISCORD_FIELD_VALUE_LIMIT) {
            embed["description"] = Value::String(format!("```\n{err}\n```"));
        }

        let mut body = json!({
            "username": "Unreal Build Studio",
            "embeds": [embed],
            "allowed_mentions": { "parse": ["users", "roles", "everyone"] },
        });
        if !mention.trim().is_empty() {
            body["content"] = Value::String(mention.trim().to_string());
        }
        body
    }
}
