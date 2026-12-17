use super::message::BuildNotification;
use super::template::{render_notification, LinkSyntax};
use super::WebhookFormatter;
use crate::models::WebhookTarget;
use serde_json::{json, Value};

const SLACK_FIELDS_LIMIT: usize = 10;
const SLACK_TEXT_LIMIT: usize = 2900;

fn clamp_chars(text: &str, max_chars: usize) -> String {
    if text.chars().count() <= max_chars {
        text.to_string()
    } else {
        let cut: String = text.chars().take(max_chars.saturating_sub(1)).collect();
        format!("{cut}…")
    }
}

pub struct SlackFormatter;

impl WebhookFormatter for SlackFormatter {
    fn format(&self, notification: &BuildNotification, target: &WebhookTarget) -> Value {
        let rendered = render_notification(notification, target, LinkSyntax::Slack);
        let fallback = match &rendered.mention {
            Some(m) => format!("{m} {}", rendered.title),
            None => rendered.title.clone(),
        };

        let mut blocks = vec![json!({
            "type": "section",
            "text": { "type": "mrkdwn", "text": format!("*{fallback}*") }
        })];

        if let Some(body) = rendered.body {
            blocks.push(json!({
                "type": "section",
                "text": { "type": "mrkdwn", "text": clamp_chars(&body, SLACK_TEXT_LIMIT) }
            }));
        }

        let inline_fields: Vec<Value> = rendered
            .fields
            .iter()
            .filter(|f| f.inline)
            .take(SLACK_FIELDS_LIMIT)
            .map(|f| json!({ "type": "mrkdwn", "text": format!("*{}*\n{}", f.name, f.value) }))
            .collect();
        if !inline_fields.is_empty() {
            blocks.push(json!({ "type": "section", "fields": inline_fields }));
        }

        for full_field in rendered.fields.iter().filter(|f| !f.inline) {
            blocks.push(json!({
                "type": "section",
                "text": {
                    "type": "mrkdwn",
                    "text": format!("*{}*\n{}", full_field.name, full_field.value)
                }
            }));
        }

        blocks.push(json!({
            "type": "context",
            "elements": [{ "type": "mrkdwn", "text": format!("{} · {}", rendered.footer, notification.timestamp) }]
        }));

        json!({ "text": fallback, "blocks": blocks })
    }
}
