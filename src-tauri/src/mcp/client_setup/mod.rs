mod json_config;
mod toml_config;

use crate::storage::write_atomic;
use json_config::JsonServersFormat;
use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
use toml_config::TomlServersFormat;

pub(crate) const MCP_SERVER_NAME: &str = "unreal-build-studio";
const BACKUP_SUFFIX: &str = "ubs-backup";

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct LaunchSpec {
    pub(crate) command: String,
    pub(crate) args: Vec<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum ClientConfigState {
    Missing,
    Configured,
    Outdated,
    Unreadable,
}

/// Reads and writes the MCP server entry in one client's config file format.
pub(crate) trait ClientConfigFormat: Send + Sync {
    fn state(
        &self,
        text: &str,
        server_name: &str,
        launch: &LaunchSpec,
    ) -> Result<ClientConfigState, String>;
    fn apply(&self, text: &str, server_name: &str, launch: &LaunchSpec) -> Result<String, String>;
}

/// Folders the client config paths are built from, injectable for tests.
#[derive(Debug, Clone, Default)]
pub(crate) struct ClientEnv {
    pub(crate) app_data: Option<PathBuf>,
    pub(crate) user_profile: Option<PathBuf>,
    pub(crate) codex_home: Option<PathBuf>,
}

impl ClientEnv {
    pub(crate) fn from_process() -> Self {
        let dir = |name: &str| {
            std::env::var_os(name)
                .filter(|v| !v.is_empty())
                .map(PathBuf::from)
        };
        Self {
            app_data: dir("APPDATA"),
            user_profile: dir("USERPROFILE"),
            codex_home: dir("CODEX_HOME"),
        }
    }
}

struct ClientTarget {
    id: &'static str,
    label: &'static str,
    config_path: fn(&ClientEnv) -> Option<PathBuf>,
    format: Box<dyn ClientConfigFormat>,
}

impl ClientTarget {
    /// A client counts as installed when the folder that holds its config exists.
    fn is_detected(path: &Path) -> bool {
        path.parent().is_some_and(Path::is_dir)
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct McpClientInfo {
    pub(crate) id: String,
    pub(crate) label: String,
    pub(crate) config_path: String,
    pub(crate) detected: bool,
    pub(crate) state: ClientConfigState,
    pub(crate) problem: Option<String>,
}

pub(crate) struct ClientCatalog {
    targets: Vec<ClientTarget>,
}

impl Default for ClientCatalog {
    fn default() -> Self {
        let mcp_servers = || -> Box<dyn ClientConfigFormat> {
            Box::new(JsonServersFormat {
                servers_key: "mcpServers",
                stdio_type: false,
            })
        };
        Self {
            targets: vec![
                ClientTarget {
                    id: "claude-desktop",
                    label: "Claude Desktop",
                    config_path: |env| {
                        Some(
                            env.app_data
                                .as_ref()?
                                .join("Claude")
                                .join("claude_desktop_config.json"),
                        )
                    },
                    format: mcp_servers(),
                },
                ClientTarget {
                    id: "cursor",
                    label: "Cursor",
                    config_path: |env| {
                        Some(env.user_profile.as_ref()?.join(".cursor").join("mcp.json"))
                    },
                    format: mcp_servers(),
                },
                ClientTarget {
                    id: "gemini",
                    label: "Gemini CLI",
                    config_path: |env| {
                        Some(
                            env.user_profile
                                .as_ref()?
                                .join(".gemini")
                                .join("settings.json"),
                        )
                    },
                    format: mcp_servers(),
                },
                ClientTarget {
                    id: "codex",
                    label: "Codex",
                    config_path: |env| {
                        let home = match &env.codex_home {
                            Some(home) => home.clone(),
                            None => env.user_profile.as_ref()?.join(".codex"),
                        };
                        Some(home.join("config.toml"))
                    },
                    format: Box::new(TomlServersFormat {
                        table_prefix: "mcp_servers",
                    }),
                },
                ClientTarget {
                    id: "vscode",
                    label: "VS Code",
                    config_path: |env| {
                        Some(
                            env.app_data
                                .as_ref()?
                                .join("Code")
                                .join("User")
                                .join("mcp.json"),
                        )
                    },
                    format: Box::new(JsonServersFormat {
                        servers_key: "servers",
                        stdio_type: true,
                    }),
                },
            ],
        }
    }
}

impl ClientCatalog {
    pub(crate) fn list(&self, env: &ClientEnv, launch: &LaunchSpec) -> Vec<McpClientInfo> {
        self.targets
            .iter()
            .filter_map(|target| {
                let path = (target.config_path)(env)?;
                Some(describe(target, &path, launch))
            })
            .collect()
    }

    /// Writes the server entry into the client's config, keeping a copy of the previous file.
    pub(crate) fn install(
        &self,
        client_id: &str,
        env: &ClientEnv,
        launch: &LaunchSpec,
    ) -> Result<McpClientInfo, String> {
        let target = self
            .targets
            .iter()
            .find(|t| t.id == client_id)
            .ok_or_else(|| format!("Cliente MCP desconhecido: {client_id}"))?;
        let path = (target.config_path)(env)
            .ok_or_else(|| format!("Pasta de configuração do {} não encontrada.", target.label))?;
        if !ClientTarget::is_detected(&path) {
            return Err(format!(
                "{} não parece instalado: a pasta {} não existe.",
                target.label,
                path.parent()
                    .map(|p| p.display().to_string())
                    .unwrap_or_default()
            ));
        }
        let existing = read_existing(&path)?;
        let updated = target
            .format
            .apply(
                existing.as_deref().unwrap_or_default(),
                MCP_SERVER_NAME,
                launch,
            )
            .map_err(|e| format!("Não foi possível atualizar {}: {e}", path.display()))?;
        if let Some(previous) = &existing {
            write_atomic(&backup_path(&path), previous.as_bytes())
                .map_err(|e| format!("Erro salvando cópia de {}: {e}", path.display()))?;
        }
        write_atomic(&path, updated.as_bytes())
            .map_err(|e| format!("Erro salvando {}: {e}", path.display()))?;
        Ok(describe(target, &path, launch))
    }
}

fn describe(target: &ClientTarget, path: &Path, launch: &LaunchSpec) -> McpClientInfo {
    let (state, problem) = match read_existing(path) {
        Ok(None) => (ClientConfigState::Missing, None),
        Ok(Some(text)) => match target.format.state(&text, MCP_SERVER_NAME, launch) {
            Ok(state) => (state, None),
            Err(e) => (ClientConfigState::Unreadable, Some(e)),
        },
        Err(e) => (ClientConfigState::Unreadable, Some(e)),
    };
    McpClientInfo {
        id: target.id.to_string(),
        label: target.label.to_string(),
        config_path: path.to_string_lossy().to_string(),
        detected: ClientTarget::is_detected(path),
        state,
        problem,
    }
}

fn read_existing(path: &Path) -> Result<Option<String>, String> {
    match fs::read(path) {
        Ok(bytes) => String::from_utf8(bytes)
            .map(Some)
            .map_err(|_| format!("{} não está em UTF-8", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("Erro lendo {}: {e}", path.display())),
    }
}

fn backup_path(path: &Path) -> PathBuf {
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_default();
    path.with_file_name(format!("{file_name}.{BACKUP_SUFFIX}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_env() -> (PathBuf, ClientEnv) {
        let root = std::env::temp_dir().join(format!("ubs_mcp_clients_{}", uuid::Uuid::new_v4()));
        let env = ClientEnv {
            app_data: Some(root.join("AppData")),
            user_profile: Some(root.join("User")),
            codex_home: None,
        };
        (root, env)
    }

    fn launch() -> LaunchSpec {
        LaunchSpec {
            command: "C:\\UBS\\ubs.exe".to_string(),
            args: vec!["--mcp".to_string()],
        }
    }

    #[test]
    fn lists_detection_and_installs_with_backup() {
        let (root, env) = temp_env();
        let catalog = ClientCatalog::default();
        let cursor_dir = root.join("User").join(".cursor");
        fs::create_dir_all(&cursor_dir).unwrap();
        fs::write(cursor_dir.join("mcp.json"), "{\"mcpServers\":{}}").unwrap();

        let listed = catalog.list(&env, &launch());
        let cursor = listed.iter().find(|c| c.id == "cursor").unwrap();
        assert!(cursor.detected);
        assert_eq!(cursor.state, ClientConfigState::Missing);
        assert!(!listed.iter().find(|c| c.id == "codex").unwrap().detected);

        let installed = catalog.install("cursor", &env, &launch()).unwrap();
        assert_eq!(installed.state, ClientConfigState::Configured);
        assert_eq!(
            fs::read_to_string(cursor_dir.join("mcp.json.ubs-backup")).unwrap(),
            "{\"mcpServers\":{}}"
        );
        assert!(catalog.install("codex", &env, &launch()).is_err());
        assert!(catalog.install("nope", &env, &launch()).is_err());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn unreadable_config_is_reported_and_left_alone() {
        let (root, env) = temp_env();
        let catalog = ClientCatalog::default();
        let code_dir = root.join("AppData").join("Code").join("User");
        fs::create_dir_all(&code_dir).unwrap();
        fs::write(code_dir.join("mcp.json"), "{ // jsonc\n}").unwrap();

        let vscode = catalog
            .list(&env, &launch())
            .into_iter()
            .find(|c| c.id == "vscode")
            .unwrap();
        assert_eq!(vscode.state, ClientConfigState::Unreadable);
        assert!(vscode.problem.is_some());
        assert!(catalog.install("vscode", &env, &launch()).is_err());
        assert_eq!(
            fs::read_to_string(code_dir.join("mcp.json")).unwrap(),
            "{ // jsonc\n}"
        );

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn codex_home_overrides_the_default_folder() {
        let env = ClientEnv {
            codex_home: Some(PathBuf::from("D:\\codex")),
            user_profile: Some(PathBuf::from("C:\\Users\\me")),
            ..ClientEnv::default()
        };
        let codex = ClientCatalog::default()
            .list(&env, &launch())
            .into_iter()
            .find(|c| c.id == "codex")
            .unwrap();
        assert_eq!(
            PathBuf::from(codex.config_path),
            PathBuf::from("D:\\codex").join("config.toml")
        );
    }
}
