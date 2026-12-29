use super::SyncObserver;
use std::io::{Read, Write};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::time::Duration;

const POLL_INTERVAL: Duration = Duration::from_millis(120);
const PROGRESS_STEP: u8 = 10;
/// Steps that git and git-lfs report as `<label>: NN% (x/y)`.
const PROGRESS_LABELS: &[(&str, &str)] = &[
    ("Updating files:", "Copiando arquivos"),
    ("Filtering content:", "Baixando arquivos Git LFS"),
    ("Downloading LFS objects:", "Baixando arquivos Git LFS"),
];

pub(super) const CANCELLED: &str = "Execução cancelada pelo usuário.";

/// Runs a git command that may take minutes: logs its progress and stops it when the run is cancelled.
pub(super) fn run_observed(
    mut cmd: Command,
    args: &[&str],
    observer: &mut dyn SyncObserver,
) -> Result<(), String> {
    if observer.is_cancelled() {
        return Err(CANCELLED.to_string());
    }
    cmd.env("GIT_TERMINAL_PROMPT", "0")
        .env("LC_ALL", "C")
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = cmd.spawn().map_err(|e| format!("Falha ao executar git: {e}"))?;

    let (sender, lines) = mpsc::channel();
    // git-lfs reports its progress on the regular output, which has nothing else worth showing.
    if let Some(stdout) = child.stdout.take() {
        let sender = sender.clone();
        std::thread::spawn(move || forward_lines(stdout, |line| parse_progress(&line).is_none() || sender.send(line).is_ok()));
    }
    if let Some(stderr) = child.stderr.take() {
        let sender = sender.clone();
        std::thread::spawn(move || forward_lines(stderr, |line| sender.send(line).is_ok()));
    }
    drop(sender);

    let mut messages: Vec<String> = Vec::new();
    let mut progress = ProgressLog::default();
    loop {
        match lines.recv_timeout(POLL_INTERVAL) {
            Ok(line) => match parse_progress(&line) {
                Some((label, percent)) => progress.report(label, percent, observer),
                None => messages.push(line),
            },
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }
        if observer.is_cancelled() {
            kill_process_tree(&mut child);
            return Err(CANCELLED.to_string());
        }
    }

    let status = child.wait().map_err(|e| format!("Erro aguardando processo Git: {e}"))?;
    if status.success() {
        Ok(())
    } else {
        Err(messages.join("\n").trim().to_string())
    }
}

/// Feeds `input` to a command and returns everything it printed.
pub(super) fn run_with_input(mut cmd: Command, input: Vec<u8>) -> Result<Vec<u8>, String> {
    let mut child = cmd
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Falha ao executar git: {e}"))?;
    // Written from another thread: the command answers while it still reads.
    let writer = child.stdin.take().map(|mut stdin| std::thread::spawn(move || stdin.write_all(&input)));
    let output = child.wait_with_output().map_err(|e| format!("Erro aguardando processo Git: {e}"))?;
    if let Some(writer) = writer {
        let _ = writer.join();
    }
    if output.status.success() {
        Ok(output.stdout)
    } else {
        Err(String::from_utf8_lossy(&output.stderr).trim().to_string())
    }
}

/// Git separates progress updates with `\r` and messages with `\n`. Stops when `forward` returns false.
fn forward_lines(mut output: impl Read, mut forward: impl FnMut(String) -> bool) {
    let mut buffer = [0u8; 4096];
    let mut pending: Vec<u8> = Vec::new();
    while let Ok(read) = output.read(&mut buffer) {
        if read == 0 {
            break;
        }
        for &byte in &buffer[..read] {
            if byte != b'\n' && byte != b'\r' {
                pending.push(byte);
                continue;
            }
            if !pending.is_empty() && !forward(String::from_utf8_lossy(&pending).to_string()) {
                return;
            }
            pending.clear();
        }
    }
    if !pending.is_empty() {
        forward(String::from_utf8_lossy(&pending).to_string());
    }
}

fn parse_progress(line: &str) -> Option<(&'static str, u8)> {
    let (rest, label) = PROGRESS_LABELS
        .iter()
        .find_map(|(prefix, label)| line.trim_start().strip_prefix(prefix).map(|rest| (rest, *label)))?;
    let percent = rest.split('%').next()?.trim().parse().ok()?;
    Some((label, percent))
}

#[derive(Default)]
pub(super) struct ProgressLog {
    label: &'static str,
    next_percent: u8,
}

impl ProgressLog {
    pub(super) fn report(&mut self, label: &'static str, percent: u8, observer: &mut dyn SyncObserver) {
        if self.label != label {
            self.label = label;
            self.next_percent = PROGRESS_STEP;
        }
        if percent >= self.next_percent {
            observer.log("info", &format!("{label}: {percent}%"));
            self.next_percent = (percent / PROGRESS_STEP + 1) * PROGRESS_STEP;
        }
    }
}

/// Git for Windows runs behind a launcher and spawns `git-lfs`, so the whole tree has to go.
#[cfg(windows)]
fn kill_process_tree(child: &mut Child) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let _ = Command::new("taskkill")
        .args(["/F", "/T", "/PID", &child.id().to_string()])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    let _ = child.kill();
    let _ = child.wait();
}

#[cfg(not(windows))]
fn kill_process_tree(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn progress_lines_are_told_apart_from_messages() {
        assert_eq!(parse_progress("Updating files:  42% (420/1000)"), Some(("Copiando arquivos", 42)));
        assert_eq!(
            parse_progress("Filtering content: 100% (12/12), 1.20 GiB | 30 MiB/s, done."),
            Some(("Baixando arquivos Git LFS", 100))
        );
        assert_eq!(parse_progress("fatal: not a git repository"), None);
        assert_eq!(parse_progress("Updating files: done"), None);
    }

    #[test]
    fn carriage_returns_split_progress_updates() {
        let mut received: Vec<String> = Vec::new();
        forward_lines(&b"Updating files:  1%\rUpdating files:  2%\r\nHEAD is now at abc"[..], |line| {
            received.push(line);
            true
        });
        assert_eq!(received, ["Updating files:  1%", "Updating files:  2%", "HEAD is now at abc"]);
    }
}
