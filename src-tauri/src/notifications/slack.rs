use super::message::BuildNotification;
use super::WebhookFormatter;
use serde_json::{json, Value};

const SLACK_FIELDS_LIMIT: usize = 10;
const SLACK_TEXT_LIMIT: usize = 2800;

pub struct SlackFormatter;

impl WebhookFormatter for SlackFormatter {
    fn format(&self, notification: &BuildNotification, mention: &str) -> Value {
        let title = notification.title();
        let fallback = if mention.trim().is_empty() {
            title.clone()
        } else {
            format!("{} {title}", mention.trim())
        };

        let fields: Vec<Value> = notification
            .summary_fields()
            .into_iter()
            .take(SLACK_FIELDS_LIMIT)
            .map(|(name, value)| json!({ "type": "mrkdwn", "text": format!("*{name}*\n{value}") }))
            .collect();

        let mut blocks = vec![
            json!({ "type": "section", "text": { "type": "mrkdwn", "text": format!("*{fallback}*") } }),
            json!({ "type": "section", "fields": fields }),
        ];

        if let Some(err) = notification.error_excerpt(SLACK_TEXT_LIMIT) {
            blocks.push(json!({
                "type": "section",
                "text": { "type": "mrkdwn", "text": format!("```{err}```") }
            }));
        }

        blocks.push(json!({
            "type": "context",
            "elements": [{ "type": "mrkdwn", "text": format!("Unreal Build Studio · {}", notification.timestamp) }]
        }));

        json!({ "text": fallback, "blocks": blocks })
    }
}
