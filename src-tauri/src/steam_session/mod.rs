mod client_account;
mod key_values;
mod login_log;
mod saved_login;
mod steamcmd;

pub use saved_login::{steam_id_for, SavedLogins};
pub use steamcmd::{SteamcmdContext, SteamcmdOutcome};

use crate::models::{
    ProfileSecrets, SteamSdkInfo, SteamSessionRecord, SteamSessionState, SteamSessionStatus,
};
use crate::vault;
use chrono::Utc;
use client_account::ClientAccount;
use login_log::LoginFailure;
use std::path::Path;
use steamcmd::{run_steamcmd, SteamCredential};
use tauri::Emitter;

const SESSION_CHANGED_EVENT: &str = "steam-session-changed";

/// Sessions belong to an account on one SDK folder, so projects that share both share the session.
fn record_key(sdk: &SteamSdkInfo, username: &str) -> String {
    format!(
        "{}|{}",
        crate::path_keys::normalize_path_key(&sdk.content_builder_path),
        username.trim().to_lowercase()
    )
}

fn resolve_state(
    sdk_valid: bool,
    username: &str,
    saved: &SavedLogins,
    record: &SteamSessionRecord,
) -> SteamSessionState {
    if !sdk_valid {
        SteamSessionState::SdkMissing
    } else if username.is_empty() {
        SteamSessionState::NoAccount
    } else if record.expired {
        SteamSessionState::Expired
    } else if saved.knows_account(username) && (saved.has_tokens() || record.verified_at.is_some()) {
        SteamSessionState::Connected
    } else {
        SteamSessionState::Disconnected
    }
}

pub fn status(data_dir: &Path, sdk: &SteamSdkInfo, secrets: &ProfileSecrets) -> SteamSessionStatus {
    let username = secrets.steam_username.trim();
    let saved = SavedLogins::load(Path::new(&sdk.content_builder_path));
    let record = vault::get_steam_session(data_dir, &record_key(sdk, username)).unwrap_or_default();
    let shared_with_client = !username.is_empty()
        && ClientAccount::detect()
            .is_some_and(|client| client.is_same_as(username, saved.steam_id(username).as_deref()));
    SteamSessionStatus {
        state: resolve_state(sdk.valid, username, &saved, &record),
        account_masked: vault::mask_username(username),
        has_password: !secrets.steam_password.is_empty(),
        shared_with_client,
        verified_at: record.verified_at,
        expires_at: record.expires_at,
    }
}

/// Signs in to Steam for one account, reusing the session steamcmd saved on this PC.
pub struct SteamSession<'a> {
    context: SteamcmdContext<'a>,
    data_dir: &'a Path,
    username: &'a str,
    password: &'a str,
}

impl<'a> SteamSession<'a> {
    pub fn new(
        context: SteamcmdContext<'a>,
        data_dir: &'a Path,
        secrets: &'a ProfileSecrets,
    ) -> Result<Self, String> {
        let username = secrets.steam_username.trim();
        if username.is_empty() {
            return Err("Nenhuma conta Steam conectada neste projeto. Conecte a conta em Steam.".to_string());
        }
        Ok(Self {
            context,
            data_dir,
            username,
            password: &secrets.steam_password,
        })
    }

    /// Runs `commands` with the saved session and reads the output into a fresh `R`. An expired
    /// session is renewed once with the password of the vault, which asks for a single Steam
    /// Guard approval.
    pub fn run<R: Default>(
        &self,
        commands: &[String],
        observe: fn(&mut R, &str),
    ) -> Result<(SteamcmdOutcome, R), String> {
        let first = self.attempt(&SteamCredential::SavedSession, commands, observe)?;
        match first.0.login.failure() {
            None => return Ok(first),
            Some(failure) if !failure.needs_new_login() || self.password.is_empty() => {
                return Err(failure.message());
            }
            Some(_) => {}
        }

        self.context.sink.emit(
            "steam",
            "info",
            "Sem sessão válida da Steam neste PC. Aprove o login uma vez; os próximos envios não vão pedir.",
        );
        self.sign_in()?;
        let second = self.attempt(&SteamCredential::SavedSession, commands, observe)?;
        match second.0.login.failure() {
            None => Ok(second),
            Some(failure) if failure.needs_new_login() => Err(format!(
                "A Steam aceitou o login, mas a sessão não ficou salva em {}. Verifique se a pasta do SDK permite gravação.",
                saved_login::config_path(Path::new(&self.context.sdk.content_builder_path)).display()
            )),
            Some(failure) => Err(failure.message()),
        }
    }

    /// Leaves the account connected and proves it with a sign-in that uses only the saved session.
    pub fn connect(&self) -> Result<(), String> {
        let first_time = !SavedLogins::load(Path::new(&self.context.sdk.content_builder_path))
            .knows_account(self.username);
        if first_time && !self.password.is_empty() {
            self.sign_in()?;
        }
        let (outcome, ()) = self.run(&[], |_, _| {})?;
        if outcome.login.is_signed_in() {
            Ok(())
        } else {
            Err(format!(
                "O steamcmd terminou sem confirmar o login (código {}). Veja o log e tente de novo.",
                outcome.exit_code
            ))
        }
    }

    fn sign_in(&self) -> Result<(), String> {
        let (outcome, ()) =
            self.attempt(&SteamCredential::Password(self.password), &[], |_, _| {})?;
        match outcome.login.failure() {
            Some(failure) => Err(failure.message()),
            None if outcome.login.is_signed_in() || outcome.exit_code == 0 => Ok(()),
            None => Err(format!(
                "O login na Steam não foi concluído (código {}). Veja o log e tente de novo.",
                outcome.exit_code
            )),
        }
    }

    fn attempt<R: Default>(
        &self,
        credential: &SteamCredential,
        commands: &[String],
        observe: fn(&mut R, &str),
    ) -> Result<(SteamcmdOutcome, R), String> {
        let mut report = R::default();
        let outcome = run_steamcmd(&self.context, self.username, credential, commands, &mut |line| {
            observe(&mut report, line)
        })?;
        self.remember(&outcome);
        Ok((outcome, report))
    }

    fn remember(&self, outcome: &SteamcmdOutcome) {
        let record = if outcome.login.is_signed_in() {
            SteamSessionRecord {
                verified_at: Some(Utc::now().to_rfc3339()),
                expires_at: outcome.login.expires_at().map(str::to_string),
                expired: false,
            }
        } else if outcome.login.failure().is_some_and(LoginFailure::needs_new_login) {
            SteamSessionRecord {
                expired: true,
                ..SteamSessionRecord::default()
            }
        } else {
            return;
        };
        let key = record_key(self.context.sdk, self.username);
        if let Err(err) = vault::set_steam_session(self.data_dir, &key, record) {
            self.context.sink.emit("steam", "warn", &err);
        }
        let _ = self.context.app.emit(SESSION_CHANGED_EVENT, ());
    }
}

/// Explains a run that failed after the sign-in, when Steam dropped the connection.
pub fn drop_reason(outcome: &SteamcmdOutcome) -> Option<String> {
    outcome.login.disconnect().map(|cause| match cause {
        LoginFailure::AccountInUse => cause.message(),
        _ => "A conexão com a Steam caiu durante o envio. Envie de novo.".to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn saved(raw_accounts: &str, raw_tokens: &str) -> SavedLogins {
        SavedLogins::parse(&format!(
            "\"InstallConfigStore\" {{ \"Software\" {{ \"Valve\" {{ \"Steam\" {{ \"Accounts\" {{ {raw_accounts} }} \"ConnectCache\" {{ {raw_tokens} }} }} }} }} }}"
        ))
    }

    #[test]
    fn state_follows_the_account_of_the_project() {
        let logged = saved("\"builder\" { \"SteamID\" \"1\" }", "\"abc1\" \"00\"");
        let fresh = SteamSessionRecord::default();
        let expired = SteamSessionRecord { expired: true, ..fresh.clone() };

        assert_eq!(resolve_state(false, "builder", &logged, &fresh), SteamSessionState::SdkMissing);
        assert_eq!(resolve_state(true, "", &logged, &fresh), SteamSessionState::NoAccount);
        assert_eq!(resolve_state(true, "Builder", &logged, &fresh), SteamSessionState::Connected);
        assert_eq!(resolve_state(true, "builder", &logged, &expired), SteamSessionState::Expired);
        assert_eq!(resolve_state(true, "other", &logged, &fresh), SteamSessionState::Disconnected);
    }

    #[test]
    fn a_verified_account_stays_connected_when_the_token_is_not_visible() {
        let without_tokens = saved("\"builder\" { }", "");
        let verified = SteamSessionRecord {
            verified_at: Some("2026-12-27T00:00:00Z".to_string()),
            ..SteamSessionRecord::default()
        };
        assert_eq!(
            resolve_state(true, "builder", &without_tokens, &SteamSessionRecord::default()),
            SteamSessionState::Disconnected
        );
        assert_eq!(
            resolve_state(true, "builder", &without_tokens, &verified),
            SteamSessionState::Connected
        );
        // A new SDK folder has no accounts, whatever was verified before.
        assert_eq!(
            resolve_state(true, "builder", &SavedLogins::default(), &verified),
            SteamSessionState::Disconnected
        );
    }
}
