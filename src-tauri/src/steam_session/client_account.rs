use super::key_values::KeyValues;
use std::fs;
use std::path::PathBuf;
use winreg::enums::HKEY_CURRENT_USER;
use winreg::RegKey;

/// Account the desktop Steam client signs in with on this PC. Steam keeps an account signed in at
/// one place only, so steamcmd disconnects the client when both use the same one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ClientAccount {
    pub name: String,
    pub steam_id: Option<String>,
}

impl ClientAccount {
    pub fn detect() -> Option<Self> {
        let key = RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey("Software\\Valve\\Steam")
            .ok()?;
        let most_recent = key
            .get_value::<String, _>("SteamPath")
            .ok()
            .map(|path| PathBuf::from(path).join("config").join("loginusers.vdf"))
            .and_then(|path| fs::read_to_string(path).ok())
            .and_then(|raw| most_recent_user(&raw));
        most_recent.or_else(|| {
            key.get_value::<String, _>("AutoLoginUser")
                .ok()
                .filter(|name| !name.trim().is_empty())
                .map(|name| Self { name, steam_id: None })
        })
    }

    pub fn is_same_as(&self, username: &str, steam_id: Option<&str>) -> bool {
        self.name.eq_ignore_ascii_case(username.trim())
            || (steam_id.is_some() && self.steam_id.as_deref() == steam_id)
    }
}

fn most_recent_user(login_users: &str) -> Option<ClientAccount> {
    let root = KeyValues::parse(login_users);
    let (steam_id, user) = root
        .section(&["users"])?
        .sections()
        .find(|(_, user)| user.text("MostRecent") == Some("1"))?;
    Some(ClientAccount {
        name: user.text("AccountName")?.to_string(),
        steam_id: Some(steam_id.to_string()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const LOGIN_USERS: &str = r#"
"users"
{
	"76561198000000009"
	{
		"AccountName"		"old_account"
		"MostRecent"		"0"
	}
	"76561198000000001"
	{
		"AccountName"		"personal"
		"PersonaName"		"Someone"
		"mostrecent"		"1"
	}
}
"#;

    #[test]
    fn picks_the_account_the_client_used_last() {
        let account = most_recent_user(LOGIN_USERS).expect("most recent user");
        assert_eq!(account.name, "personal");
        assert!(account.is_same_as("Personal ", None));
        assert!(account.is_same_as("renamed", Some("76561198000000001")));
        assert!(!account.is_same_as("studio_builder", Some("76561198000000002")));
        assert_eq!(most_recent_user("\"users\"\n{\n}\n"), None);
    }
}
