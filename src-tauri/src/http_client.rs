use std::time::Duration;

const USER_AGENT: &str = concat!("UnrealBuildStudio/", env!("CARGO_PKG_VERSION"));

fn extra_root_certificate() -> Option<reqwest::Certificate> {
    let cert_path = std::env::var("SSL_CERT_FILE").ok()?;
    let bytes = std::fs::read(cert_path).ok()?;
    reqwest::Certificate::from_pem(&bytes).ok()
}

/// Shared HTTP client setup: app user agent, request timeout and the optional `SSL_CERT_FILE` root.
pub fn build_http_client(timeout: Duration) -> Result<reqwest::Client, String> {
    let mut builder = reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(timeout);
    if let Some(cert) = extra_root_certificate() {
        builder = builder.add_root_certificate(cert);
    }
    builder
        .build()
        .map_err(|e| format!("Erro criando cliente HTTP: {e}"))
}
