use super::{ClientConfigFormat, ClientConfigState, LaunchSpec};
use serde_json::{json, Map, Value};

/// Clients that keep MCP servers in a JSON object keyed by server name.
pub(super) struct JsonServersFormat {
    pub(super) servers_key: &'static str,
    pub(super) stdio_type: bool,
}

impl JsonServersFormat {
    fn parse(text: &str) -> Result<Map<String, Value>, String> {
        let trimmed = text.trim_start_matches('\u{feff}').trim();
        if trimmed.is_empty() {
            return Ok(Map::new());
        }
        match serde_json::from_str::<Value>(trimmed) {
            Ok(Value::Object(root)) => Ok(root),
            Ok(_) => Err("o arquivo não é um objeto JSON".to_string()),
            Err(e) => Err(format!(
                "o arquivo não é JSON puro ({e}); comentários e vírgulas sobrando não são suportados"
            )),
        }
    }

    fn entry_matches(&self, entry: &Value, launch: &LaunchSpec) -> bool {
        let command_matches = entry
            .get("command")
            .and_then(Value::as_str)
            .is_some_and(|command| command.eq_ignore_ascii_case(&launch.command));
        let args_match = entry.get("args") == Some(&json!(launch.args));
        command_matches && args_match
    }
}

impl ClientConfigFormat for JsonServersFormat {
    fn state(
        &self,
        text: &str,
        server_name: &str,
        launch: &LaunchSpec,
    ) -> Result<ClientConfigState, String> {
        let root = Self::parse(text)?;
        let entry = root
            .get(self.servers_key)
            .and_then(|servers| servers.get(server_name));
        Ok(match entry {
            None => ClientConfigState::Missing,
            Some(entry) if self.entry_matches(entry, launch) => ClientConfigState::Configured,
            Some(_) => ClientConfigState::Outdated,
        })
    }

    fn apply(&self, text: &str, server_name: &str, launch: &LaunchSpec) -> Result<String, String> {
        let mut root = Self::parse(text)?;
        let servers = root
            .entry(self.servers_key)
            .or_insert_with(|| Value::Object(Map::new()));
        let Value::Object(servers) = servers else {
            return Err(format!("\"{}\" não é um objeto JSON", self.servers_key));
        };
        let entry = servers
            .entry(server_name)
            .or_insert_with(|| Value::Object(Map::new()));
        if !entry.is_object() {
            *entry = Value::Object(Map::new());
        }
        if let Value::Object(entry) = entry {
            if self.stdio_type {
                entry.insert("type".to_string(), json!("stdio"));
            }
            entry.insert("command".to_string(), json!(launch.command));
            entry.insert("args".to_string(), json!(launch.args));
        }
        let rendered = serde_json::to_string_pretty(&Value::Object(root))
            .map_err(|e| format!("Erro serializando configuração: {e}"))?;
        Ok(format!("{rendered}\n"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn launch() -> LaunchSpec {
        LaunchSpec {
            command: "C:\\Apps\\UBS\\ubs.exe".to_string(),
            args: vec!["--mcp".to_string()],
        }
    }

    const MCP_SERVERS: JsonServersFormat = JsonServersFormat {
        servers_key: "mcpServers",
        stdio_type: false,
    };

    #[test]
    fn adds_entry_and_keeps_other_settings_in_order() {
        let text = "{\n  \"theme\": \"dark\",\n  \"mcpServers\": { \"other\": { \"command\": \"x\" } },\n  \"zoom\": 1\n}";
        assert_eq!(
            MCP_SERVERS.state(text, "ubs", &launch()).unwrap(),
            ClientConfigState::Missing
        );
        let written = MCP_SERVERS.apply(text, "ubs", &launch()).unwrap();
        let value: Value = serde_json::from_str(&written).unwrap();
        let keys: Vec<&String> = value.as_object().unwrap().keys().collect();
        assert_eq!(keys, vec!["theme", "mcpServers", "zoom"]);
        assert_eq!(value["mcpServers"]["other"]["command"], "x");
        assert_eq!(value["mcpServers"]["ubs"]["args"], json!(["--mcp"]));
        assert_eq!(
            MCP_SERVERS.state(&written, "ubs", &launch()).unwrap(),
            ClientConfigState::Configured
        );
    }

    #[test]
    fn updates_moved_executable_and_keeps_extra_entry_fields() {
        let text = r#"{"mcpServers":{"ubs":{"command":"C:\\Old\\ubs.exe","args":["--mcp"],"env":{"A":"1"}}}}"#;
        assert_eq!(
            MCP_SERVERS.state(text, "ubs", &launch()).unwrap(),
            ClientConfigState::Outdated
        );
        let written = MCP_SERVERS.apply(text, "ubs", &launch()).unwrap();
        let value: Value = serde_json::from_str(&written).unwrap();
        assert_eq!(
            value["mcpServers"]["ubs"]["command"],
            "C:\\Apps\\UBS\\ubs.exe"
        );
        assert_eq!(value["mcpServers"]["ubs"]["env"]["A"], "1");
    }

    #[test]
    fn creates_vscode_style_file_and_rejects_jsonc() {
        let vscode = JsonServersFormat {
            servers_key: "servers",
            stdio_type: true,
        };
        let written = vscode.apply("", "ubs", &launch()).unwrap();
        let value: Value = serde_json::from_str(&written).unwrap();
        assert_eq!(value["servers"]["ubs"]["type"], "stdio");
        assert!(vscode.apply("{ // comment\n}", "ubs", &launch()).is_err());
        assert!(vscode.state("[1]", "ubs", &launch()).is_err());
    }
}
