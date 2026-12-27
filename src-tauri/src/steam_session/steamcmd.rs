use super::login_log::{GuardPromptTracker, GuardSignal, LoginFailure, LoginMethod, LoginTracker};
use crate::models::{SteamGuardPromptEvent, SteamSdkInfo};
use crate::runner::{run_steamcmd_pty, ActiveRunControl, LogSink, PtyObserver};
use crate::tray_manager;
use std::path::PathBuf;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const GUARD_ANSWER_LIMIT: Duration = Duration::from_secs(10 * 60);
const HIDDEN_PASSWORD: &str = "********";

pub struct SteamcmdContext<'a> {
    pub app: &'a AppHandle,
    pub sdk: &'a SteamSdkInfo,
    pub sink: &'a LogSink,
    pub control: &'a ActiveRunControl,
}

pub enum SteamCredential<'a> {
    SavedSession,
    Password(&'a str),
}

impl SteamCredential<'_> {
    pub fn method(&self) -> LoginMethod {
        match self {
            SteamCredential::SavedSession => LoginMethod::SavedSession,
            SteamCredential::Password(_) => LoginMethod::Password,
        }
    }

    fn login_args(&self, username: &str) -> Vec<String> {
        let login = ["+login".to_string(), username.to_string()];
        match self {
            // Without these steamcmd waits forever for a password nobody was asked for.
            SteamCredential::SavedSession => ["+@ShutdownOnFailedCommand", "1", "+@NoPromptForPassword", "1"]
                .map(str::to_string)
                .into_iter()
                .chain(login)
                .collect(),
            SteamCredential::Password(password) => {
                login.into_iter().chain([password.to_string()]).collect()
            }
        }
    }

    fn redact(&self, text: &str) -> String {
        match self {
            SteamCredential::Password(password) if !password.is_empty() => {
                text.replace(password, HIDDEN_PASSWORD)
            }
            _ => text.to_string(),
        }
    }
}

pub struct SteamcmdOutcome {
    pub exit_code: i32,
    pub login: LoginTracker,
}

/// Runs one steamcmd process: signs in, runs `commands` and quits.
pub fn run_steamcmd(
    context: &SteamcmdContext,
    username: &str,
    credential: &SteamCredential,
    commands: &[String],
    on_line: &mut dyn FnMut(&str),
) -> Result<SteamcmdOutcome, String> {
    let steamcmd_exe = PathBuf::from(&context.sdk.steam_cmd_path);
    let builder_dir = steamcmd_exe
        .parent()
        .ok_or_else(|| "Diretório builder inválido".to_string())?;

    let login_args = credential.login_args(username);
    let mut args = login_args.clone();
    args.extend_from_slice(commands);
    args.push("+quit".to_string());

    let preview: Vec<String> = login_args
        .iter()
        .map(|arg| match credential {
            SteamCredential::Password(password) if arg == password => HIDDEN_PASSWORD.to_string(),
            _ => arg.clone(),
        })
        .chain(commands.iter().map(|arg| quote_if_needed(arg)))
        .chain(["+quit".to_string()])
        .collect();
    let redacted_cmd = format!("\"{}\" {}", steamcmd_exe.display(), preview.join(" "));

    let mut observer = SteamcmdObserver {
        context,
        credential,
        login: LoginTracker::new(credential.method()),
        prompts: GuardPromptTracker::default(),
        waiting_since: None,
        window_pin: WindowPin::new(context.app),
        on_line,
    };
    let exit_code = run_steamcmd_pty(
        &steamcmd_exe,
        builder_dir,
        &args,
        &redacted_cmd,
        "steam",
        context.sink,
        context.control,
        &mut observer,
    )?;
    if observer.guard_wait_expired() {
        return Err(LoginFailure::GuardTimedOut.message());
    }
    if observer.waiting_since.is_some() {
        observer.resolve();
    }
    Ok(SteamcmdOutcome {
        exit_code,
        login: observer.login,
    })
}

fn quote_if_needed(arg: &str) -> String {
    if arg.starts_with('+') {
        arg.to_string()
    } else {
        format!("\"{arg}\"")
    }
}

fn log_level(line: &str) -> &'static str {
    let lower = line.to_lowercase();
    if lower.contains("error") || lower.contains("failed") {
        "error"
    } else if lower.contains("warning") {
        "warn"
    } else if lower.contains("successfully") || lower.contains("buildid") {
        "success"
    } else {
        "info"
    }
}

/// Keeps the app above other windows while a person has to answer Steam Guard.
struct WindowPin<'a> {
    app: &'a AppHandle,
    pinned: bool,
}

impl<'a> WindowPin<'a> {
    fn new(app: &'a AppHandle) -> Self {
        Self { app, pinned: false }
    }

    fn pin(&mut self) {
        tray_manager::bring_main_window_to_front(self.app, true);
        self.pinned = true;
    }

    fn release(&mut self) {
        if self.pinned {
            tray_manager::set_main_window_always_on_top(self.app, false);
            self.pinned = false;
        }
    }
}

impl Drop for WindowPin<'_> {
    fn drop(&mut self) {
        self.release();
    }
}

struct SteamcmdObserver<'a> {
    context: &'a SteamcmdContext<'a>,
    credential: &'a SteamCredential<'a>,
    login: LoginTracker,
    prompts: GuardPromptTracker,
    waiting_since: Option<Instant>,
    window_pin: WindowPin<'a>,
    on_line: &'a mut dyn FnMut(&str),
}

impl SteamcmdObserver<'_> {
    fn guard_wait_expired(&self) -> bool {
        self.waiting_since
            .is_some_and(|since| since.elapsed() >= GUARD_ANSWER_LIMIT)
    }

    fn ask(&mut self, kind: &'static str, line: String) {
        self.window_pin.pin();
        self.waiting_since = Some(Instant::now());
        let _ = self.context.app.emit(
            "steam-guard-prompt",
            SteamGuardPromptEvent {
                run_id: self.context.control.run_id.clone(),
                prompt_type: kind.to_string(),
                message: line,
            },
        );
    }

    fn resolve(&mut self) {
        self.window_pin.release();
        self.waiting_since = None;
        let _ = self.context.app.emit(
            "steam-guard-resolved",
            serde_json::json!({ "runId": self.context.control.run_id }),
        );
    }
}

impl PtyObserver for SteamcmdObserver<'_> {
    fn on_line(&mut self, line: &str) {
        let shown = self.credential.redact(line);
        self.context.sink.emit("steam", log_level(line), &shown);
        self.login.observe(line);
        (self.on_line)(line);
        match self.prompts.observe(line) {
            GuardSignal::Prompt(kind) => self.ask(kind, shown),
            GuardSignal::Resolved => self.resolve(),
            GuardSignal::None => {}
        }
        if self.waiting_since.is_some() && !self.prompts.is_waiting() {
            self.waiting_since = None;
        }
    }

    fn should_stop(&self) -> bool {
        self.guard_wait_expired()
            || matches!(
                self.login.failure(),
                Some(LoginFailure::WrongPassword | LoginFailure::RateLimited)
            )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saved_session_never_carries_a_password() {
        assert_eq!(
            SteamCredential::SavedSession.login_args("builder"),
            ["+@ShutdownOnFailedCommand", "1", "+@NoPromptForPassword", "1", "+login", "builder"]
        );
        assert_eq!(
            SteamCredential::Password("s3cret").login_args("builder"),
            ["+login", "builder", "s3cret"]
        );
    }

    #[test]
    fn password_is_hidden_from_the_output() {
        let credential = SteamCredential::Password("s3cret");
        assert_eq!(credential.redact("password: s3cret"), "password: ********");
        assert_eq!(SteamCredential::Password("").redact("line"), "line");
    }
}
