use super::key_values::KeyValues;
use crate::models::SteamSdkInfo;
use std::fs;
use std::path::{Path, PathBuf};

const STEAM_SECTION: &[&str] = &["InstallConfigStore", "Software", "Valve", "Steam"];

/// What steamcmd keeps in `builder/config/config.vdf` between runs. The tokens are encrypted by
/// steamcmd; only their presence matters here.
#[derive(Debug, Clone, Default)]
pub struct SavedLogins {
    accounts: Vec<SavedAccount>,
    has_tokens: bool,
}

#[derive(Debug, Clone)]
struct SavedAccount {
    name: String,
    steam_id: Option<String>,
}

impl SavedLogins {
    pub fn load(content_builder: &Path) -> Self {
        fs::read_to_string(config_path(content_builder))
            .map(|raw| Self::parse(&raw))
            .unwrap_or_default()
    }

    pub(super) fn parse(raw: &str) -> Self {
        let root = KeyValues::parse(raw);
        let Some(steam) = root.section(STEAM_SECTION) else {
            return Self::default();
        };
        let accounts = steam
            .section(&["Accounts"])
            .map(|section| {
                section
                    .sections()
                    .map(|(name, account)| SavedAccount {
                        name: name.to_string(),
                        steam_id: account.text("SteamID").map(str::to_string),
                    })
                    .collect()
            })
            .unwrap_or_default();
        Self {
            accounts,
            has_tokens: steam
                .section(&["ConnectCache"])
                .is_some_and(|tokens| !tokens.is_empty()),
        }
    }

    pub fn has_session(&self) -> bool {
        self.has_tokens && !self.accounts.is_empty()
    }

    pub fn has_tokens(&self) -> bool {
        self.has_tokens
    }

    pub fn account_names(&self) -> Vec<String> {
        self.accounts.iter().map(|account| account.name.clone()).collect()
    }

    pub fn knows_account(&self, username: &str) -> bool {
        self.find(username).is_some()
    }

    pub fn steam_id(&self, username: &str) -> Option<String> {
        self.find(username).and_then(|account| account.steam_id.clone())
    }

    fn find(&self, username: &str) -> Option<&SavedAccount> {
        self.accounts
            .iter()
            .find(|account| account.name.eq_ignore_ascii_case(username.trim()))
    }
}

pub fn config_path(content_builder: &Path) -> PathBuf {
    content_builder.join("builder").join("config").join("config.vdf")
}

/// SteamID64 of an account that has already signed in with the steamcmd of this SDK.
pub fn steam_id_for(sdk: &SteamSdkInfo, username: &str) -> Option<String> {
    SavedLogins::load(Path::new(&sdk.content_builder_path)).steam_id(username)
}

#[cfg(test)]
mod tests {
    use super::*;

    const CONFIG: &str = r#"
"InstallConfigStore"
{
	"Software"
	{
		"Valve"
		{
			"Steam"
			{
				"AutoUpdateWindowEnabled"		"0"
				"Accounts"
				{
					"studio_builder"
					{
						"SteamID"		"76561198000000001"
					}
					"other"
					{
						"SteamID"		"76561198000000002"
					}
				}
				"ConnectCache"
				{
					"9f2c1a771"		"0a1b2c"
				}
			}
		}
	}
}
"#;

    #[test]
    fn finds_accounts_and_tokens() {
        let saved = SavedLogins::parse(CONFIG);
        assert!(saved.has_session());
        assert_eq!(saved.account_names(), vec!["studio_builder", "other"]);
        assert_eq!(saved.steam_id(" Studio_Builder "), Some("76561198000000001".to_string()));
        assert!(!saved.knows_account("someone_else"));
    }

    #[test]
    fn an_account_without_tokens_is_not_a_session() {
        let without_tokens = CONFIG.replace("\"9f2c1a771\"\t\t\"0a1b2c\"", "");
        let saved = SavedLogins::parse(&without_tokens);
        assert!(saved.knows_account("other"));
        assert!(!saved.has_session());
        assert!(!SavedLogins::parse("not a vdf").has_session());
    }
}
