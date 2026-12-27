use super::catalog::{RemoteCatalog, RemoteEntry};
use super::google_drive::{escape_drive_query_literal, fetch_access_token_async, GOOGLE_DRIVE_API};
use crate::http_client::build_http_client;
use crate::models::{CloudAccount, CloudAccountSecret, CloudUploadTarget};
use reqwest::{Client, RequestBuilder};
use serde::de::DeserializeOwned;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::time::Duration;
use tokio::runtime::Runtime;

/// A build waits for these calls to start, so a dead connection has to be noticed quickly.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(12);
const FOLDER_MIME: &str = "application/vnd.google-apps.folder";
const ENTRY_FIELDS: &str = "id,name,parents,mimeType,size,createdTime,modifiedTime,webViewLink,properties";
const PARENTS_PER_QUERY: usize = 40;
const PAGE_SIZE: &str = "1000";
const MAX_PAGES: usize = 3;
const ERROR_BODY_CHARS: usize = 160;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DriveFile {
    id: String,
    #[serde(default)]
    name: String,
    #[serde(default)]
    parents: Vec<String>,
    #[serde(default)]
    mime_type: String,
    #[serde(default)]
    size: Option<String>,
    #[serde(default)]
    created_time: String,
    #[serde(default)]
    modified_time: String,
    #[serde(default)]
    web_view_link: String,
    #[serde(default)]
    properties: BTreeMap<String, String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DriveFilePage {
    #[serde(default)]
    files: Vec<DriveFile>,
    #[serde(default)]
    next_page_token: Option<String>,
}

impl From<DriveFile> for RemoteEntry {
    fn from(file: DriveFile) -> Self {
        Self {
            is_folder: file.mime_type == FOLDER_MIME,
            size_bytes: file.size.and_then(|size| size.parse().ok()).unwrap_or(0),
            parent_id: file.parents.into_iter().next().unwrap_or_default(),
            id: file.id,
            name: file.name,
            created_at: file.created_time,
            modified_at: file.modified_time,
            web_view_link: file.web_view_link,
            properties: file.properties,
        }
    }
}

/// One signed-in session: listing a drive takes several calls and the token serves them all.
pub struct GoogleDriveCatalog {
    runtime: Runtime,
    client: Client,
    token: String,
    api: String,
    shared_drive_id: Option<String>,
}

impl GoogleDriveCatalog {
    pub fn open(
        account: &CloudAccount,
        secret: &CloudAccountSecret,
        target: &CloudUploadTarget,
    ) -> Result<Self, String> {
        let runtime = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?;
        let token = runtime.block_on(async {
            tokio::time::timeout(REQUEST_TIMEOUT, fetch_access_token_async(account.auth_kind, secret))
                .await
                .map_err(|_| "O Google Drive não respondeu a tempo.".to_string())?
        })?;
        let drive_id = target.drive_id.trim();
        let is_shared = target.is_shared_drive && !drive_id.is_empty() && drive_id != "root";
        Ok(Self {
            runtime,
            client: build_http_client(REQUEST_TIMEOUT)?,
            token,
            api: GOOGLE_DRIVE_API.to_string(),
            shared_drive_id: is_shared.then(|| drive_id.to_string()),
        })
    }

    fn send<T: DeserializeOwned>(&self, request: RequestBuilder, action: &str) -> Result<T, String> {
        self.runtime.block_on(async {
            let response = request
                .bearer_auth(&self.token)
                .send()
                .await
                .map_err(|e| format!("Sem resposta do Google Drive ao {action}: {}", e.without_url()))?;
            let status = response.status();
            if !status.is_success() {
                let body = response.text().await.unwrap_or_default();
                return Err(format!(
                    "O Google Drive recusou {action} (HTTP {status}): {}",
                    body.chars().take(ERROR_BODY_CHARS).collect::<String>()
                ));
            }
            response
                .json()
                .await
                .map_err(|e| format!("Resposta inválida do Google Drive ao {action}: {}", e.without_url()))
        })
    }

    fn list(&self, query: &str) -> Result<Vec<RemoteEntry>, String> {
        let mut entries = Vec::new();
        let mut page_token: Option<String> = None;
        for _ in 0..MAX_PAGES {
            let mut params = vec![
                ("q", query.to_string()),
                ("orderBy", "modifiedTime desc".to_string()),
                ("pageSize", PAGE_SIZE.to_string()),
                ("supportsAllDrives", "true".to_string()),
                ("includeItemsFromAllDrives", "true".to_string()),
                ("fields", format!("nextPageToken,files({ENTRY_FIELDS})")),
            ];
            if let Some(drive_id) = &self.shared_drive_id {
                params.push(("corpora", "drive".to_string()));
                params.push(("driveId", drive_id.clone()));
            }
            if let Some(token) = page_token.take() {
                params.push(("pageToken", token));
            }
            let request = self.client.get(format!("{}/files", self.api)).query(&params);
            let page: DriveFilePage = self.send(request, "listar as builds")?;
            entries.extend(page.files.into_iter().map(RemoteEntry::from));
            page_token = page.next_page_token.filter(|token| !token.is_empty());
            if page_token.is_none() {
                break;
            }
        }
        Ok(entries)
    }

    fn create(&self, metadata: serde_json::Value, action: &str) -> Result<RemoteEntry, String> {
        let request = self
            .client
            .post(format!("{}/files", self.api))
            .query(&[("supportsAllDrives", "true"), ("fields", ENTRY_FIELDS)])
            .json(&metadata);
        self.send::<DriveFile>(request, action).map(RemoteEntry::from)
    }

    fn patch(&self, id: &str, metadata: serde_json::Value, action: &str) -> Result<(), String> {
        let request = self
            .client
            .patch(format!("{}/files/{id}", self.api))
            .query(&[("supportsAllDrives", "true"), ("fields", "id")])
            .json(&metadata);
        self.send::<DriveFile>(request, action).map(|_| ())
    }
}

impl RemoteCatalog for GoogleDriveCatalog {
    fn children(&self, parent_ids: &[String]) -> Result<Vec<RemoteEntry>, String> {
        let mut entries = Vec::new();
        for parents in parent_ids.chunks(PARENTS_PER_QUERY) {
            let any_parent = parents
                .iter()
                .map(|id| format!("'{}' in parents", escape_drive_query_literal(id)))
                .collect::<Vec<String>>()
                .join(" or ");
            entries.extend(self.list(&format!("({any_parent}) and trashed = false"))?);
        }
        Ok(entries)
    }

    fn create_folder(&self, parent_id: &str, name: &str) -> Result<RemoteEntry, String> {
        self.create(
            serde_json::json!({ "name": name, "mimeType": FOLDER_MIME, "parents": [parent_id] }),
            "criar a pasta de versões",
        )
    }

    fn create_record(
        &self,
        parent_id: &str,
        name: &str,
        properties: &BTreeMap<String, String>,
    ) -> Result<RemoteEntry, String> {
        self.create(
            serde_json::json!({ "name": name, "parents": [parent_id], "properties": properties }),
            "registrar a versão",
        )
    }

    fn update_record(&self, id: &str, properties: &BTreeMap<String, String>) -> Result<(), String> {
        self.patch(id, serde_json::json!({ "properties": properties }), "atualizar o registro da versão")
    }

    fn trash(&self, id: &str) -> Result<(), String> {
        self.patch(id, serde_json::json!({ "trashed": true }), "remover o registro da versão")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;
    use std::sync::mpsc;

    /// Answers one canned response per request and hands back the requests as they arrived.
    fn serve(responses: Vec<(u16, &'static str)>) -> (String, mpsc::Receiver<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let api = format!("http://{}", listener.local_addr().unwrap());
        let (sender, requests) = mpsc::channel();
        std::thread::spawn(move || {
            for (status, body) in responses {
                let (mut stream, _) = listener.accept().unwrap();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut request = String::new();
                let mut content_length = 0usize;
                loop {
                    let mut line = String::new();
                    reader.read_line(&mut line).unwrap();
                    if let Some(length) = line.to_ascii_lowercase().strip_prefix("content-length:") {
                        content_length = length.trim().parse().unwrap();
                    }
                    if line.trim().is_empty() {
                        break;
                    }
                    request.push_str(&line);
                }
                let mut content = vec![0u8; content_length];
                reader.read_exact(&mut content).unwrap();
                request.push_str(&String::from_utf8(content).unwrap());
                sender.send(request).unwrap();
                write!(
                    stream,
                    "HTTP/1.1 {status} X\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                    body.len()
                )
                .unwrap();
            }
        });
        (api, requests)
    }

    fn catalog(api: String, shared_drive_id: Option<&str>) -> GoogleDriveCatalog {
        GoogleDriveCatalog {
            runtime: tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap(),
            client: reqwest::Client::builder().no_proxy().timeout(Duration::from_secs(5)).build().unwrap(),
            token: "token-123".to_string(),
            api,
            shared_drive_id: shared_drive_id.map(str::to_string),
        }
    }

    #[test]
    fn listing_follows_pages_and_reads_properties() {
        let (api, requests) = serve(vec![
            (200, r#"{"nextPageToken":"p2","files":[{"id":"f1","name":"Folder","mimeType":"application/vnd.google-apps.folder","parents":["root-id"]}]}"#),
            (200, r#"{"files":[{"id":"z1","name":"Egg.zip","mimeType":"application/zip","size":"42","parents":["f1"],"createdTime":"2026-12-26T10:00:00.000Z","properties":{"status":"built"}}]}"#),
        ]);
        let entries = catalog(api, Some("drive-1")).children(&["root-id".to_string(), "o'x".to_string()]).unwrap();

        assert!(entries[0].is_folder);
        assert_eq!((entries[1].size_bytes, entries[1].parent_id.as_str()), (42, "f1"));
        assert_eq!(entries[1].properties["status"], "built");

        let first = requests.recv().unwrap();
        assert!(first.starts_with("GET /files?"), "{first}");
        assert!(first.contains("driveId=drive-1") && first.contains("corpora=drive"), "{first}");
        assert!(first.contains("%27root-id%27+in+parents+or+%27o%5C%27x%27+in+parents"), "{first}");
        assert!(first.to_ascii_lowercase().contains("authorization: bearer token-123"), "{first}");
        assert!(requests.recv().unwrap().contains("pageToken=p2"));
    }

    #[test]
    fn records_are_created_updated_and_trashed_as_metadata() {
        let (api, requests) = serve(vec![
            (200, r#"{"id":"r1","name":"0.1.0.23","createdTime":"2026-12-27T05:00:00.000Z","properties":{"status":"building"}}"#),
            (200, r#"{"id":"r1"}"#),
            (403, r#"{"error":{"message":"insufficient permissions"}}"#),
        ]);
        let catalog = catalog(api, None);
        let properties = BTreeMap::from([("status".to_string(), "building".to_string())]);

        let created = catalog.create_record("folder-1", "0.1.0.23", &properties).unwrap();
        assert_eq!((created.id.as_str(), created.created_at.as_str()), ("r1", "2026-12-27T05:00:00.000Z"));
        catalog.update_record("r1", &properties).unwrap();
        let refused = catalog.trash("r1").unwrap_err();
        assert!(refused.contains("403") && refused.contains("insufficient permissions"), "{refused}");

        let create = requests.recv().unwrap();
        assert!(create.starts_with("POST /files?"), "{create}");
        assert!(create.contains(r#""parents":["folder-1"]"#) && create.contains(r#""status":"building""#), "{create}");
        assert!(requests.recv().unwrap().starts_with("PATCH /files/r1?"));
        assert!(requests.recv().unwrap().contains(r#""trashed":true"#));
    }

    #[test]
    fn an_unreachable_drive_is_an_error_without_the_address() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let api = format!("http://{}", listener.local_addr().unwrap());
        drop(listener);
        let err = catalog(api, None).children(&["root-id".to_string()]).unwrap_err();
        assert!(err.contains("Sem resposta do Google Drive") && !err.contains("root-id"), "{err}");
    }
}
