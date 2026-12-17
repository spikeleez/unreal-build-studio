use super::message::BuildNotification;
use super::template::{render_notification, LinkSyntax};
use super::WebhookFormatter;
use crate::models::WebhookTarget;
use serde_json::{json, Value};

const DISCORD_TITLE_LIMIT: usize = 256;
const DISCORD_DESCRIPTION_LIMIT: usize = 3900;
const DISCORD_FIELD_VALUE_LIMIT: usize = 1024;
const DISCORD_MAX_FIELDS: usize = 25;

fn clamp_chars(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        text.to_string()
    } else {
        let cut: String = text.chars().take(max_chars.saturating_sub(1)).collect();
        format!("{cut}…")
    }
}

pub struct DiscordFormatter;

impl WebhookFormatter for DiscordFormatter {
    fn format(&self, notification: &BuildNotification, target: &WebhookTarget) -> Value {
        let rendered = render_notification(notification, target, LinkSyntax::Discord);

        let fields: Vec<Value> = rendered
            .fields
            .into_iter()
            .take(DISCORD_MAX_FIELDS)
            .map(|f| {
                json!({
                    "name": f.name,
                    "value": clamp_chars(&f.value, DISCORD_FIELD_VALUE_LIMIT),
                    "inline": f.inline,
                })
            })
            .collect();

        let mut embed = json!({
            "title": clamp_chars(&rendered.title, DISCORD_TITLE_LIMIT),
            "color": notification.event.accent_rgb(),
            "timestamp": notification.timestamp,
            "footer": { "text": rendered.footer },
        });

        if !fields.is_empty() {
            embed["fields"] = Value::Array(fields);
        }

        if let Some(desc) = rendered.body {
            embed["description"] = Value::String(clamp_chars(&desc, DISCORD_DESCRIPTION_LIMIT));
        }

        let mut body = json!({
            "username": "Unreal Build Studio",
            "embeds": [embed],
            "allowed_mentions": { "parse": ["users", "roles", "everyone"] },
        });
        if let Some(mention) = rendered.mention {
            body["content"] = Value::String(mention);
        }
        body
    }
}
