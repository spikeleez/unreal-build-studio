use super::{ClientConfigFormat, ClientConfigState, LaunchSpec};

/// Codex keeps MCP servers as `[mcp_servers.<name>]` tables in config.toml. Only that table is
/// rewritten, so the rest of the file (comments included) stays byte for byte.
pub(super) struct TomlServersFormat {
    pub(super) table_prefix: &'static str,
}

impl TomlServersFormat {
    fn header_names(&self, server_name: &str) -> [String; 2] {
        [
            format!("[{}.{server_name}]", self.table_prefix),
            format!("[{}.\"{server_name}\"]", self.table_prefix),
        ]
    }

    fn render_table(&self, server_name: &str, launch: &LaunchSpec) -> Vec<String> {
        let args: Vec<String> = launch.args.iter().map(|a| toml_string(a)).collect();
        vec![
            format!("[{}.{server_name}]", self.table_prefix),
            format!("command = {}", toml_string(&launch.command)),
            format!("args = [{}]", args.join(", ")),
        ]
    }

    /// Line range of the server table: its header up to the next table header, without trailing blank lines.
    fn table_range(&self, lines: &[&str], server_name: &str) -> Option<(usize, usize)> {
        let headers = self.header_names(server_name);
        let start = lines
            .iter()
            .position(|line| headers.iter().any(|h| line.trim() == h))?;
        let mut end = lines[start + 1..]
            .iter()
            .position(|line| line.trim_start().starts_with('['))
            .map(|offset| start + 1 + offset)
            .unwrap_or(lines.len());
        while end > start + 1 && lines[end - 1].trim().is_empty() {
            end -= 1;
        }
        Some((start, end))
    }
}

/// JSON string escaping is a valid TOML basic string for the paths and flags written here.
fn toml_string(value: &str) -> String {
    serde_json::Value::String(value.to_string()).to_string()
}

fn key_value<'a>(lines: &[&'a str], key: &str) -> Option<&'a str> {
    lines.iter().find_map(|line| {
        let (name, value) = line.split_once('=')?;
        (name.trim() == key).then(|| value.trim())
    })
}

fn parse_toml_string(raw: &str) -> Option<String> {
    let raw = raw.trim();
    if raw.len() >= 2 && raw.starts_with('\'') && raw.ends_with('\'') {
        return Some(raw[1..raw.len() - 1].to_string());
    }
    if raw.starts_with('"') {
        return serde_json::from_str::<String>(raw).ok();
    }
    None
}

fn parse_toml_string_array(raw: &str) -> Option<Vec<String>> {
    let inner = raw.trim().strip_prefix('[')?.strip_suffix(']')?;
    inner
        .split(',')
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(parse_toml_string)
        .collect()
}

impl ClientConfigFormat for TomlServersFormat {
    fn state(
        &self,
        text: &str,
        server_name: &str,
        launch: &LaunchSpec,
    ) -> Result<ClientConfigState, String> {
        let lines: Vec<&str> = text.lines().collect();
        let Some((start, end)) = self.table_range(&lines, server_name) else {
            return Ok(ClientConfigState::Missing);
        };
        let body = &lines[start + 1..end];
        let command = key_value(body, "command").and_then(parse_toml_string);
        let args = key_value(body, "args").and_then(parse_toml_string_array);
        let command_matches = command.is_some_and(|c| c.eq_ignore_ascii_case(&launch.command));
        Ok(if command_matches && args.as_ref() == Some(&launch.args) {
            ClientConfigState::Configured
        } else {
            ClientConfigState::Outdated
        })
    }

    fn apply(&self, text: &str, server_name: &str, launch: &LaunchSpec) -> Result<String, String> {
        let line_ending = if text.contains("\r\n") { "\r\n" } else { "\n" };
        let lines: Vec<&str> = text.lines().collect();
        let table = self.render_table(server_name, launch);
        let mut out: Vec<String> = Vec::with_capacity(lines.len() + table.len() + 1);
        match self.table_range(&lines, server_name) {
            Some((start, end)) => {
                out.extend(lines[..start].iter().map(|l| l.to_string()));
                out.extend(table);
                out.extend(lines[end..].iter().map(|l| l.to_string()));
            }
            None => {
                out.extend(lines.iter().map(|l| l.to_string()));
                while out.last().is_some_and(|l| l.trim().is_empty()) {
                    out.pop();
                }
                if !out.is_empty() {
                    out.push(String::new());
                }
                out.extend(table);
            }
        }
        let mut rendered = out.join(line_ending);
        rendered.push_str(line_ending);
        Ok(rendered)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const CODEX: TomlServersFormat = TomlServersFormat {
        table_prefix: "mcp_servers",
    };

    fn launch(command: &str) -> LaunchSpec {
        LaunchSpec {
            command: command.to_string(),
            args: vec!["--mcp".to_string()],
        }
    }

    #[test]
    fn appends_table_and_keeps_the_rest_of_the_file() {
        let text = "model = \"o3\"\n# keep me\n\n[mcp_servers.other]\ncommand = \"x\"\n";
        let ubs = launch("C:\\UBS\\ubs.exe");
        assert_eq!(
            CODEX.state(text, "ubs", &ubs).unwrap(),
            ClientConfigState::Missing
        );
        let written = CODEX.apply(text, "ubs", &ubs).unwrap();
        assert_eq!(
            written,
            "model = \"o3\"\n# keep me\n\n[mcp_servers.other]\ncommand = \"x\"\n\n[mcp_servers.ubs]\ncommand = \"C:\\\\UBS\\\\ubs.exe\"\nargs = [\"--mcp\"]\n"
        );
        assert_eq!(
            CODEX.state(&written, "ubs", &ubs).unwrap(),
            ClientConfigState::Configured
        );
    }

    #[test]
    fn replaces_only_the_server_table() {
        let text = "[mcp_servers.\"ubs\"]\r\ncommand = 'C:\\Old\\ubs.exe'\r\nargs = ['--mcp']\r\n\r\n[profiles.fast]\r\nmodel = \"x\"\r\n";
        let ubs = launch("C:\\New\\ubs.exe");
        assert_eq!(
            CODEX.state(text, "ubs", &ubs).unwrap(),
            ClientConfigState::Outdated
        );
        let written = CODEX.apply(text, "ubs", &ubs).unwrap();
        assert_eq!(
            written,
            "[mcp_servers.ubs]\r\ncommand = \"C:\\\\New\\\\ubs.exe\"\r\nargs = [\"--mcp\"]\r\n\r\n[profiles.fast]\r\nmodel = \"x\"\r\n"
        );
    }

    #[test]
    fn literal_strings_written_by_hand_count_as_configured() {
        let text = "[mcp_servers.ubs]\ncommand = 'C:\\UBS\\ubs.exe'\nargs = ['--mcp']\n";
        let ubs = launch("C:\\UBS\\ubs.exe");
        assert_eq!(
            CODEX.state(text, "ubs", &ubs).unwrap(),
            ClientConfigState::Configured
        );
    }

    #[test]
    fn empty_file_gets_only_the_table() {
        let written = CODEX.apply("", "ubs", &launch("ubs.exe")).unwrap();
        assert_eq!(
            written,
            "[mcp_servers.ubs]\ncommand = \"ubs.exe\"\nargs = [\"--mcp\"]\n"
        );
    }
}
