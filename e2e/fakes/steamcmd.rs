// Stand-in for steamcmd.exe. Texts follow the strings found in Valve's steamconsole library.
use std::{env, fs, io::{self, Write}, path::PathBuf, process::exit, thread::sleep, time::Duration};

const ROOT: &str = "C:\\fake\\steam";

fn say(s: &str) { println!("{s}"); io::stdout().flush().ok(); }
fn part(s: &str) { print!("{s}"); io::stdout().flush().ok(); }
fn has(name: &str) -> bool { PathBuf::from(ROOT).join(name).exists() }
fn esc(s: &str) -> String { s.replace('\\', "\\\\").replace('"', "\\\"").replace(['\r', '\n', '\t'], " ") }
fn append(file: &str, line: String) {
    let mut f = fs::OpenOptions::new().create(true).append(true).open(PathBuf::from(ROOT).join(file)).unwrap();
    writeln!(f, "{line}").unwrap();
}
fn vdf(raw: &str, key: &str) -> Option<String> {
    raw.lines().find_map(|l| {
        let p: Vec<&str> = l.split('"').collect();
        (p.len() >= 4 && p[1].eq_ignore_ascii_case(key)).then(|| p[3].to_string())
    })
}
fn config_path() -> PathBuf { env::current_exe().unwrap().parent().unwrap().join("config").join("config.vdf") }
fn save_session(user: &str) {
    let p = config_path();
    fs::create_dir_all(p.parent().unwrap()).unwrap();
    fs::write(p, format!("\"InstallConfigStore\"\n{{\n\t\"Software\"\n\t{{\n\t\t\"Valve\"\n\t\t{{\n\t\t\t\"Steam\"\n\t\t\t{{\n\t\t\t\t\"Accounts\"\n\t\t\t\t{{\n\t\t\t\t\t\"{user}\"\n\t\t\t\t\t{{\n\t\t\t\t\t\t\"SteamID\"\t\t\"76561190000000001\"\n\t\t\t\t\t}}\n\t\t\t\t}}\n\t\t\t\t\"ConnectCache\"\n\t\t\t\t{{\n\t\t\t\t\t\"abc123\"\t\t\"00ff\"\n\t\t\t\t}}\n\t\t\t}}\n\t\t}}\n\t}}\n}}\n")).unwrap();
}
fn has_session(user: &str) -> bool {
    !has("expired") && fs::read_to_string(config_path()).map(|r| r.contains(&format!("\"{user}\""))).unwrap_or(false)
}
fn guard() {
    if has("no-guard") { return; }
    if has("guard-code") {
        part("Steam Guard code:");
        let mut s = String::new(); io::stdin().read_line(&mut s).ok();
        say("");
        if s.trim() != "ABCDE" { say("That Steam Guard code was invalid."); say("FAILED (Invalid Login Auth Code)"); exit(5); }
        return;
    }
    say("This account is protected by a Steam Guard mobile authenticator.");
    say("Please confirm the login in the Steam Mobile app on your phone.");
    part("Waiting for confirmation...");
    append("guard-prompts.jsonl", "{}".into());
    for _ in 0..600 { if has("approve") { say("OK"); return; } sleep(Duration::from_millis(100)); }
    say("FAILED (Timeout)"); exit(5);
}
fn login_ok(user: &str) {
    say(&format!("Logging in user '{user}' [U:1:1] to Steam Public...OK"));
    say("Waiting for client config...OK"); say("Waiting for user info...OK");
}
fn login(user: &str, pass: Option<&str>, no_prompt: bool) {
    let password = match pass {
        Some(p) => p.to_string(),
        None if has_session(user) => { say("Logging in using cached credentials."); login_ok(user); return; }
        None if no_prompt => {
            if has("expired") { say("Logging in using cached credentials."); say(&format!("Logging in user '{user}' [U:1:1] to Steam Public...FAILED (Expired)")); }
            else { say("Cached credentials not found."); say("FAILED (No cached credentials and @NoPromptForPassword is set)"); }
            exit(5);
        }
        None => { say("Cached credentials not found."); say(""); part("password: "); let mut s = String::new(); io::stdin().read_line(&mut s).ok(); say(""); s.trim().to_string() }
    };
    say("Logging in using username/password.");
    if password != "s3nha-falsa!" { say(&format!("Logging in user '{user}' [U:1:0] to Steam Public...FAILED (Invalid Password)")); exit(5); }
    guard();
    let _ = fs::remove_file(PathBuf::from(ROOT).join("expired"));
    save_session(user); login_ok(user);
}
fn build(path: &str) {
    let raw = fs::read_to_string(path).unwrap_or_else(|_| { say(&format!("ERROR! Failed to load build script {path}")); exit(6) });
    let app = vdf(&raw, "AppID").unwrap_or_default();
    let live = vdf(&raw, "SetLive").unwrap_or_default();
    say(&format!("Starting AppID {app} build (flags 0x0)."));
    let mut depots = Vec::new();
    for l in raw.lines() {
        let p: Vec<&str> = l.split('"').collect();
        if p.len() < 4 || !p[3].to_lowercase().ends_with(".vdf") { continue; }
        let d = fs::read_to_string(p[3]).unwrap_or_default();
        let root = vdf(&d, "ContentRoot").unwrap_or_default();
        say(&format!("Building depot {}...", p[1]));
        for pct in [20, 60, 100] { say(&format!("Uploading content... ({pct}%)")); sleep(Duration::from_millis(250)); }
        let info = fs::read_to_string(PathBuf::from(&root).join("build-info.json")).unwrap_or_else(|_| "null".into());
        depots.push(format!("{{\"depot\":\"{}\",\"root\":\"{}\",\"content\":{}}}", p[1], esc(&root), info.trim()));
    }
    if ["default", "public"].contains(&live.as_str()) { say(&format!("ERROR! Failed to commit build for AppID {app} : Access Denied")); exit(6); }
    if has("fail-commit") { say(&format!("ERROR! Failed to commit build for AppID {app} : Failure")); exit(6); }
    let n = fs::read_to_string(PathBuf::from(ROOT).join("uploads.jsonl")).map(|r| r.lines().count()).unwrap_or(0) + 27_800_001;
    append("uploads.jsonl", format!("{{\"app\":\"{app}\",\"setLive\":\"{live}\",\"desc\":\"{}\",\"preview\":\"{}\",\"buildId\":\"{n}\",\"depots\":[{}]}}", esc(&vdf(&raw, "Desc").unwrap_or_default()), vdf(&raw, "Preview").unwrap_or_default(), depots.join(",")));
    say(&format!("Successfully finished AppID {app} build (BuildID {n})."));
}
fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    append("calls.jsonl", format!("{{\"args\":[{}]}}", args.iter().map(|a| format!("\"{}\"", esc(a))).collect::<Vec<_>>().join(",")));
    say("Redirecting stderr to 'C:\\fake\\steam\\logs\\stderr.txt'"); say("[  0%] Checking for available updates..."); say("[----] Verifying installation..."); say("Steam Console Client (c) Valve Corporation - version 1766000000"); say("-- type 'quit' to exit --"); say("Loading Steam API...OK");
    let mut no_prompt = false; let mut i = 0;
    while i < args.len() {
        let mut vals = Vec::new(); let cmd = args[i].clone(); i += 1;
        while i < args.len() && !args[i].starts_with('+') { vals.push(args[i].clone()); i += 1; }
        match cmd.as_str() {
            "+@NoPromptForPassword" => no_prompt = vals.first().is_some_and(|v| v == "1"),
            "+login" => login(&vals[0], vals.get(1).map(String::as_str), no_prompt),
            "+run_app_build" => build(&vals[0]),
            _ => {}
        }
    }
}
