/// How steamcmd was asked to sign in. Every sign-in with the password makes Steam issue a new
/// Steam Guard approval, so runs use the saved session and the password only creates it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LoginMethod {
    SavedSession,
    Password,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LoginFailure {
    SessionExpired,
    WrongPassword,
    GuardRejected,
    GuardTimedOut,
    RateLimited,
    AccountInUse,
    NoConnection,
    Refused(String),
}

impl LoginFailure {
    /// True when only a new sign-in with the password can fix a saved session.
    pub fn needs_new_login(&self) -> bool {
        matches!(self, LoginFailure::SessionExpired | LoginFailure::Refused(_))
    }

    pub fn message(&self) -> String {
        match self {
            LoginFailure::SessionExpired => {
                "A sessão da Steam expirou. Conecte a conta de novo para voltar a enviar.".to_string()
            }
            LoginFailure::WrongPassword => {
                "A Steam recusou o usuário ou a senha. Confira os dados e conecte de novo.".to_string()
            }
            LoginFailure::GuardRejected => {
                "O código do Steam Guard não foi aceito. Conecte de novo com um código novo.".to_string()
            }
            LoginFailure::GuardTimedOut => {
                "O Steam Guard não foi aprovado a tempo. Conecte de novo e aprove no app da Steam."
                    .to_string()
            }
            LoginFailure::RateLimited => {
                "A Steam bloqueou novos logins por excesso de tentativas. Aguarde pelo menos 30 minutos e tente de novo."
                    .to_string()
            }
            LoginFailure::AccountInUse => {
                "A Steam encerrou o login porque a mesma conta entrou em outro lugar. Deixe o Steam fechado até o envio terminar ou use uma conta só para builds."
                    .to_string()
            }
            LoginFailure::NoConnection => {
                "Sem conexão com a Steam. A sessão continua salva: tente de novo em alguns minutos.".to_string()
            }
            LoginFailure::Refused(reason) => {
                format!("A Steam recusou o login ({reason}). Conecte a conta de novo.")
            }
        }
    }
}

/// Reasons printed by steamcmd (its `EResult` names), checked in order.
const KNOWN_REASONS: &[(&str, LoginFailure)] = &[
    ("rate limit", LoginFailure::RateLimited),
    ("too many logon attempts", LoginFailure::RateLimited),
    ("throttle", LoginFailure::RateLimited),
    ("session replaced", LoginFailure::AccountInUse),
    ("logged in elsewhere", LoginFailure::AccountInUse),
    ("two-factor", LoginFailure::GuardRejected),
    ("login auth code", LoginFailure::GuardRejected),
    ("account logon denied", LoginFailure::GuardRejected),
    ("no connection", LoginFailure::NoConnection),
    ("service unavailable", LoginFailure::NoConnection),
    ("try another cm", LoginFailure::NoConnection),
    ("busy", LoginFailure::NoConnection),
    ("timeout", LoginFailure::NoConnection),
    ("invalid password", LoginFailure::WrongPassword),
    ("no cached credentials", LoginFailure::SessionExpired),
    ("password reentry", LoginFailure::SessionExpired),
    ("access denied", LoginFailure::SessionExpired),
    ("expired", LoginFailure::SessionExpired),
    ("revoked", LoginFailure::SessionExpired),
    ("logged off", LoginFailure::SessionExpired),
    ("not logged on", LoginFailure::SessionExpired),
];

const SESSION_MISSING_MARKERS: &[&str] = &[
    "cached credentials not found",
    "no cached credentials",
    "cached credential is invalid",
    "invalid cached credentials",
];

const SIGNED_IN_MARKERS: &[&str] = &[
    "waiting for client config...ok",
    "waiting for user info...ok",
    "logged in ok",
];

fn classify_reason(reason: &str, method: LoginMethod, waiting_guard: bool) -> LoginFailure {
    let lower = reason.to_lowercase();
    let known = KNOWN_REASONS
        .iter()
        .find(|(marker, _)| lower.contains(marker))
        .map(|(_, failure)| failure.clone());
    match (known, method) {
        (Some(LoginFailure::NoConnection), _) if waiting_guard && lower.contains("timeout") => {
            LoginFailure::GuardTimedOut
        }
        // No password or code was sent, so Steam is refusing the saved token.
        (
            Some(LoginFailure::WrongPassword | LoginFailure::GuardRejected),
            LoginMethod::SavedSession,
        ) => LoginFailure::SessionExpired,
        (Some(LoginFailure::SessionExpired), LoginMethod::Password) | (None, _) => {
            LoginFailure::Refused(reason.to_string())
        }
        (Some(failure), _) => failure,
    }
}

fn reason_after<'a>(line: &'a str, marker: &str) -> Option<&'a str> {
    let start = line.to_ascii_lowercase().find(marker)? + marker.len();
    let reason = line[start..].trim();
    (!reason.is_empty()).then_some(reason)
}

/// Extracts the reason of `FAILED (reason)`, `ERROR (reason)` and the older
/// `Login Failure: reason` and `FAILED login with result code reason`.
fn refusal_reason(line: &str) -> Option<&str> {
    ["failed (", "error ("]
        .iter()
        .find_map(|marker| reason_after(line, marker))
        .map(|rest| rest.strip_suffix(')').unwrap_or(rest))
        .or_else(|| reason_after(line, "login failure:"))
        .or_else(|| reason_after(line, "login with result code"))
        .map(|reason| reason.trim_end_matches('.').trim())
}

/// Follows the sign-in of one steamcmd process through its output.
#[derive(Debug)]
pub struct LoginTracker {
    method: LoginMethod,
    signed_in: bool,
    awaiting_result: bool,
    waiting_guard: bool,
    failure: Option<LoginFailure>,
    disconnect: Option<LoginFailure>,
    expires_at: Option<String>,
}

impl LoginTracker {
    pub fn new(method: LoginMethod) -> Self {
        Self {
            method,
            signed_in: false,
            awaiting_result: false,
            waiting_guard: false,
            failure: None,
            disconnect: None,
            expires_at: None,
        }
    }

    pub fn observe(&mut self, line: &str) {
        let trimmed = line.trim();
        let lower = trimmed.to_ascii_lowercase();

        if let Some(expiry) = reason_after(trimmed, "token expires at") {
            let expiry = expiry.split(". ").next().unwrap_or(expiry);
            self.expires_at = Some(expiry.trim_end_matches('.').to_string());
            return;
        }
        if lower.contains("disconnected from steam with result") {
            let reason = trimmed
                .rsplit_once('(')
                .map(|(_, rest)| rest.trim_end_matches([')', '.']))
                .unwrap_or_default();
            self.disconnect = Some(classify_reason(reason, self.method, false));
            return;
        }
        if self.signed_in {
            return;
        }

        if lower.contains("steam mobile app") || lower.contains("waiting for confirmation") {
            self.waiting_guard = true;
        }
        let is_login_line = lower.contains("logging in user");
        let finished_ok = (is_login_line && lower.ends_with("ok"))
            || (self.awaiting_result && lower == "ok")
            || SIGNED_IN_MARKERS.iter().any(|marker| lower.contains(marker));
        if finished_ok {
            self.signed_in = true;
            self.failure = None;
            return;
        }
        if is_login_line {
            self.awaiting_result = true;
        }

        if self.method == LoginMethod::SavedSession
            && SESSION_MISSING_MARKERS.iter().any(|marker| lower.contains(marker))
        {
            self.failure = Some(LoginFailure::SessionExpired);
        } else if lower.contains("timed out waiting for confirmation") {
            self.failure = Some(LoginFailure::GuardTimedOut);
        } else if lower.contains("steam guard code was invalid") {
            self.failure = Some(LoginFailure::GuardRejected);
        } else if let Some(reason) = refusal_reason(trimmed) {
            self.failure = Some(classify_reason(reason, self.method, self.waiting_guard));
        }
    }

    pub fn is_signed_in(&self) -> bool {
        self.signed_in
    }

    /// Why Steam did not accept this sign-in. `None` while it is pending and after it succeeds.
    pub fn failure(&self) -> Option<&LoginFailure> {
        self.failure.as_ref()
    }

    /// Why Steam dropped the connection after the sign-in, if it did.
    pub fn disconnect(&self) -> Option<&LoginFailure> {
        self.disconnect.as_ref()
    }

    pub fn expires_at(&self) -> Option<&str> {
        self.expires_at.as_deref()
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GuardSignal {
    None,
    Prompt(&'static str),
    Resolved,
}

/// Turns steamcmd output into "ask the person" and "answered" signals, once per question.
#[derive(Debug, Default)]
pub struct GuardPromptTracker {
    active: Option<&'static str>,
    retry_pending: bool,
}

impl GuardPromptTracker {
    pub fn is_waiting(&self) -> bool {
        self.active.is_some()
    }

    pub fn observe(&mut self, line: &str) -> GuardSignal {
        let lower = line.to_lowercase();

        if lower.contains("invalid")
            || lower.contains("incorrect")
            || lower.contains("two-factor code mismatch")
            || lower.contains("rate limit")
            || (lower.contains("failed") && lower.contains("login"))
        {
            self.retry_pending = true;
            self.active = None;
        }

        if self.active.is_some()
            && (lower.contains("waiting for confirmation...ok")
                || lower.contains("waiting for client config...ok")
                || lower.contains("waiting for user info...ok")
                || lower.contains("logged in ok")
                || lower.contains("starting appid")
                || lower.contains("building depot"))
        {
            self.active = None;
            self.retry_pending = false;
            return GuardSignal::Resolved;
        }

        let is_waiting_line_done = lower.contains("...ok")
            || lower.contains("...failed")
            || lower.contains("...denied");
        if is_waiting_line_done {
            return GuardSignal::None;
        }

        let detected_prompt: Option<&'static str> = if lower.contains("steam guard code")
            || lower.contains("two-factor code")
            || lower.contains("enter the current code")
        {
            Some("code")
        } else if lower.contains("please confirm the login")
            || lower.contains("steam mobile app")
            || (lower.contains("waiting for confirmation") && self.active.is_none())
        {
            Some("mobile_confirm")
        } else if lower.ends_with("password:") {
            Some("password")
        } else {
            None
        };

        if let Some(kind) = detected_prompt {
            if self.retry_pending || self.active != Some(kind) {
                self.active = Some(kind);
                self.retry_pending = false;
                return GuardSignal::Prompt(kind);
            }
        }

        GuardSignal::None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn track(method: LoginMethod, lines: &[&str]) -> LoginTracker {
        let mut tracker = LoginTracker::new(method);
        for line in lines {
            tracker.observe(line);
        }
        tracker
    }

    #[test]
    fn saved_session_signs_in_without_prompting() {
        let lines = [
            "Loading Steam API...OK",
            "Logging in using cached credentials.",
            "Logging in user 'builder' [U:1:1234] to Steam Public...OK",
            "Waiting for client config...OK",
            "Waiting for user info...OK",
        ];
        let tracker = track(LoginMethod::SavedSession, &lines);
        assert!(tracker.is_signed_in());
        assert_eq!(tracker.failure(), None);

        let mut prompts = GuardPromptTracker::default();
        assert!(lines.iter().all(|line| prompts.observe(line) == GuardSignal::None));
    }

    #[test]
    fn missing_or_refused_token_needs_a_new_login() {
        for lines in [
            &["Cached credentials not found.", "FAILED (No cached credentials and @NoPromptForPassword is set)"][..],
            &["Logging in user 'builder' [U:1:0] to Steam Public...FAILED (Invalid Password)"][..],
            &["Logging in user 'builder' to Steam Public...ERROR (Expired)"][..],
            &["Logging in user 'builder' to Steam Public...", "FAILED (Account logon denied, need two-factor code)"][..],
            &["Login Failure: Invalid Password"][..],
        ] {
            let tracker = track(LoginMethod::SavedSession, lines);
            assert_eq!(tracker.failure(), Some(&LoginFailure::SessionExpired), "{lines:?}");
            assert!(!tracker.is_signed_in());
        }
    }

    #[test]
    fn network_and_throttling_never_ask_for_a_new_login() {
        for (reason, expected) in [
            ("No Connection", LoginFailure::NoConnection),
            ("Service Unavailable", LoginFailure::NoConnection),
            ("Timeout", LoginFailure::NoConnection),
            ("Rate Limit Exceeded", LoginFailure::RateLimited),
            ("Too many logon attempts", LoginFailure::RateLimited),
            ("Logged In Elsewhere", LoginFailure::AccountInUse),
        ] {
            let line = format!("Logging in user 'builder' to Steam Public...FAILED ({reason})");
            let tracker = track(LoginMethod::SavedSession, &[&line]);
            assert_eq!(tracker.failure(), Some(&expected), "{reason}");
            assert!(!expected.needs_new_login());
        }
    }

    #[test]
    fn password_login_reports_its_own_failures() {
        let with_password = |reason: &str| {
            let line = format!("Logging in user 'builder' to Steam Public...ERROR ({reason})");
            track(LoginMethod::Password, &[&line]).failure().cloned()
        };
        assert_eq!(with_password("Invalid Password"), Some(LoginFailure::WrongPassword));
        assert_eq!(with_password("Two-factor code mismatch"), Some(LoginFailure::GuardRejected));
        assert_eq!(
            with_password("Account Disabled"),
            Some(LoginFailure::Refused("Account Disabled".to_string()))
        );

        let approved_after_missing_cache = track(
            LoginMethod::Password,
            &[
                "Cached credentials not found.",
                "Logging in using username/password.",
                "Logging in user 'builder' [U:1:0] to Steam Public...",
                "Please confirm the login in the Steam Mobile app on your phone.",
                "Waiting for confirmation...OK",
                "OK",
            ],
        );
        assert!(approved_after_missing_cache.is_signed_in());
        assert_eq!(approved_after_missing_cache.failure(), None);
    }

    #[test]
    fn unanswered_confirmation_is_a_guard_timeout() {
        for last in ["ERROR (Timeout)", "Timed out waiting for confirmation."] {
            let tracker = track(
                LoginMethod::Password,
                &["Please confirm the login in the Steam Mobile app on your phone.", "Waiting for confirmation...", last],
            );
            assert_eq!(tracker.failure(), Some(&LoginFailure::GuardTimedOut), "{last}");
        }
    }

    #[test]
    fn a_drop_after_the_sign_in_is_kept_apart_from_login_failures() {
        let tracker = track(
            LoginMethod::SavedSession,
            &[
                "Logging in user 'builder' to Steam Public...OK",
                "steamcmd has been disconnected from steam with result 34 (Session Replaced)",
                "ERROR! Failed to commit build for AppID 480000 : Failure",
            ],
        );
        assert_eq!(tracker.failure(), None);
        assert_eq!(tracker.disconnect(), Some(&LoginFailure::AccountInUse));
    }

    #[test]
    fn expiry_warning_is_not_a_failure() {
        let tracker = track(
            LoginMethod::SavedSession,
            &[
                "Warning: Login token expires at Sat Jul 11 10:20:30 2027",
                "If using cached credentials, this may indicate your client cannot renew its token.",
                "Logging in user 'builder' to Steam Public...OK",
            ],
        );
        assert!(tracker.is_signed_in());
        assert_eq!(tracker.expires_at(), Some("Sat Jul 11 10:20:30 2027"));
        assert_eq!(tracker.failure(), None);
    }

    #[test]
    fn steam_guard_mobile_confirm_does_not_prompt_twice_and_resolves_on_ok() {
        let mut prompts = GuardPromptTracker::default();
        assert_eq!(
            prompts.observe("Please confirm the login in the Steam Mobile app on your phone."),
            GuardSignal::Prompt("mobile_confirm")
        );
        assert_eq!(prompts.observe("Waiting for confirmation..."), GuardSignal::None);
        assert!(prompts.is_waiting());
        assert_eq!(prompts.observe("Waiting for confirmation...OK"), GuardSignal::Resolved);
        assert_eq!(prompts.observe("Waiting for user info...OK"), GuardSignal::None);
        assert!(!prompts.is_waiting());
    }

    #[test]
    fn a_refused_code_asks_again() {
        let mut prompts = GuardPromptTracker::default();
        assert_eq!(prompts.observe("Steam Guard code:"), GuardSignal::Prompt("code"));
        assert_eq!(prompts.observe("Steam Guard code:"), GuardSignal::None);
        assert_eq!(prompts.observe("That Steam Guard code was invalid."), GuardSignal::Prompt("code"));
    }
}
