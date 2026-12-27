use crate::cloud_storage::catalog::RemoteCatalog;
use crate::cloud_storage::google_drive_catalog::GoogleDriveCatalog;
use crate::cloud_storage::{CloudAccountProbe, CloudStorageProvider, UploadFile};
use crate::http_client::build_http_client;
use crate::models::{
    CloudAccount, CloudAccountSecret, CloudAuthKind, CloudDriveRoot, CloudFolderBreadcrumb,
    CloudProviderKind, CloudRemoteFolder, CloudUploadRecord, CloudUploadTarget,
};
use base64::engine::general_purpose::{STANDARD as BASE64_STD, URL_SAFE_NO_PAD as BASE64_URL};
use base64::Engine;
use chrono::Utc;
use ring::digest::{digest, SHA256};
use ring::rand::{SecureRandom, SystemRandom};
use ring::signature::{RsaKeyPair, RSA_PKCS1_SHA256};
use serde::Deserialize;
use std::fs::File;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpListener;
use std::path::Path;
use std::time::Duration;
use url::Url;

const GOOGLE_AUTH_ENDPOINT: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT: &str = "https://oauth2.googleapis.com/token";
pub(super) const GOOGLE_DRIVE_API: &str = "https://www.googleapis.com/drive/v3";
const GOOGLE_DRIVE_UPLOAD_API: &str = "https://www.googleapis.com/upload/drive/v3/files";
const GOOGLE_DRIVE_SCOPE: &str = "https://www.googleapis.com/auth/drive";
const CHUNK_SIZE_BYTES: usize = 8 * 1024 * 1024; // 8 MiB (multiple of 256 KiB required by Google resumable upload)
const DOWNLOAD_RANGE_BYTES: u64 = 64 * 1024 * 1024;
const DOWNLOAD_ATTEMPTS: u32 = 5;

pub struct GoogleDriveStorageProvider;

#[derive(Debug, Deserialize)]
struct ServiceAccountKeyFile {
    client_email: String,
    private_key: String,
    #[serde(default)]
    token_uri: String,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: String,
    #[serde(default)]
    refresh_token: Option<String>,
}

#[derive(Debug, Deserialize)]
struct GoogleAboutResponse {
    #[serde(default)]
    user: Option<GoogleUserInfo>,
    #[serde(rename = "storageQuota", default)]
    storage_quota: Option<GoogleStorageQuota>,
}

#[derive(Debug, Deserialize)]
struct GoogleUserInfo {
    #[serde(rename = "emailAddress", default)]
    email_address: String,
}

#[derive(Debug, Deserialize)]
struct GoogleStorageQuota {
    #[serde(default)]
    limit: Option<String>,
    #[serde(default)]
    usage: Option<String>,
}

#[derive(Debug, Deserialize)]
struct DrivesListResponse {
    #[serde(default)]
    drives: Vec<GoogleDriveItem>,
}

#[derive(Debug, Deserialize)]
struct GoogleDriveItem {
    id: String,
    name: String,
}

#[derive(Debug, Deserialize)]
struct FilesListResponse {
    #[serde(default)]
    files: Vec<GoogleFileItem>,
}

#[derive(Debug, Deserialize)]
struct GoogleFileItem {
    id: String,
    name: String,
    #[serde(rename = "driveId", default)]
    drive_id: Option<String>,
    #[serde(rename = "webViewLink", default)]
    web_view_link: Option<String>,
    #[serde(default)]
    size: Option<String>,
    #[serde(default)]
    parents: Vec<String>,
}

fn generate_pkce_pair() -> Result<(String, String), String> {
    let rng = SystemRandom::new();
    let mut bytes = [0u8; 32];
    rng.fill(&mut bytes)
        .map_err(|_| "Falha gerando entropy PKCE.".to_string())?;
    let verifier = BASE64_URL.encode(bytes);
    let challenge = compute_pkce_s256_challenge(&verifier);
    Ok((verifier, challenge))
}

pub(crate) fn compute_pkce_s256_challenge(verifier: &str) -> String {
    let hash = digest(&SHA256, verifier.as_bytes());
    BASE64_URL.encode(hash.as_ref())
}

pub(crate) fn decode_pkcs8_pem(pem: &str) -> Result<Vec<u8>, String> {
    let mut b64 = String::new();
    let mut in_block = false;
    for line in pem.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("-----BEGIN") && trimmed.contains("PRIVATE KEY") {
            in_block = true;
            continue;
        }
        if trimmed.starts_with("-----END") {
            break;
        }
        if in_block && !trimmed.is_empty() {
            b64.push_str(trimmed);
        }
    }
    if b64.is_empty() {
        return Err("Chave privada PEM inválida no JSON da Service Account.".to_string());
    }
    BASE64_STD
        .decode(b64.as_bytes())
        .map_err(|e| format!("Falha decodificando chave privada PEM: {e}"))
}

fn build_service_account_jwt(sa: &ServiceAccountKeyFile) -> Result<String, String> {
    let now = Utc::now().timestamp();
    let token_uri = if sa.token_uri.trim().is_empty() {
        GOOGLE_TOKEN_ENDPOINT
    } else {
        sa.token_uri.trim()
    };

    let header = serde_json::json!({
        "alg": "RS256",
        "typ": "JWT",
    });
    let claims = serde_json::json!({
        "iss": sa.client_email,
        "scope": GOOGLE_DRIVE_SCOPE,
        "aud": token_uri,
        "exp": now + 3600,
        "iat": now,
    });

    let header_b64 = BASE64_URL.encode(
        serde_json::to_vec(&header).map_err(|e| format!("Erro serializando JWT header: {e}"))?,
    );
    let claims_b64 = BASE64_URL.encode(
        serde_json::to_vec(&claims).map_err(|e| format!("Erro serializando JWT claims: {e}"))?,
    );
    let signing_input = format!("{header_b64}.{claims_b64}");

    let der = decode_pkcs8_pem(&sa.private_key)?;
    let key_pair = RsaKeyPair::from_pkcs8(&der)
        .map_err(|_| "Chave privada RSA PKCS#8 inválida na Service Account.".to_string())?;
    let rng = SystemRandom::new();
    let mut sig = vec![0u8; key_pair.public().modulus_len()];
    key_pair
        .sign(&RSA_PKCS1_SHA256, &rng, signing_input.as_bytes(), &mut sig)
        .map_err(|_| "Falha assinando token JWT da Service Account.".to_string())?;

    let sig_b64 = BASE64_URL.encode(&sig);
    Ok(format!("{signing_input}.{sig_b64}"))
}

pub(crate) fn parse_service_account_email(raw_json: &str) -> Result<String, String> {
    let parsed: ServiceAccountKeyFile = serde_json::from_str(raw_json)
        .map_err(|e| format!("JSON da Service Account inválido: {e}"))?;
    if parsed.client_email.trim().is_empty() || parsed.private_key.trim().is_empty() {
        return Err(
            "JSON da Service Account precisa conter client_email e private_key.".to_string(),
        );
    }
    let _ = decode_pkcs8_pem(&parsed.private_key)?;
    Ok(parsed.client_email.trim().to_string())
}

pub(crate) fn parse_oauth_callback_request(
    request_line: &str,
    expected_state: &str,
) -> Result<String, String> {
    let path_and_query = request_line
        .split_whitespace()
        .nth(1)
        .ok_or_else(|| "Resposta OAuth inválida.".to_string())?;
    let fake_url = format!("http://127.0.0.1{path_and_query}");
    let parsed = Url::parse(&fake_url).map_err(|e| format!("URL de callback inválida: {e}"))?;

    let mut code = None;
    let mut state = None;
    let mut error = None;
    for (k, v) in parsed.query_pairs() {
        match k.as_ref() {
            "code" => code = Some(v.into_owned()),
            "state" => state = Some(v.into_owned()),
            "error" => error = Some(v.into_owned()),
            _ => {}
        }
    }

    if let Some(err) = error {
        return Err(format!("Autorização Google cancelada ou negada: {err}"));
    }
    if state.as_deref() != Some(expected_state) {
        return Err("Estado OAuth inválido (proteção CSRF). Tente novamente.".to_string());
    }
    code.filter(|c| !c.trim().is_empty())
        .ok_or_else(|| "Código de autorização não recebido do Google.".to_string())
}

pub(super) fn escape_drive_query_literal(value: &str) -> String {
    value.replace('\\', "\\\\").replace('\'', "\\'")
}

pub(crate) fn format_content_range(start: u64, chunk_len: usize, total: u64) -> String {
    let end = start + (chunk_len as u64).saturating_sub(1);
    format!("bytes {start}-{end}/{total}")
}

fn open_system_browser(url: &str) -> Result<(), String> {
    tauri_plugin_opener::open_url(url, None::<&str>)
        .map_err(|e| format!("Não foi possível abrir o navegador: {e}"))
}

fn fetch_access_token_blocking(
    auth_kind: CloudAuthKind,
    secret: &CloudAccountSecret,
) -> Result<String, String> {
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?;
    rt.block_on(fetch_access_token_async(auth_kind, secret))
}

pub(super) async fn fetch_access_token_async(
    auth_kind: CloudAuthKind,
    secret: &CloudAccountSecret,
) -> Result<String, String> {
    let client = build_http_client(Duration::from_secs(30))?;

    match auth_kind {
        CloudAuthKind::GoogleOAuth => {
            if secret.client_id.trim().is_empty() || secret.refresh_token.trim().is_empty() {
                return Err(
                    "Credenciais OAuth da conta Google estão incompletas. Reconecte em Ajustes > Google Drive e GitHub."
                        .to_string(),
                );
            }
            let mut form = vec![
                ("client_id", secret.client_id.trim()),
                ("refresh_token", secret.refresh_token.trim()),
                ("grant_type", "refresh_token"),
            ];
            if !secret.client_secret.trim().is_empty() {
                form.push(("client_secret", secret.client_secret.trim()));
            }
            let resp = client
                .post(GOOGLE_TOKEN_ENDPOINT)
                .form(&form)
                .send()
                .await
                .map_err(|e| format!("Erro renovando sessão Google: {}", e.without_url()))?;
            if !resp.status().is_success() {
                let status = resp.status();
                let body = resp.text().await.unwrap_or_default();
                return Err(format!(
                    "Sessão Google expirada ou revogada (HTTP {status}): {}",
                    body.chars().take(180).collect::<String>()
                ));
            }
            let parsed: TokenResponse = resp
                .json()
                .await
                .map_err(|e| format!("Resposta inválida de token Google: {e}"))?;
            Ok(parsed.access_token)
        }
        CloudAuthKind::GoogleServiceAccount => {
            let sa: ServiceAccountKeyFile = serde_json::from_str(&secret.service_account_json)
                .map_err(|e| format!("Service Account JSON inválido: {e}"))?;
            let jwt = build_service_account_jwt(&sa)?;
            let token_uri = if sa.token_uri.trim().is_empty() {
                GOOGLE_TOKEN_ENDPOINT
            } else {
                sa.token_uri.trim()
            };
            let resp = client
                .post(token_uri)
                .form(&[
                    ("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer"),
                    ("assertion", jwt.as_str()),
                ])
                .send()
                .await
                .map_err(|e| {
                    format!(
                        "Erro autenticando Service Account Google: {}",
                        e.without_url()
                    )
                })?;
            if !resp.status().is_success() {
                let status = resp.status();
                let body = resp.text().await.unwrap_or_default();
                return Err(format!(
                    "Falha autenticando Service Account (HTTP {status}): {}",
                    body.chars().take(180).collect::<String>()
                ));
            }
            let parsed: TokenResponse = resp
                .json()
                .await
                .map_err(|e| format!("Resposta inválida da Service Account: {e}"))?;
            Ok(parsed.access_token)
        }
    }
}

/// Runs the interactive Google OAuth 2.0 loopback browser flow and returns the DPAPI secret + probe info.
pub fn run_google_oauth_flow(
    client_id: &str,
    client_secret: &str,
) -> Result<(CloudAccountSecret, CloudAccountProbe), String> {
    let cid = client_id.trim();
    if cid.is_empty() {
        return Err("Informe o Google OAuth Client ID (Desktop App).".to_string());
    }

    let listener = TcpListener::bind("127.0.0.1:0")
        .map_err(|e| format!("Falha abrindo porta local para OAuth: {e}"))?;
    let port = listener
        .local_addr()
        .map_err(|e| format!("Falha obtendo porta OAuth: {e}"))?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{port}/oauth2callback");

    let (verifier, challenge) = generate_pkce_pair()?;
    let state = uuid::Uuid::new_v4().to_string();

    let mut auth_url = Url::parse(GOOGLE_AUTH_ENDPOINT)
        .map_err(|e| format!("URL OAuth inválida: {e}"))?;
    auth_url
        .query_pairs_mut()
        .append_pair("client_id", cid)
        .append_pair("redirect_uri", &redirect_uri)
        .append_pair("response_type", "code")
        .append_pair("scope", GOOGLE_DRIVE_SCOPE)
        .append_pair("access_type", "offline")
        .append_pair("prompt", "consent select_account")
        .append_pair("code_challenge", &challenge)
        .append_pair("code_challenge_method", "S256")
        .append_pair("state", &state);

    open_system_browser(auth_url.as_str())?;

    // Wait up to 3 minutes for the browser callback
    listener
        .set_nonblocking(true)
        .map_err(|e| format!("Erro configurando socket OAuth: {e}"))?;
    let deadline = std::time::Instant::now() + Duration::from_secs(180);
    let mut stream = loop {
        match listener.accept() {
            Ok((s, _)) => break s,
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                if std::time::Instant::now() >= deadline {
                    return Err(
                        "Tempo limite de 3 minutos aguardando login no Google no navegador."
                            .to_string(),
                    );
                }
                std::thread::sleep(Duration::from_millis(120));
            }
            Err(e) => return Err(format!("Erro recebendo callback OAuth: {e}")),
        }
    };

    let _ = stream.set_nonblocking(false);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let mut reader = BufReader::new(&stream);
    let mut request_line = String::new();
    reader
        .read_line(&mut request_line)
        .map_err(|e| format!("Falha lendo callback OAuth: {e}"))?;

    let code_result = parse_oauth_callback_request(&request_line, &state);
    let (status_line, body_html) = match &code_result {
        Ok(_) => (
            "HTTP/1.1 200 OK",
            "<!doctype html><html><body style='background:#050507;color:#f2f4f8;font-family:Inter,Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div style='background:#111319;border:1px solid rgba(16,185,129,0.4);padding:28px 34px;border-radius:16px;text-align:center;max-width:420px'><h2 style='margin:0 0 8px;color:#34d399'>Google Drive conectado!</h2><p style='margin:0;color:#9199a9;font-size:14px'>Você já pode fechar esta aba e voltar ao Unreal Build Studio.</p></div></body></html>",
        ),
        Err(_) => (
            "HTTP/1.1 400 Bad Request",
            "<!doctype html><html><body style='background:#050507;color:#f2f4f8;font-family:Inter,Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0'><div style='background:#111319;border:1px solid rgba(255,66,69,0.4);padding:28px 34px;border-radius:16px;text-align:center;max-width:420px'><h2 style='margin:0 0 8px;color:#ff4245'>Autorização não concluída</h2><p style='margin:0;color:#9199a9;font-size:14px'>Volte ao Unreal Build Studio e tente novamente.</p></div></body></html>",
        ),
    };
    let response = format!(
        "{status_line}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body_html}",
        body_html.len()
    );
    let _ = stream.write_all(response.as_bytes());
    let _ = stream.flush();

    let code = code_result?;

    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?;

    let refresh_token = rt.block_on(async {
        let client = build_http_client(Duration::from_secs(30))?;
        let mut form = vec![
            ("code", code.as_str()),
            ("client_id", cid),
            ("redirect_uri", redirect_uri.as_str()),
            ("grant_type", "authorization_code"),
            ("code_verifier", verifier.as_str()),
        ];
        if !client_secret.trim().is_empty() {
            form.push(("client_secret", client_secret.trim()));
        }
        let resp = client
            .post(GOOGLE_TOKEN_ENDPOINT)
            .form(&form)
            .send()
            .await
            .map_err(|e| format!("Erro trocando código OAuth com Google: {}", e.without_url()))?;
        if !resp.status().is_success() {
            let status = resp.status();
            let body = resp.text().await.unwrap_or_default();
            return Err(format!(
                "Google recusou a troca de token (HTTP {status}): {}",
                body.chars().take(180).collect::<String>()
            ));
        }
        let token_res: TokenResponse = resp
            .json()
            .await
            .map_err(|e| format!("Resposta inválida de token Google: {e}"))?;
        token_res.refresh_token.ok_or_else(|| {
            "Google não retornou refresh_token. Remova o acesso anterior na sua conta Google e reconecte."
                .to_string()
        })
    })?;

    let secret = CloudAccountSecret {
        client_id: cid.to_string(),
        client_secret: client_secret.trim().to_string(),
        refresh_token,
        service_account_json: String::new(),
    };

    let provider = GoogleDriveStorageProvider;
    let probe = provider.probe_with_kind(CloudAuthKind::GoogleOAuth, &secret)?;
    Ok((secret, probe))
}

impl GoogleDriveStorageProvider {
    pub fn probe_with_kind(
        &self,
        auth_kind: CloudAuthKind,
        secret: &CloudAccountSecret,
    ) -> Result<CloudAccountProbe, String> {
        let token = fetch_access_token_blocking(auth_kind, secret)?;
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?;

        rt.block_on(async {
            let client = build_http_client(Duration::from_secs(30))?;
            let about_resp = client
                .get(format!("{GOOGLE_DRIVE_API}/about"))
                .query(&[("fields", "user(emailAddress),storageQuota(limit,usage)")])
                .bearer_auth(&token)
                .send()
                .await
                .map_err(|e| format!("Erro consultando conta Google Drive: {}", e.without_url()))?;
            if !about_resp.status().is_success() {
                let st = about_resp.status();
                return Err(format!("Falha consultando Google Drive (HTTP {st})."));
            }
            let about: GoogleAboutResponse = about_resp
                .json()
                .await
                .map_err(|e| format!("Erro parseando metadados do Google Drive: {e}"))?;

            let drives_resp = client
                .get(format!("{GOOGLE_DRIVE_API}/drives"))
                .query(&[("pageSize", "100"), ("fields", "drives(id,name)")])
                .bearer_auth(&token)
                .send()
                .await
                .ok();
            let shared_drives_count = match drives_resp {
                Some(r) if r.status().is_success() => r
                    .json::<DrivesListResponse>()
                    .await
                    .map(|d| d.drives.len())
                    .unwrap_or(0),
                _ => 0,
            };

            let email = about
                .user
                .map(|u| u.email_address)
                .filter(|e| !e.trim().is_empty())
                .or_else(|| {
                    if auth_kind == CloudAuthKind::GoogleServiceAccount {
                        parse_service_account_email(&secret.service_account_json).ok()
                    } else {
                        None
                    }
                })
                .unwrap_or_default();

            let quota_used_bytes = about
                .storage_quota
                .as_ref()
                .and_then(|q| q.usage.as_deref())
                .and_then(|s| s.parse::<u64>().ok());
            let quota_limit_bytes = about
                .storage_quota
                .as_ref()
                .and_then(|q| q.limit.as_deref())
                .and_then(|s| s.parse::<u64>().ok());

            Ok(CloudAccountProbe {
                email,
                quota_used_bytes,
                quota_limit_bytes,
                shared_drives_count,
            })
        })
    }
}

impl CloudStorageProvider for GoogleDriveStorageProvider {
    fn kind(&self) -> CloudProviderKind {
        CloudProviderKind::GoogleDrive
    }

    fn probe_account(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
    ) -> Result<CloudAccountProbe, String> {
        self.probe_with_kind(account.auth_kind, secret)
    }

    fn open_catalog(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
        target: &CloudUploadTarget,
    ) -> Result<Box<dyn RemoteCatalog>, String> {
        Ok(Box::new(GoogleDriveCatalog::open(account, secret, target)?))
    }

    fn list_drives(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
    ) -> Result<Vec<CloudDriveRoot>, String> {
        let token = fetch_access_token_blocking(account.auth_kind, secret)?;
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?;

        rt.block_on(async {
            let client = build_http_client(Duration::from_secs(30))?;
            let resp = client
                .get(format!("{GOOGLE_DRIVE_API}/drives"))
                .query(&[("pageSize", "100"), ("fields", "drives(id,name)")])
                .bearer_auth(&token)
                .send()
                .await
                .map_err(|e| format!("Erro listando Drives Compartilhados: {}", e.without_url()))?;

            let mut out = Vec::new();
            if resp.status().is_success() {
                if let Ok(parsed) = resp.json::<DrivesListResponse>().await {
                    for d in parsed.drives {
                        out.push(CloudDriveRoot {
                            id: d.id,
                            name: d.name,
                            is_shared_drive: true,
                        });
                    }
                }
            }

            // OAuth accounts also have "My Drive" (useful when connecting the company's own Google account).
            // Service Accounts have 0 GB personal quota and can only upload into Shared Drives.
            if account.auth_kind == CloudAuthKind::GoogleOAuth {
                out.push(CloudDriveRoot {
                    id: "root".to_string(),
                    name: "Meu Drive".to_string(),
                    is_shared_drive: false,
                });
            }

            Ok(out)
        })
    }

    fn list_folders(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
        drive_id: Option<&str>,
        parent_folder_id: &str,
    ) -> Result<Vec<CloudRemoteFolder>, String> {
        let token = fetch_access_token_blocking(account.auth_kind, secret)?;
        let parent = if parent_folder_id.trim().is_empty() {
            drive_id.unwrap_or("root")
        } else {
            parent_folder_id.trim()
        };
        let safe_parent = parent.replace('\'', "\\'");
        let q = format!(
            "mimeType = 'application/vnd.google-apps.folder' and '{safe_parent}' in parents and trashed = false"
        );
        let is_shared = drive_id
            .map(|d| !d.trim().is_empty() && d != "root")
            .unwrap_or(false);

        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?;

        rt.block_on(async {
            let client = build_http_client(Duration::from_secs(30))?;
            let mut params: Vec<(&str, String)> = vec![
                ("q", q),
                ("orderBy", "name".to_string()),
                ("pageSize", "100".to_string()),
                ("supportsAllDrives", "true".to_string()),
                ("includeItemsFromAllDrives", "true".to_string()),
                ("fields", "files(id,name,driveId,webViewLink)".to_string()),
            ];
            if is_shared {
                if let Some(did) = drive_id {
                    params.push(("corpora", "drive".to_string()));
                    params.push(("driveId", did.to_string()));
                }
            }

            let resp = client
                .get(format!("{GOOGLE_DRIVE_API}/files"))
                .query(&params)
                .bearer_auth(&token)
                .send()
                .await
                .map_err(|e| format!("Erro listando pastas no Google Drive: {}", e.without_url()))?;
            if !resp.status().is_success() {
                let st = resp.status();
                let body = resp.text().await.unwrap_or_default();
                return Err(format!(
                    "Falha listando pastas no Google Drive (HTTP {st}): {}",
                    body.chars().take(160).collect::<String>()
                ));
            }
            let parsed: FilesListResponse = resp
                .json()
                .await
                .map_err(|e| format!("Erro lendo pastas do Google Drive: {e}"))?;

            Ok(parsed
                .files
                .into_iter()
                .map(|f| CloudRemoteFolder {
                    id: f.id,
                    name: f.name,
                    drive_id: f.drive_id,
                    web_view_link: f.web_view_link,
                })
                .collect())
        })
    }

    fn create_folder(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
        drive_id: Option<&str>,
        parent_folder_id: &str,
        name: &str,
    ) -> Result<CloudRemoteFolder, String> {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return Err("Informe um nome para a nova pasta.".to_string());
        }
        let token = fetch_access_token_blocking(account.auth_kind, secret)?;
        let parent = if parent_folder_id.trim().is_empty() {
            drive_id.unwrap_or("root")
        } else {
            parent_folder_id.trim()
        };

        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?;

        rt.block_on(async {
            let client = build_http_client(Duration::from_secs(30))?;
            let payload = serde_json::json!({
                "name": trimmed,
                "mimeType": "application/vnd.google-apps.folder",
                "parents": [parent],
            });
            let resp = client
                .post(format!("{GOOGLE_DRIVE_API}/files"))
                .query(&[
                    ("supportsAllDrives", "true"),
                    ("fields", "id,name,driveId,webViewLink"),
                ])
                .bearer_auth(&token)
                .json(&payload)
                .send()
                .await
                .map_err(|e| format!("Erro criando pasta no Google Drive: {}", e.without_url()))?;
            if !resp.status().is_success() {
                let st = resp.status();
                let body = resp.text().await.unwrap_or_default();
                return Err(format!(
                    "Falha criando pasta no Google Drive (HTTP {st}): {}",
                    body.chars().take(160).collect::<String>()
                ));
            }
            let item: GoogleFileItem = resp
                .json()
                .await
                .map_err(|e| format!("Erro lendo resposta ao criar pasta: {e}"))?;
            Ok(CloudRemoteFolder {
                id: item.id,
                name: item.name,
                drive_id: item.drive_id,
                web_view_link: item.web_view_link,
            })
        })
    }

    fn resolve_folder_trail(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
        drive_id: Option<&str>,
        drive_name: &str,
        folder_id: &str,
    ) -> Result<Vec<CloudFolderBreadcrumb>, String> {
        let root_id = drive_id
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("root")
            .to_string();
        let root_name = if drive_name.trim().is_empty() {
            if root_id == "root" {
                "Meu Drive".to_string()
            } else {
                "Google Drive".to_string()
            }
        } else {
            drive_name.trim().to_string()
        };
        let root_entry = CloudFolderBreadcrumb {
            id: root_id.clone(),
            name: root_name,
        };

        let target_id = folder_id.trim();
        if target_id.is_empty() || target_id == root_id || target_id == "root" {
            return Ok(vec![root_entry]);
        }

        let token = fetch_access_token_blocking(account.auth_kind, secret)?;
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?;

        rt.block_on(async {
            let client = build_http_client(Duration::from_secs(30))?;
            let mut chain: Vec<CloudFolderBreadcrumb> = Vec::new();
            let mut visited = std::collections::HashSet::new();
            let mut current = target_id.to_string();

            // Resolve real "root" folder ID for My Drive so we stop cleanly at root instead of duplicating "My Drive".
            let my_drive_root_id: Option<String> = if root_id == "root" {
                match client
                    .get(format!("{GOOGLE_DRIVE_API}/files/root"))
                    .query(&[("fields", "id")])
                    .bearer_auth(&token)
                    .send()
                    .await
                {
                    Ok(resp) if resp.status().is_success() => resp
                        .json::<serde_json::Value>()
                        .await
                        .ok()
                        .and_then(|v| v.get("id").and_then(|s| s.as_str()).map(str::to_string)),
                    _ => None,
                }
            } else {
                None
            };

            for _ in 0..20 {
                if current == root_id
                    || current == "root"
                    || my_drive_root_id.as_deref() == Some(current.as_str())
                    || !visited.insert(current.clone())
                {
                    break;
                }

                let resp = client
                    .get(format!("{GOOGLE_DRIVE_API}/files/{current}"))
                    .query(&[
                        ("supportsAllDrives", "true"),
                        ("fields", "id,name,parents"),
                    ])
                    .bearer_auth(&token)
                    .send()
                    .await
                    .map_err(|e| {
                        format!(
                            "Erro resolvendo caminho da pasta no Google Drive: {}",
                            e.without_url()
                        )
                    })?;

                if !resp.status().is_success() {
                    break;
                }
                let item: GoogleFileItem = resp
                    .json()
                    .await
                    .map_err(|e| format!("Erro lendo metadados da pasta: {e}"))?;

                let next_parent = item.parents.into_iter().next();
                chain.push(CloudFolderBreadcrumb {
                    id: item.id,
                    name: item.name,
                });

                match next_parent {
                    Some(parent) if !parent.trim().is_empty() => current = parent,
                    _ => break,
                }
            }

            chain.reverse();
            let mut full = Vec::with_capacity(chain.len() + 1);
            full.push(root_entry);
            full.extend(chain);
            Ok(full)
        })
    }

    fn ensure_folder_path(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
        target: &CloudUploadTarget,
        segments: &[String],
    ) -> Result<String, String> {
        let mut current_parent = if !target.folder_id.trim().is_empty() {
            target.folder_id.trim().to_string()
        } else if !target.drive_id.trim().is_empty() {
            target.drive_id.trim().to_string()
        } else {
            "root".to_string()
        };

        let non_empty: Vec<&str> = segments
            .iter()
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .collect();
        if non_empty.is_empty() {
            return Ok(current_parent);
        }

        let is_shared = target.is_shared_drive
            && !target.drive_id.trim().is_empty()
            && target.drive_id.trim() != "root";
        let shared_drive_id = target.drive_id.trim().to_string();

        let token = fetch_access_token_blocking(account.auth_kind, secret)?;
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?;

        rt.block_on(async {
            let client = build_http_client(Duration::from_secs(30))?;

            for seg in non_empty {
                let safe_name = escape_drive_query_literal(seg);
                let safe_parent = escape_drive_query_literal(&current_parent);
                let q = format!(
                    "mimeType = 'application/vnd.google-apps.folder' and name = '{safe_name}' and '{safe_parent}' in parents and trashed = false"
                );
                let mut params: Vec<(&str, String)> = vec![
                    ("q", q),
                    ("pageSize", "1".to_string()),
                    ("supportsAllDrives", "true".to_string()),
                    ("includeItemsFromAllDrives", "true".to_string()),
                    ("fields", "files(id,name)".to_string()),
                ];
                if is_shared {
                    params.push(("corpora", "drive".to_string()));
                    params.push(("driveId", shared_drive_id.clone()));
                }

                let find_resp = client
                    .get(format!("{GOOGLE_DRIVE_API}/files"))
                    .query(&params)
                    .bearer_auth(&token)
                    .send()
                    .await
                    .map_err(|e| {
                        format!(
                            "Erro verificando subpasta '{seg}' no Google Drive: {}",
                            e.without_url()
                        )
                    })?;
                if !find_resp.status().is_success() {
                    let st = find_resp.status();
                    let body = find_resp.text().await.unwrap_or_default();
                    return Err(format!(
                        "Falha verificando subpasta '{seg}' no Google Drive (HTTP {st}): {}",
                        body.chars().take(160).collect::<String>()
                    ));
                }
                let found: FilesListResponse = find_resp
                    .json()
                    .await
                    .map_err(|e| format!("Erro lendo busca de subpasta '{seg}': {e}"))?;

                if let Some(existing) = found.files.into_iter().next() {
                    current_parent = existing.id;
                    continue;
                }

                let payload = serde_json::json!({
                    "name": seg,
                    "mimeType": "application/vnd.google-apps.folder",
                    "parents": [&current_parent],
                });
                let create_resp = client
                    .post(format!("{GOOGLE_DRIVE_API}/files"))
                    .query(&[
                        ("supportsAllDrives", "true"),
                        ("fields", "id,name"),
                    ])
                    .bearer_auth(&token)
                    .json(&payload)
                    .send()
                    .await
                    .map_err(|e| {
                        format!(
                            "Erro criando subpasta '{seg}' no Google Drive: {}",
                            e.without_url()
                        )
                    })?;
                if !create_resp.status().is_success() {
                    let st = create_resp.status();
                    let body = create_resp.text().await.unwrap_or_default();
                    return Err(format!(
                        "Falha criando subpasta '{seg}' no Google Drive (HTTP {st}): {}",
                        body.chars().take(160).collect::<String>()
                    ));
                }
                let created: GoogleFileItem = create_resp
                    .json()
                    .await
                    .map_err(|e| format!("Erro lendo resposta ao criar subpasta '{seg}': {e}"))?;
                current_parent = created.id;
            }

            Ok(current_parent)
        })
    }

    fn upload_file(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
        target: &CloudUploadTarget,
        file: &UploadFile,
        on_progress: &mut dyn FnMut(u64, u64),
    ) -> Result<CloudUploadRecord, String> {
        let UploadFile { local_path, remote_name, replaced_id } = *file;
        let meta = std::fs::metadata(local_path)
            .map_err(|e| format!("Arquivo local não encontrado para upload: {e}"))?;
        let total_bytes = meta.len();
        if total_bytes == 0 {
            return Err("Arquivo de build está vazio (0 bytes).".to_string());
        }

        let parent_id = if !target.folder_id.trim().is_empty() {
            target.folder_id.trim()
        } else if !target.drive_id.trim().is_empty() {
            target.drive_id.trim()
        } else {
            "root"
        };

        let token = fetch_access_token_blocking(account.auth_kind, secret)?;
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?;

        rt.block_on(async {
            let client = build_http_client(Duration::from_secs(600))?;

            // 1. Initiate Resumable Upload Session
            let new_file = || {
                client.post(GOOGLE_DRIVE_UPLOAD_API).json(&serde_json::json!({
                    "name": remote_name,
                    "parents": [parent_id],
                }))
            };
            let start_session = |request: reqwest::RequestBuilder| {
                request
                    .query(&[
                        ("uploadType", "resumable"),
                        ("supportsAllDrives", "true"),
                        ("fields", "id,name,webViewLink,size"),
                    ])
                    .bearer_auth(&token)
                    .header("X-Upload-Content-Type", "application/octet-stream")
                    .header("X-Upload-Content-Length", total_bytes.to_string())
                    .send()
            };
            let describe_error = |e: reqwest::Error| {
                format!("Erro iniciando sessão de upload no Google Drive: {}", e.without_url())
            };
            let mut init_resp = match replaced_id {
                Some(id) => {
                    let request = client
                        .patch(format!("{GOOGLE_DRIVE_UPLOAD_API}/{id}"))
                        .json(&serde_json::json!({}));
                    start_session(request).await.map_err(describe_error)?
                }
                None => start_session(new_file()).await.map_err(describe_error)?,
            };
            // Someone else's file may be read-only for this account, or gone since it was found.
            if replaced_id.is_some() && matches!(init_resp.status().as_u16(), 403 | 404) {
                init_resp = start_session(new_file()).await.map_err(describe_error)?;
            }

            if !init_resp.status().is_success() {
                let st = init_resp.status();
                let body = init_resp.text().await.unwrap_or_default();
                return Err(format!(
                    "Google Drive recusou iniciar o upload (HTTP {st}): {}",
                    body.chars().take(200).collect::<String>()
                ));
            }

            let session_uri = init_resp
                .headers()
                .get("location")
                .and_then(|v| v.to_str().ok())
                .map(str::to_string)
                .ok_or_else(|| {
                    "Google Drive não retornou cabeçalho Location para upload resumível."
                        .to_string()
                })?;

            // 2. Stream file in 8 MiB chunks
            let mut file = File::open(local_path)
                .map_err(|e| format!("Erro abrindo arquivo local para upload: {e}"))?;
            let mut buffer = vec![0u8; CHUNK_SIZE_BYTES];
            let mut offset: u64 = 0;
            let mut uploaded_item: Option<GoogleFileItem> = None;

            while offset < total_bytes {
                let mut read_len = 0usize;
                while read_len < CHUNK_SIZE_BYTES {
                    let n = file
                        .read(&mut buffer[read_len..])
                        .map_err(|e| format!("Erro lendo arquivo durante upload: {e}"))?;
                    if n == 0 {
                        break;
                    }
                    read_len += n;
                }
                if read_len == 0 {
                    break;
                }

                let content_range = format_content_range(offset, read_len, total_bytes);
                let chunk_resp = client
                    .put(&session_uri)
                    .header("Content-Length", read_len.to_string())
                    .header("Content-Range", content_range)
                    .body(buffer[..read_len].to_vec())
                    .send()
                    .await
                    .map_err(|e| {
                        format!(
                            "Falha enviando bloco para Google Drive: {}",
                            e.without_url()
                        )
                    })?;

                let code = chunk_resp.status().as_u16();
                offset += read_len as u64;
                on_progress(offset.min(total_bytes), total_bytes);

                if code == 308 {
                    continue;
                } else if code == 200 || code == 201 {
                    let item: GoogleFileItem = chunk_resp
                        .json()
                        .await
                        .map_err(|e| format!("Erro lendo metadados do arquivo enviado: {e}"))?;
                    uploaded_item = Some(item);
                    break;
                } else {
                    let body = chunk_resp.text().await.unwrap_or_default();
                    return Err(format!(
                        "Upload interrompido pelo Google Drive (HTTP {code}): {}",
                        body.chars().take(200).collect::<String>()
                    ));
                }
            }

            let item = uploaded_item.ok_or_else(|| {
                "Upload terminou sem confirmação final do Google Drive.".to_string()
            })?;

            // 3. Optionally enable link sharing ("Anyone with the link can view")
            if target.share_anyone_with_link {
                let _ = client
                    .post(format!("{GOOGLE_DRIVE_API}/files/{}/permissions", item.id))
                    .query(&[("supportsAllDrives", "true")])
                    .bearer_auth(&token)
                    .json(&serde_json::json!({
                        "role": "reader",
                        "type": "anyone",
                    }))
                    .send()
                    .await;
            }

            let web_view_link = item
                .web_view_link
                .filter(|u| !u.trim().is_empty())
                .unwrap_or_else(|| format!("https://drive.google.com/file/d/{}/view", item.id));

            let size_bytes = item
                .size
                .as_deref()
                .and_then(|s| s.parse::<u64>().ok())
                .unwrap_or(total_bytes);

            Ok(CloudUploadRecord {
                provider: CloudProviderKind::GoogleDrive,
                account_label: account.label.clone(),
                drive_name: if target.drive_name.trim().is_empty() {
                    "Google Drive".to_string()
                } else {
                    target.drive_name.clone()
                },
                is_shared_drive: target.is_shared_drive,
                file_id: item.id,
                file_name: item.name,
                web_view_link,
                size_bytes,
            })
        })
    }

    fn download_file(
        &self,
        account: &CloudAccount,
        secret: &CloudAccountSecret,
        file_id: &str,
        local_path: &Path,
        on_progress: &mut dyn FnMut(u64, u64),
        is_cancelled: &dyn Fn() -> bool,
    ) -> Result<(), String> {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?;

        rt.block_on(async {
            let client = build_http_client(Duration::from_secs(600))?;
            let url = format!("{GOOGLE_DRIVE_API}/files/{file_id}");
            let mut token = fetch_access_token_async(account.auth_kind, secret).await?;

            let meta = client
                .get(&url)
                .query(&[("supportsAllDrives", "true"), ("fields", "id,name,size")])
                .bearer_auth(&token)
                .send()
                .await
                .map_err(|e| format!("Erro consultando a build no Google Drive: {}", e.without_url()))?;
            if !meta.status().is_success() {
                return Err(format!(
                    "Build não encontrada no Google Drive (HTTP {}). Ela pode ter sido apagada ou a conta não tem acesso.",
                    meta.status()
                ));
            }
            let item: GoogleFileItem = meta
                .json()
                .await
                .map_err(|e| format!("Erro lendo os dados da build no Google Drive: {}", e.without_url()))?;
            let total_bytes = item
                .size
                .as_deref()
                .and_then(|size| size.parse::<u64>().ok())
                .filter(|size| *size > 0)
                .ok_or_else(|| format!("{} está vazio no Google Drive.", item.name))?;

            let mut file = File::create(local_path)
                .map_err(|e| format!("Erro criando {}: {e}", local_path.display()))?;
            let mut offset = 0u64;
            let mut failures = 0u32;
            while offset < total_bytes {
                let end = (offset + DOWNLOAD_RANGE_BYTES).min(total_bytes) - 1;
                let started_at = offset;
                let result = download_range(
                    &client,
                    &url,
                    &token,
                    (offset, end),
                    &mut |bytes| {
                        file.write_all(bytes)
                            .map_err(|e| DownloadError::Fatal(format!("Erro gravando {}: {e}", local_path.display())))?;
                        offset += bytes.len() as u64;
                        on_progress(offset, total_bytes);
                        if is_cancelled() {
                            return Err(DownloadError::Fatal("Execução cancelada pelo usuário.".to_string()));
                        }
                        Ok(())
                    },
                )
                .await;
                if offset > started_at {
                    failures = 0;
                }
                match result {
                    Ok(()) => continue,
                    Err(DownloadError::Fatal(message)) => return Err(message),
                    Err(DownloadError::ExpiredToken) if failures < DOWNLOAD_ATTEMPTS => {
                        token = fetch_access_token_async(account.auth_kind, secret).await?;
                    }
                    Err(DownloadError::Retry(_)) if failures < DOWNLOAD_ATTEMPTS => {
                        tokio::time::sleep(Duration::from_secs(1 << failures)).await;
                    }
                    Err(DownloadError::ExpiredToken) => {
                        return Err("O Google Drive recusou a sessão durante o download.".to_string());
                    }
                    Err(DownloadError::Retry(message)) => {
                        return Err(format!("Download do Google Drive interrompido: {message}"));
                    }
                }
                failures += 1;
            }
            Ok(())
        })
    }
}

enum DownloadError {
    Retry(String),
    ExpiredToken,
    Fatal(String),
}

/// Reads one byte range, handing over what arrives so an interrupted range resumes from where it stopped.
async fn download_range(
    client: &reqwest::Client,
    url: &str,
    token: &str,
    (start, end): (u64, u64),
    on_bytes: &mut dyn FnMut(&[u8]) -> Result<(), DownloadError>,
) -> Result<(), DownloadError> {
    let mut resp = client
        .get(url)
        .query(&[("supportsAllDrives", "true"), ("alt", "media")])
        .bearer_auth(token)
        .header("Range", format!("bytes={start}-{end}"))
        .send()
        .await
        .map_err(|e| DownloadError::Retry(e.without_url().to_string()))?;

    match resp.status().as_u16() {
        206 => {}
        200 if start == 0 => {}
        401 => return Err(DownloadError::ExpiredToken),
        code @ (408 | 429 | 500..=599) => return Err(DownloadError::Retry(format!("HTTP {code}"))),
        code => {
            let body = resp.text().await.unwrap_or_default();
            return Err(DownloadError::Fatal(format!(
                "Google Drive recusou o download (HTTP {code}): {}",
                body.chars().take(200).collect::<String>()
            )));
        }
    }

    while let Some(bytes) = resp
        .chunk()
        .await
        .map_err(|e| DownloadError::Retry(e.without_url().to_string()))?
    {
        on_bytes(&bytes)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_s256_challenge_matches_rfc7636_vector() {
        // RFC 7636 Appendix B test vector
        let verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
        let expected = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
        assert_eq!(compute_pkce_s256_challenge(verifier), expected);
    }

    #[test]
    fn content_range_formatting_handles_chunk_boundaries() {
        assert_eq!(
            format_content_range(0, 8_388_608, 20_000_000),
            "bytes 0-8388607/20000000"
        );
        assert_eq!(
            format_content_range(16_777_216, 3_222_784, 20_000_000),
            "bytes 16777216-19999999/20000000"
        );
    }

    #[test]
    fn oauth_callback_parser_validates_state_and_extracts_code() {
        let ok = parse_oauth_callback_request(
            "GET /oauth2callback?state=abc-123&code=4/0AX4XfWh HTTP/1.1",
            "abc-123",
        )
        .unwrap();
        assert_eq!(ok, "4/0AX4XfWh");

        let bad_state = parse_oauth_callback_request(
            "GET /oauth2callback?state=wrong&code=123 HTTP/1.1",
            "abc-123",
        );
        assert!(bad_state.is_err());

        let denied = parse_oauth_callback_request(
            "GET /oauth2callback?error=access_denied&state=abc-123 HTTP/1.1",
            "abc-123",
        );
        assert!(denied.is_err());
    }

    #[test]
    fn pem_decoder_strips_headers_and_whitespace() {
        let pem = "-----BEGIN PRIVATE KEY-----\nSGVsbG8gV29ybGQ=\n-----END PRIVATE KEY-----\n";
        let bytes = decode_pkcs8_pem(pem).unwrap();
        assert_eq!(bytes, b"Hello World");
    }
}
