mod discord;
mod dispatcher;
mod generic_json;
mod message;
mod slack;
mod transport;

pub use dispatcher::{send_test_notification, BuildNotifier};
pub use message::BuildNotification;
pub use transport::validate_webhook_url;

use crate::models::WebhookProvider;
use serde_json::Value;

pub trait WebhookFormatter: Send + Sync {
    fn format(&self, notification: &BuildNotification, mention: &str) -> Value;
}

pub fn formatter_for(provider: &WebhookProvider) -> Box<dyn WebhookFormatter> {
    match provider {
        WebhookProvider::Discord => Box::new(discord::DiscordFormatter),
        WebhookProvider::Slack => Box::new(slack::SlackFormatter),
        WebhookProvider::GenericJson => Box::new(generic_json::GenericJsonFormatter),
    }
}
