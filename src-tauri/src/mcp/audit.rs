use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs::{self, OpenOptions};
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};

const AUDIT_FILE_NAME: &str = "mcp-audit.jsonl";
const ROTATED_FILE_NAME: &str = "mcp-audit.1.jsonl";
const MAX_AUDIT_BYTES: u64 = 2 * 1024 * 1024;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct AuditEntry {
    pub(crate) at: String,
    pub(crate) client: String,
    pub(crate) tool: String,
    pub(crate) arguments: Value,
    pub(crate) ok: bool,
    pub(crate) duration_ms: u64,
    #[serde(default)]
    pub(crate) error: Option<String>,
}

/// Append-only JSONL record of every MCP tool call, rotated at a fixed size.
#[derive(Clone)]
pub(crate) struct AuditLog {
    path: PathBuf,
    write_lock: Arc<Mutex<()>>,
}

impl AuditLog {
    pub(crate) fn new(data_dir: &std::path::Path) -> Self {
        Self {
            path: data_dir.join(AUDIT_FILE_NAME),
            write_lock: Arc::new(Mutex::new(())),
        }
    }

    pub(crate) fn path(&self) -> &std::path::Path {
        &self.path
    }

    pub(crate) fn append(&self, entry: &AuditEntry) -> Result<(), String> {
        let line = serde_json::to_string(entry)
            .map_err(|e| format!("Erro serializando auditoria: {e}"))?;
        let _guard = self.write_lock.lock().unwrap_or_else(|p| p.into_inner());
        self.rotate_if_needed();
        let mut file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(&self.path)
            .map_err(|e| format!("Erro abrindo log de auditoria MCP: {e}"))?;
        writeln!(file, "{line}").map_err(|e| format!("Erro gravando log de auditoria MCP: {e}"))
    }

    pub(crate) fn recent(&self, limit: usize) -> Result<Vec<AuditEntry>, String> {
        let file = match fs::File::open(&self.path) {
            Ok(file) => file,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(e) => return Err(format!("Erro lendo log de auditoria MCP: {e}")),
        };
        let mut entries: Vec<AuditEntry> = BufReader::new(file)
            .lines()
            .map_while(Result::ok)
            .filter_map(|line| serde_json::from_str(&line).ok())
            .collect();
        let skip = entries.len().saturating_sub(limit);
        entries.drain(..skip);
        entries.reverse();
        Ok(entries)
    }

    fn rotate_if_needed(&self) {
        let too_big = fs::metadata(&self.path)
            .map(|m| m.len() >= MAX_AUDIT_BYTES)
            .unwrap_or(false);
        if too_big {
            let _ = fs::rename(&self.path, self.path.with_file_name(ROTATED_FILE_NAME));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn entry(tool: &str) -> AuditEntry {
        AuditEntry {
            at: "2026-12-10T00:00:00Z".to_string(),
            client: "test".to_string(),
            tool: tool.to_string(),
            arguments: json!({ "profileId": "p1" }),
            ok: true,
            duration_ms: 3,
            error: None,
        }
    }

    #[test]
    fn recent_returns_newest_first_and_honors_limit() {
        let dir = std::env::temp_dir().join(format!("ubs_mcp_audit_{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let log = AuditLog::new(&dir);
        assert!(log.recent(10).unwrap().is_empty());

        for tool in ["a", "b", "c"] {
            log.append(&entry(tool)).unwrap();
        }
        let recent = log.recent(2).unwrap();
        assert_eq!(recent.len(), 2);
        assert_eq!(recent[0].tool, "c");
        assert_eq!(recent[1].tool, "b");
        let _ = fs::remove_dir_all(&dir);
    }
}
