use crate::http_client::build_http_client;
use crate::models::{ProfileSecrets, SteamLiveStatus, SteamSdkInfo};
use crate::steam_session::steam_id_for;
use crate::vault::get_steam_publisher_key;
use serde_json::Value;
use std::path::Path;
use std::time::Duration;

const SET_BUILD_LIVE_URL: &str = "https://partner.steam-api.com/ISteamApps/SetAppBuildLive/v2/";
const PARTNER_APPS_URL: &str =
    "https://partner.steam-api.com/ISteamApps/GetPartnerAppListForWebAPIKey/v2/";
const APP_BETAS_URL: &str = "https://partner.steam-api.com/ISteamApps/GetAppBetas/v1/";
/// Name of the `default` branch in the Web API.
const PUBLIC_BRANCH: &str = "public";
const REQUEST_TIMEOUT: Duration = Duration::from_secs(60);

/// A build already uploaded, to be made the public one. Uploads can never do this by themselves.
#[derive(Debug, Clone, Copy)]
pub struct DefaultBranchRelease<'a> {
    pub app_id: &'a str,
    pub build_id: &'a str,
    pub description: &'a str,
}

fn run_request<T>(request: impl std::future::Future<Output = Result<T, String>>) -> Result<T, String> {
    tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .map_err(|e| format!("Erro iniciando runtime HTTP: {e}"))?
        .block_on(request)
}

/// Puts a build on the default branch with the publisher key saved on this machine.
/// Returns `None` when there is no key, because only the Steamworks site can do it then. Blocking.
pub fn release_with_saved_key(
    data_dir: &Path,
    sdk: &SteamSdkInfo,
    secrets: &ProfileSecrets,
    release: DefaultBranchRelease,
) -> Result<Option<SteamLiveStatus>, String> {
    let Some(key) = get_steam_publisher_key(data_dir)? else {
        return Ok(None);
    };
    let steam_id = steam_id_for(sdk, &secrets.steam_username);
    request_release(&key, steam_id.as_deref(), release).map(Some)
}

/// `steam_id` is the account that confirms the change on the phone. Steam requires it for released games.
fn request_release(
    key: &str,
    steam_id: Option<&str>,
    release: DefaultBranchRelease,
) -> Result<SteamLiveStatus, String> {
    let mut form = vec![
        ("key", key),
        ("appid", release.app_id.trim()),
        ("buildid", release.build_id.trim()),
        ("betakey", PUBLIC_BRANCH),
        ("description", release.description),
    ];
    if let Some(steam_id) = steam_id {
        form.push(("steamid", steam_id));
    }
    run_request(async {
        let response = build_http_client(REQUEST_TIMEOUT)?
            .post(SET_BUILD_LIVE_URL)
            .form(&form)
            .send()
            .await
            .map_err(|e| format!("Sem resposta da Steam: {}", e.without_url()))?;
        let status = response.status().as_u16();
        let body = response.text().await.unwrap_or_default();
        interpret_release(status, &body, steam_id.is_some())
    })
}

/// Checks that a publisher key is accepted by Steam and covers the given app. Blocking.
pub fn check_publisher_key(key: &str, app_id: &str) -> Result<(), String> {
    let (status, body) = run_request(get(PARTNER_APPS_URL, &[("key", key)]))?;
    interpret_apps(status, &body, app_id)
}

/// Whether the default branch already serves the build, such as after the confirmation on the phone. Blocking.
pub fn is_on_default(data_dir: &Path, app_id: &str, build_id: &str) -> bool {
    let Ok(Some(key)) = get_steam_publisher_key(data_dir) else {
        return false;
    };
    run_request(get(APP_BETAS_URL, &[("key", &key), ("appid", app_id.trim())]))
        .is_ok_and(|(status, body)| status == 200 && serves_build(&body, build_id.trim()))
}

async fn get(url: &str, query: &[(&str, &str)]) -> Result<(u16, String), String> {
    let response = build_http_client(REQUEST_TIMEOUT)?
        .get(url)
        .query(query)
        .send()
        .await
        .map_err(|e| format!("Sem resposta da Steam: {}", e.without_url()))?;
    let status = response.status().as_u16();
    Ok((status, response.text().await.unwrap_or_default()))
}

fn rejected_key_message(status: u16) -> Option<String> {
    matches!(status, 401 | 403).then(|| {
        "A Steam recusou a chave de publicação. Confira se ela é uma chave de publisher e se o grupo dela tem acesso a este jogo."
            .to_string()
    })
}

fn interpret_release(status: u16, body: &str, has_steam_id: bool) -> Result<SteamLiveStatus, String> {
    if let Some(message) = rejected_key_message(status) {
        return Err(message);
    }
    let response = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|value| value.get("response").cloned())
        .unwrap_or(Value::Null);
    let reason = response
        .get("message")
        .or_else(|| response.get("error"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(|text| format!(" Steam: {text}"))
        .unwrap_or_default();
    let refused_by_steam = response.get("result").and_then(Value::as_i64).is_some_and(|result| result != 1)
        || response.get("success").and_then(Value::as_bool) == Some(false);
    match status {
        200 if !refused_by_steam => Ok(SteamLiveStatus::Live),
        201 | 202 => Ok(SteamLiveStatus::AwaitingConfirmation),
        _ if !has_steam_id => Err(format!(
            "A Steam não aceitou publicar a build na default (HTTP {status}). Se o jogo já foi lançado, ela precisa da conta que confirma pelo celular: conecte a conta Steam do projeto neste PC.{reason}"
        )),
        _ => Err(format!(
            "A Steam não aceitou publicar a build na default (HTTP {status}). A conta precisa das permissões de editar e publicar o jogo.{reason}"
        )),
    }
}

fn interpret_apps(status: u16, body: &str, app_id: &str) -> Result<(), String> {
    if let Some(message) = rejected_key_message(status) {
        return Err(message);
    }
    if status != 200 {
        return Err(format!("A Steam não conseguiu conferir a chave agora (HTTP {status}). Tente de novo."));
    }
    let covers_app = serde_json::from_str::<Value>(body)
        .map(|value| contains_app(&value, app_id.trim()))
        .unwrap_or(false);
    if covers_app {
        Ok(())
    } else {
        Err(format!("Esta chave é válida, mas não tem acesso ao App ID {}.", app_id.trim()))
    }
}

/// Looks for the app anywhere in the answer, since its groups are nested differently between versions.
fn contains_app(value: &Value, app_id: &str) -> bool {
    match value {
        Value::Object(fields) => fields
            .iter()
            .any(|(name, field)| (name == "appid" && is_id(field, app_id)) || contains_app(field, app_id)),
        Value::Array(items) => items.iter().any(|item| contains_app(item, app_id)),
        _ => false,
    }
}

fn serves_build(body: &str, build_id: &str) -> bool {
    let answer: Value = serde_json::from_str(body).unwrap_or_default();
    answer["response"]["betas"][PUBLIC_BRANCH]
        .as_object()
        .is_some_and(|branch| {
            branch
                .iter()
                .any(|(name, field)| name.eq_ignore_ascii_case("buildid") && is_id(field, build_id))
        })
}

/// The API writes ids as numbers or as text, depending on the method.
fn is_id(field: &Value, id: &str) -> bool {
    match field {
        Value::Number(number) => number.to_string() == id,
        Value::String(text) => text == id,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_the_build_the_default_branch_serves() {
        let body = r#"{"response":{"result":1,"betas":{"public":{"BuildID":"42"},"rebirth":{"BuildID":7}}}}"#;
        assert!(serves_build(body, "42"));
        assert!(!serves_build(body, "7"));
        assert!(!serves_build("", "42"));
    }

    #[test]
    fn a_released_game_waits_for_the_phone() {
        assert_eq!(interpret_release(200, "{\"response\":{}}", true), Ok(SteamLiveStatus::Live));
        assert_eq!(interpret_release(200, "", true), Ok(SteamLiveStatus::Live));
        assert_eq!(interpret_release(201, "", true), Ok(SteamLiveStatus::AwaitingConfirmation));
    }

    #[test]
    fn refusals_say_what_to_fix() {
        assert!(interpret_release(403, "", true).unwrap_err().contains("chave"));
        assert!(interpret_release(400, "", false).unwrap_err().contains("celular"));
        assert!(interpret_release(400, "", true).unwrap_err().contains("permissões"));
        let refused = "{\"response\":{\"result\":8,\"message\":\"Invalid build\"}}";
        assert!(interpret_release(200, refused, true).unwrap_err().contains("Invalid build"));
    }

    #[test]
    fn a_key_must_cover_the_game() {
        let body = "{\"applist\":{\"apps\":{\"app\":[{\"appid\":480,\"app_type\":\"game\"},{\"appid\":4601710}]}}}";
        assert!(interpret_apps(200, body, " 4601710 ").is_ok());
        assert!(interpret_apps(200, body, "999").unwrap_err().contains("999"));
        assert!(interpret_apps(403, "", "480").unwrap_err().contains("chave"));
        assert!(interpret_apps(503, "", "480").unwrap_err().contains("503"));
    }
}
