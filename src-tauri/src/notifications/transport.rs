use serde_json::Value;
use std::time::Duration;

const REQUEST_TIMEOUT: Duration = Duration::from_secs(8);

pub struct WebhookResponse {
    pub status_code: u16,
    pub body_excerpt: String,
}

impl WebhookResponse {
    pub fn is_success(&self) -> bool {
        (200..300).contains(&self.status_code)
    }
}

pub fn validate_webhook_url(url: &str) -> Result<(), String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err("URL do webhook não configurada.".to_string());
    }
    let parsed =
        reqwest::Url::parse(trimmed).map_err(|e| format!("URL do webhook inválida: {e}"))?;
    match parsed.scheme() {
        "https" => Ok(()),
        "http" if matches!(parsed.host_str(), Some("localhost") | Some("127.0.0.1")) => Ok(()),
        _ => Err("O webhook precisa usar HTTPS (HTTP só é aceito para localhost).".to_string()),
    }
}

fn build_client() -> Result<reqwest::Client, String> {
    let mut builder = reqwest::Client::builder()
        .user_agent(concat!("UnrealBuildStudio/", env!("CARGO_PKG_VERSION")))
        .timeout(REQUEST_TIMEOUT);
    if let Ok(cert_path) = std::env::var("SSL_CERT_FILE") {
        if let Ok(bytes) = std::fs::read(&cert_path) {
            if let Ok(cert) = reqwest::Certificate::from_pem(&bytes) {
                builder = builder.add_root_certificate(cert);
            }
        }
    }
    builder
        .build()
        .map_err(|e| format!("Erro criando cliente HTTP: {e}"))
}

pub async fn post_json(url: &str, body: &Value) -> Result<WebhookResponse, String> {
    validate_webhook_url(url)?;
    let client = build_client()?;
    let response = client
        .post(url.trim())
        .json(body)
        .send()
        .await
        .map_err(|e| format!("Falha ao enviar webhook: {e}"))?;
    let status_code = response.status().as_u16();
    let body_text = response.text().await.unwrap_or_default();
    Ok(WebhookResponse {
        status_code,
        body_excerpt: body_text.chars().take(240).collect(),
    })
}
