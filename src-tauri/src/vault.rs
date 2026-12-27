use crate::models::{
    CloudAccountSecret, GlobalSecretsStatus, ProfileSecrets, ProfileSecretsInput,
    ProfileSecretsStatus, SteamSessionRecord, WebhookSecretStatus,
};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use windows_sys::Win32::Foundation::{LocalFree, HLOCAL};
use windows_sys::Win32::Security::Cryptography::{
    CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
};

const ENTROPY_BYTES: &[u8] = b"UnrealSteamStudio-DPAPI-Vault-v1";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
struct VaultPayload {
    github_pat: String,
    #[serde(default)]
    steam_publisher_key: String,
    profiles: HashMap<String, ProfileSecrets>,
    #[serde(default)]
    cloud_accounts: HashMap<String, CloudAccountSecret>,
    #[serde(default)]
    steam_sessions: HashMap<String, SteamSessionRecord>,
}

fn dpapi_encrypt(plaintext: &[u8]) -> Result<Vec<u8>, String> {
    if plaintext.is_empty() {
        return Ok(Vec::new());
    }
    let data_in = CRYPT_INTEGER_BLOB {
        cbData: plaintext.len() as u32,
        pbData: plaintext.as_ptr() as *mut u8,
    };
    let entropy = CRYPT_INTEGER_BLOB {
        cbData: ENTROPY_BYTES.len() as u32,
        pbData: ENTROPY_BYTES.as_ptr() as *mut u8,
    };
    let mut data_out = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };

    let ok = unsafe {
        CryptProtectData(
            &data_in,
            std::ptr::null(),
            &entropy,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut data_out,
        )
    };

    if ok == 0 {
        return Err("Falha ao criptografar cofre via Windows DPAPI".to_string());
    }

    let encrypted = unsafe {
        std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize).to_vec()
    };
    unsafe {
        LocalFree(data_out.pbData as HLOCAL);
    }
    Ok(encrypted)
}

fn dpapi_decrypt(ciphertext: &[u8]) -> Result<Vec<u8>, String> {
    if ciphertext.is_empty() {
        return Ok(Vec::new());
    }
    let data_in = CRYPT_INTEGER_BLOB {
        cbData: ciphertext.len() as u32,
        pbData: ciphertext.as_ptr() as *mut u8,
    };
    let entropy = CRYPT_INTEGER_BLOB {
        cbData: ENTROPY_BYTES.len() as u32,
        pbData: ENTROPY_BYTES.as_ptr() as *mut u8,
    };
    let mut data_out = CRYPT_INTEGER_BLOB {
        cbData: 0,
        pbData: std::ptr::null_mut(),
    };

    let ok = unsafe {
        CryptUnprotectData(
            &data_in,
            std::ptr::null_mut(),
            &entropy,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            CRYPTPROTECT_UI_FORBIDDEN,
            &mut data_out,
        )
    };

    if ok == 0 {
        return Err("Falha ao descriptografar cofre DPAPI (dados podem pertencer a outro usuário/PC)".to_string());
    }

    let decrypted = unsafe {
        std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize).to_vec()
    };
    unsafe {
        LocalFree(data_out.pbData as HLOCAL);
    }
    Ok(decrypted)
}

fn vault_path(data_dir: &Path) -> PathBuf {
    data_dir.join("secrets.vault")
}

fn load_vault(data_dir: &Path) -> Result<VaultPayload, String> {
    let path = vault_path(data_dir);
    if !path.exists() {
        return Ok(VaultPayload::default());
    }
    let encrypted = fs::read(&path).map_err(|e| format!("Erro lendo vault: {e}"))?;
    if encrypted.is_empty() {
        return Ok(VaultPayload::default());
    }
    let decrypted = dpapi_decrypt(&encrypted)?;
    serde_json::from_slice::<VaultPayload>(&decrypted)
        .map_err(|e| format!("Erro decodificando vault: {e}"))
}

fn save_vault(data_dir: &Path, payload: &VaultPayload) -> Result<(), String> {
    fs::create_dir_all(data_dir).map_err(|e| format!("Erro criando pasta de dados: {e}"))?;
    let json = serde_json::to_vec(payload).map_err(|e| format!("Erro serializando vault: {e}"))?;
    let encrypted = dpapi_encrypt(&json)?;
    crate::storage::write_atomic(&vault_path(data_dir), &encrypted)
        .map_err(|e| format!("Erro salvando vault: {e}"))
}

pub fn mask_username(user: &str) -> String {
    let trimmed = user.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 2 {
        return "*".repeat(chars.len());
    }
    let visible_head: String = chars.iter().take(2).collect();
    let visible_tail: String = if chars.len() > 4 {
        chars.iter().skip(chars.len() - 1).collect()
    } else {
        String::new()
    };
    format!("{visible_head}•••{visible_tail}")
}

pub fn get_profile_secrets(data_dir: &Path, profile_id: &str) -> Result<ProfileSecrets, String> {
    let payload = load_vault(data_dir)?;
    Ok(payload.profiles.get(profile_id).cloned().unwrap_or_default())
}

pub fn get_profile_secrets_status(
    data_dir: &Path,
    profile_id: &str,
) -> Result<ProfileSecretsStatus, String> {
    let sec = get_profile_secrets(data_dir, profile_id)?;
    Ok(ProfileSecretsStatus {
        has_steam_username: !sec.steam_username.trim().is_empty(),
        steam_username_masked: mask_username(&sec.steam_username),
        has_steam_password: !sec.steam_password.is_empty(),
        has_pak_sign_password: !sec.pak_sign_password.is_empty(),
    })
}

pub fn update_profile_secrets(
    data_dir: &Path,
    profile_id: &str,
    input: ProfileSecretsInput,
) -> Result<ProfileSecretsStatus, String> {
    let mut payload = load_vault(data_dir)?;
    let entry = payload.profiles.entry(profile_id.to_string()).or_default();
    if let Some(u) = input.steam_username {
        entry.steam_username = u.trim().to_string();
    }
    if let Some(p) = input.steam_password {
        entry.steam_password = p;
    }
    if let Some(k) = input.pak_sign_password {
        entry.pak_sign_password = k;
    }
    save_vault(data_dir, &payload)?;
    get_profile_secrets_status(data_dir, profile_id)
}

/// Gives a project the Steam account another project already uses.
pub fn copy_steam_account(
    data_dir: &Path,
    source_profile_id: &str,
    target_profile_id: &str,
) -> Result<(), String> {
    let mut payload = load_vault(data_dir)?;
    let source = payload
        .profiles
        .get(source_profile_id)
        .filter(|secrets| !secrets.steam_username.trim().is_empty())
        .cloned()
        .ok_or_else(|| "O projeto escolhido não tem conta Steam.".to_string())?;
    let target = payload.profiles.entry(target_profile_id.to_string()).or_default();
    target.steam_username = source.steam_username;
    target.steam_password = source.steam_password;
    save_vault(data_dir, &payload)
}

pub fn get_steam_session(data_dir: &Path, key: &str) -> Result<SteamSessionRecord, String> {
    let payload = load_vault(data_dir)?;
    Ok(payload.steam_sessions.get(key).cloned().unwrap_or_default())
}

pub fn set_steam_session(
    data_dir: &Path,
    key: &str,
    record: SteamSessionRecord,
) -> Result<(), String> {
    let mut payload = load_vault(data_dir)?;
    payload.steam_sessions.insert(key.to_string(), record);
    save_vault(data_dir, &payload)
}

pub fn delete_profile_secrets(data_dir: &Path, profile_ids: &[String]) -> Result<(), String> {
    let mut payload = load_vault(data_dir)?;
    payload.profiles.retain(|id, _| !profile_ids.contains(id));
    save_vault(data_dir, &payload)
}

pub fn mask_webhook_url(url: &str) -> String {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let without_scheme = trimmed
        .split_once("://")
        .map(|(_, rest)| rest)
        .unwrap_or(trimmed);
    let host = without_scheme.split('/').next().unwrap_or_default();
    let tail: String = {
        let chars: Vec<char> = trimmed.chars().collect();
        chars.iter().skip(chars.len().saturating_sub(4)).collect()
    };
    format!("{host}/•••{tail}")
}

pub fn get_webhook_secrets_status(
    data_dir: &Path,
    profile_id: &str,
    target_ids: &[String],
) -> Result<Vec<WebhookSecretStatus>, String> {
    let secrets = get_profile_secrets(data_dir, profile_id)?;
    Ok(target_ids
        .iter()
        .map(|id| {
            let url = secrets.webhook_urls.get(id).map(String::as_str).unwrap_or_default();
            WebhookSecretStatus {
                target_id: id.clone(),
                has_url: !url.trim().is_empty(),
                masked_url: mask_webhook_url(url),
            }
        })
        .collect())
}

pub fn set_webhook_url(
    data_dir: &Path,
    profile_id: &str,
    target_id: &str,
    url: &str,
) -> Result<WebhookSecretStatus, String> {
    let mut payload = load_vault(data_dir)?;
    let entry = payload.profiles.entry(profile_id.to_string()).or_default();
    let trimmed = url.trim();
    if trimmed.is_empty() {
        entry.webhook_urls.remove(target_id);
    } else {
        entry
            .webhook_urls
            .insert(target_id.to_string(), trimmed.to_string());
    }
    save_vault(data_dir, &payload)?;
    Ok(WebhookSecretStatus {
        target_id: target_id.to_string(),
        has_url: !trimmed.is_empty(),
        masked_url: mask_webhook_url(trimmed),
    })
}

pub fn prune_webhook_urls(
    data_dir: &Path,
    profile_id: &str,
    valid_target_ids: &[String],
) -> Result<(), String> {
    let mut payload = load_vault(data_dir)?;
    let Some(entry) = payload.profiles.get_mut(profile_id) else {
        return Ok(());
    };
    let before = entry.webhook_urls.len();
    entry
        .webhook_urls
        .retain(|id, _| valid_target_ids.iter().any(|v| v == id));
    if entry.webhook_urls.len() != before {
        save_vault(data_dir, &payload)?;
    }
    Ok(())
}

pub fn get_github_pat(data_dir: &Path) -> Result<String, String> {
    let payload = load_vault(data_dir)?;
    Ok(payload.github_pat)
}

fn global_secrets_status(payload: &VaultPayload) -> GlobalSecretsStatus {
    GlobalSecretsStatus {
        has_github_pat: !payload.github_pat.trim().is_empty(),
        has_steam_publisher_key: !payload.steam_publisher_key.trim().is_empty(),
    }
}

pub fn get_global_secrets_status(data_dir: &Path) -> Result<GlobalSecretsStatus, String> {
    Ok(global_secrets_status(&load_vault(data_dir)?))
}

/// Steamworks Web API key of the publisher, used to put builds on the default branch.
pub fn get_steam_publisher_key(data_dir: &Path) -> Result<Option<String>, String> {
    let key = load_vault(data_dir)?.steam_publisher_key;
    Ok(Some(key).filter(|key| !key.trim().is_empty()))
}

pub fn set_steam_publisher_key(data_dir: &Path, key: &str) -> Result<GlobalSecretsStatus, String> {
    let mut payload = load_vault(data_dir)?;
    payload.steam_publisher_key = key.trim().to_string();
    save_vault(data_dir, &payload)?;
    Ok(global_secrets_status(&payload))
}

pub fn set_github_pat(data_dir: &Path, pat: String) -> Result<GlobalSecretsStatus, String> {
    let mut payload = load_vault(data_dir)?;
    payload.github_pat = pat.trim().to_string();
    save_vault(data_dir, &payload)?;
    Ok(global_secrets_status(&payload))
}

pub fn get_cloud_account_secret(
    data_dir: &Path,
    account_id: &str,
) -> Result<Option<CloudAccountSecret>, String> {
    let payload = load_vault(data_dir)?;
    Ok(payload.cloud_accounts.get(account_id).cloned())
}

pub fn set_cloud_account_secret(
    data_dir: &Path,
    account_id: &str,
    secret: CloudAccountSecret,
) -> Result<(), String> {
    let mut payload = load_vault(data_dir)?;
    payload
        .cloud_accounts
        .insert(account_id.to_string(), secret);
    save_vault(data_dir, &payload)
}

pub fn delete_cloud_account_secret(data_dir: &Path, account_id: &str) -> Result<(), String> {
    let mut payload = load_vault(data_dir)?;
    if payload.cloud_accounts.remove(account_id).is_some() {
        save_vault(data_dir, &payload)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_project_can_use_the_steam_account_of_another() {
        let dir = std::env::temp_dir().join(format!("ubs_vault_steam_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let account = ProfileSecretsInput {
            steam_username: Some("builder".to_string()),
            steam_password: Some("s3cret".to_string()),
            pak_sign_password: Some("pak".to_string()),
        };
        update_profile_secrets(&dir, "first", account).unwrap();

        copy_steam_account(&dir, "first", "second").unwrap();
        let copied = get_profile_secrets(&dir, "second").unwrap();
        assert_eq!(copied.steam_username, "builder");
        assert_eq!(copied.steam_password, "s3cret");
        assert!(copied.pak_sign_password.is_empty());
        assert!(copy_steam_account(&dir, "unknown", "second").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
