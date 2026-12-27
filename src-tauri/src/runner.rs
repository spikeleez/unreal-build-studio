use crate::models::LogLineEvent;
use chrono::Local;
use portable_pty::{native_pty_system, CommandBuilder, PtySize};
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};

#[cfg(windows)]
use std::os::windows::io::AsRawHandle;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
#[cfg(windows)]
use windows_sys::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, TerminateJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[cfg(windows)]
pub struct JobGuard {
    handle: HANDLE,
}

#[cfg(windows)]
unsafe impl Send for JobGuard {}
#[cfg(windows)]
unsafe impl Sync for JobGuard {}

#[cfg(windows)]
impl JobGuard {
    pub fn new() -> Option<Self> {
        unsafe {
            let handle = CreateJobObjectW(std::ptr::null(), std::ptr::null());
            if handle.is_null() {
                return None;
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
            let res = SetInformationJobObject(
                handle,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const _,
                std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if res == 0 {
                CloseHandle(handle);
                return None;
            }
            Some(Self { handle })
        }
    }

    pub fn assign_pid_handle(&self, process_handle: HANDLE) {
        unsafe {
            let _ = AssignProcessToJobObject(self.handle, process_handle);
        }
    }

    pub fn terminate_all(&self) {
        unsafe {
            let _ = TerminateJobObject(self.handle, 1);
        }
    }
}

#[cfg(windows)]
impl Drop for JobGuard {
    fn drop(&mut self) {
        unsafe {
            if !self.handle.is_null() {
                CloseHandle(self.handle);
            }
        }
    }
}

pub struct ActiveRunControl {
    pub run_id: String,
    pub cancelled: Arc<AtomicBool>,
    pub active_pid: Arc<Mutex<Option<u32>>>,
    #[cfg(windows)]
    pub active_job: Arc<Mutex<Option<Arc<JobGuard>>>>,
    pub pty_writer: Arc<Mutex<Option<Box<dyn Write + Send>>>>,
    environment: Mutex<Vec<(String, String)>>,
}

impl ActiveRunControl {
    pub fn new(run_id: String) -> Self {
        Self {
            run_id,
            cancelled: Arc::new(AtomicBool::new(false)),
            active_pid: Arc::new(Mutex::new(None)),
            #[cfg(windows)]
            active_job: Arc::new(Mutex::new(None)),
            pty_writer: Arc::new(Mutex::new(None)),
            environment: Mutex::new(Vec::new()),
        }
    }

    pub fn set_environment(&self, vars: Vec<(String, String)>) {
        if let Ok(mut guard) = self.environment.lock() {
            *guard = vars;
        }
    }

    pub fn environment(&self) -> Vec<(String, String)> {
        self.environment
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_default()
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::SeqCst);
        #[cfg(windows)]
        if let Ok(mut guard) = self.active_job.lock() {
            if let Some(job) = guard.take() {
                job.terminate_all();
            }
        }
        if let Ok(guard) = self.active_pid.lock() {
            if let Some(pid) = *guard {
                let mut kill_cmd = Command::new("taskkill");
                kill_cmd.args(["/F", "/T", "/PID", &pid.to_string()]);
                #[cfg(windows)]
                kill_cmd.creation_flags(CREATE_NO_WINDOW);
                let _ = kill_cmd.output();
            }
        }
        if let Ok(mut w) = self.pty_writer.lock() {
            if let Some(writer) = w.as_mut() {
                let _ = writer.write_all(b"\x03quit\r\n");
                let _ = writer.flush();
            }
            *w = None;
        }
    }

    pub fn send_pty_input(&self, input: &str) -> Result<(), String> {
        let mut guard = self
            .pty_writer
            .lock()
            .map_err(|_| "Lock error no terminal interativo".to_string())?;
        if let Some(writer) = guard.as_mut() {
            let line = format!("{}\r\n", input.trim());
            writer
                .write_all(line.as_bytes())
                .map_err(|e| format!("Falha enviando entrada para steamcmd: {e}"))?;
            writer
                .flush()
                .map_err(|e| format!("Falha no flush para steamcmd: {e}"))?;
            Ok(())
        } else {
            Err("Nenhum processo interativo aguardando entrada no momento.".to_string())
        }
    }
}

pub struct LogSink {
    app: AppHandle,
    run_id: String,
    file: Mutex<Option<File>>,
}

impl LogSink {
    pub fn new(app: AppHandle, run_id: String, log_path: &Path) -> Self {
        if let Some(parent) = log_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let file = OpenOptions::new()
            .create(true)
            .write(true)
            .truncate(true)
            .open(log_path)
            .ok();
        Self {
            app,
            run_id,
            file: Mutex::new(file),
        }
    }

    pub fn emit(&self, stage: &str, level: &str, text: &str) {
        let ts = Local::now().format("%H:%M:%S").to_string();
        if let Ok(mut fguard) = self.file.lock() {
            if let Some(f) = fguard.as_mut() {
                let _ = writeln!(f, "[{ts}] [{stage}] [{level}] {text}");
            }
        }
        let payload = LogLineEvent {
            run_id: self.run_id.clone(),
            timestamp: ts,
            stage: stage.to_string(),
            level: level.to_string(),
            text: text.to_string(),
        };
        let _ = self.app.emit("pipeline-log", payload);
    }
}

pub fn classify_unreal_line(line: &str) -> &'static str {
    let lower = line.to_lowercase();
    if lower.contains("error:")
        || lower.contains("fatal error")
        || lower.contains("automationexception")
        || lower.contains("build failed")
        || lower.contains("cook failed")
        || lower.contains("exitcode=") && !lower.contains("exitcode=0")
        || lower.contains("failed with exit code")
    {
        "error"
    } else if lower.contains("warning:") || lower.contains("logcompile: warning") {
        "warn"
    } else if line.contains("**********") || lower.contains("build succeeded") {
        "stage"
    } else {
        "info"
    }
}

pub fn run_streaming_cmd_line(
    cmd_line: &str,
    working_dir: Option<&Path>,
    stage: &str,
    sink: &LogSink,
    control: &ActiveRunControl,
) -> Result<i32, String> {
    run_streaming_cmd_line_with_env(cmd_line, working_dir, stage, sink, control, &[])
}

pub fn run_streaming_cmd_line_with_env(
    cmd_line: &str,
    working_dir: Option<&Path>,
    stage: &str,
    sink: &LogSink,
    control: &ActiveRunControl,
    extra_env: &[(String, String)],
) -> Result<i32, String> {
    if control.cancelled.load(Ordering::SeqCst) {
        return Err("Execução cancelada pelo usuário.".to_string());
    }

    sink.emit(stage, "cmd", cmd_line);

    let mut cmd = Command::new("cmd.exe");
    #[cfg(windows)]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
        cmd.raw_arg(format!("/D /S /C \"{cmd_line}\""));
    }
    if let Some(dir) = working_dir {
        cmd.current_dir(dir);
    }
    cmd.envs(control.environment());
    cmd.envs(extra_env.iter().cloned());
    cmd.stdout(Stdio::piped()).stderr(Stdio::piped());

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Falha ao iniciar processo ({stage}): {e}"))?;

    let pid = child.id();
    if let Ok(mut guard) = control.active_pid.lock() {
        *guard = Some(pid);
    }

    #[cfg(windows)]
    let job_arc = JobGuard::new().map(Arc::new);
    #[cfg(windows)]
    if let Some(ref job) = job_arc {
        job.assign_pid_handle(child.as_raw_handle() as HANDLE);
        if let Ok(mut guard) = control.active_job.lock() {
            *guard = Some(Arc::clone(job));
        }
    }

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let (tx, rx) = std::sync::mpsc::channel::<(bool, String)>();

    let t_out = stdout.map(|out| {
        let tx_out = tx.clone();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(out);
            let mut buf = Vec::new();
            while let Ok(n) = reader.read_until(b'\n', &mut buf) {
                if n == 0 {
                    break;
                }
                let line = String::from_utf8_lossy(&buf)
                    .trim_end_matches(&['\r', '\n'][..])
                    .to_string();
                let _ = tx_out.send((false, line));
                buf.clear();
            }
        })
    });

    let t_err = stderr.map(|err| {
        let tx_err = tx.clone();
        std::thread::spawn(move || {
            let mut reader = BufReader::new(err);
            let mut buf = Vec::new();
            while let Ok(n) = reader.read_until(b'\n', &mut buf) {
                if n == 0 {
                    break;
                }
                let line = String::from_utf8_lossy(&buf)
                    .trim_end_matches(&['\r', '\n'][..])
                    .to_string();
                let _ = tx_err.send((true, line));
                buf.clear();
            }
        })
    });

    drop(tx);

    for (is_err, line) in rx {
        if line.is_empty() {
            continue;
        }
        let mut level = classify_unreal_line(&line);
        if is_err && level == "info" {
            level = "warn";
        }
        sink.emit(stage, level, &line);
    }

    if let Some(h) = t_out {
        let _ = h.join();
    }
    if let Some(h) = t_err {
        let _ = h.join();
    }

    let status = child
        .wait()
        .map_err(|e| format!("Erro aguardando processo: {e}"))?;

    if let Ok(mut guard) = control.active_pid.lock() {
        *guard = None;
    }
    #[cfg(windows)]
    if let Ok(mut guard) = control.active_job.lock() {
        *guard = None;
    }

    if control.cancelled.load(Ordering::SeqCst) {
        return Err("Execução cancelada pelo usuário.".to_string());
    }

    Ok(status.code().unwrap_or(-1))
}

fn strip_ansi_sequences(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\x1b' {
            if let Some(&next) = chars.peek() {
                if next == '[' {
                    chars.next();
                    for ch in chars.by_ref() {
                        if ('@'..='~').contains(&ch) {
                            break;
                        }
                    }
                    continue;
                } else if next == ']' {
                    chars.next();
                    while let Some(ch) = chars.next() {
                        if ch == '\x07' {
                            break;
                        }
                        if ch == '\x1b' && chars.peek() == Some(&'\\') {
                            chars.next();
                            break;
                        }
                    }
                    continue;
                }
            }
        }
        if c != '\x00' {
            out.push(c);
        }
    }
    out
}

/// Follows an interactive process through its output.
pub trait PtyObserver {
    fn on_line(&mut self, line: &str);

    /// Polled while the process runs; `true` ends it early.
    fn should_stop(&self) -> bool {
        false
    }
}

impl<F: FnMut(&str)> PtyObserver for F {
    fn on_line(&mut self, line: &str) {
        self(line);
    }
}

#[allow(clippy::too_many_arguments)]
pub fn run_steamcmd_pty<O: PtyObserver>(
    steamcmd_exe: &Path,
    working_dir: &Path,
    args: &[String],
    redacted_cmd_preview: &str,
    stage: &str,
    sink: &LogSink,
    control: &ActiveRunControl,
    observer: &mut O,
) -> Result<i32, String> {
    if control.cancelled.load(Ordering::SeqCst) {
        return Err("Execução cancelada pelo usuário.".to_string());
    }

    sink.emit(stage, "cmd", redacted_cmd_preview);
    run_pty_command(steamcmd_exe, working_dir, args, control, observer)
}

/// Returns `-1` when the observer ended the process.
pub fn run_pty_command<O: PtyObserver>(
    exe_path: &Path,
    working_dir: &Path,
    args: &[String],
    control: &ActiveRunControl,
    observer: &mut O,
) -> Result<i32, String> {
    if control.cancelled.load(Ordering::SeqCst) {
        return Err("Execução cancelada pelo usuário.".to_string());
    }

    let pty_system = native_pty_system();
    let pair = pty_system
        .openpty(PtySize {
            rows: 40,
            cols: 160,
            pixel_width: 0,
            pixel_height: 0,
        })
        .map_err(|e| format!("Falha criando ConPTY para steamcmd: {e}"))?;

    let mut cmd = CommandBuilder::new(exe_path);
    cmd.cwd(working_dir);
    for (key, value) in control.environment() {
        cmd.env(key, value);
    }
    for a in args {
        cmd.arg(a);
    }

    let mut child = pair
        .slave
        .spawn_command(cmd)
        .map_err(|e| format!("Falha iniciando steamcmd.exe: {e}"))?;

    drop(pair.slave);

    if let Some(pid) = child.process_id() {
        if let Ok(mut guard) = control.active_pid.lock() {
            *guard = Some(pid);
        }
    }

    let writer = pair
        .master
        .take_writer()
        .map_err(|e| format!("Falha abrindo stdin do ConPTY: {e}"))?;
    if let Ok(mut guard) = control.pty_writer.lock() {
        *guard = Some(writer);
    }

    let reader = pair
        .master
        .try_clone_reader()
        .map_err(|e| format!("Falha abrindo stdout do ConPTY: {e}"))?;

    let mut master_opt = Some(pair.master);

    let (tx, rx) = std::sync::mpsc::channel::<Vec<u8>>();
    let reader_handle = std::thread::spawn(move || {
        let mut r = reader;
        let mut buf = [0u8; 4096];
        loop {
            match r.read(&mut buf) {
                Ok(0) | Err(_) => break,
                Ok(n) => {
                    if tx.send(buf[..n].to_vec()).is_err() {
                        break;
                    }
                }
            }
        }
    });

    let mut raw_utf8_tail: Vec<u8> = Vec::new();
    let mut pending = String::new();
    let mut last_prompt_sent = String::new();

    let mut process_bytes = |bytes: &[u8], observer: &mut O| {
        raw_utf8_tail.extend_from_slice(bytes);
        let valid_len = match std::str::from_utf8(&raw_utf8_tail) {
            Ok(_) => raw_utf8_tail.len(),
            Err(e) => {
                if e.error_len().is_none() {
                    e.valid_up_to()
                } else {
                    raw_utf8_tail.len()
                }
            }
        };
        if valid_len == 0 {
            return;
        }
        let chunk = String::from_utf8_lossy(&raw_utf8_tail[..valid_len]).to_string();
        raw_utf8_tail.drain(..valid_len);

        let clean_chunk = strip_ansi_sequences(&chunk);
        pending.push_str(&clean_chunk);

        while let Some(pos) = pending.find(['\n', '\r']) {
            let line = pending[..pos].trim().to_string();
            pending.drain(..=pos);
            if !line.is_empty() && line != last_prompt_sent {
                observer.on_line(&line);
            }
            if !line.is_empty() && last_prompt_sent == line {
                last_prompt_sent.clear();
            }
        }

        // Check partial prompt (steamcmd often prints "Steam Guard code:" without newline)
        let tail = pending.trim();
        if !tail.is_empty() && tail != last_prompt_sent {
            let lower = tail.to_lowercase();
            let waiting_done = lower.contains("waiting for confirmation...ok")
                || lower.contains("waiting for client config...ok")
                || lower.contains("waiting for user info...ok");
            if !waiting_done
                && (lower.contains("steam guard code")
                    || lower.contains("two-factor code")
                    || lower.contains("enter the current code")
                    || lower.contains("mobile app")
                    || lower.contains("confirm the login")
                    || lower.contains("waiting for confirmation")
                    || lower.ends_with("password:"))
            {
                last_prompt_sent = tail.to_string();
                observer.on_line(tail);
            }
        }
    };

    let mut exited_at: Option<std::time::Instant> = None;
    let mut exit_code: i32 = -1;
    let mut interrupted = false;

    loop {
        match rx.recv_timeout(std::time::Duration::from_millis(60)) {
            Ok(bytes) => {
                process_bytes(&bytes, observer);
                while let Ok(more) = rx.try_recv() {
                    process_bytes(&more, observer);
                }
            }
            Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {}
            Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => {
                if exited_at.is_none() {
                    if let Ok(status) = child.wait() {
                        exit_code = status.exit_code() as i32;
                    }
                }
                break;
            }
        }

        if control.cancelled.load(Ordering::SeqCst)
            || (exited_at.is_none() && observer.should_stop())
        {
            interrupted = true;
            let _ = child.kill();
            if let Ok(mut guard) = control.pty_writer.lock() {
                *guard = None;
            }
            drop(master_opt.take());
            let cancel_deadline =
                std::time::Instant::now() + std::time::Duration::from_millis(800);
            while std::time::Instant::now() < cancel_deadline {
                match rx.recv_timeout(std::time::Duration::from_millis(40)) {
                    Ok(bytes) => process_bytes(&bytes, observer),
                    Err(std::sync::mpsc::RecvTimeoutError::Timeout) => continue,
                    Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
                }
            }
            break;
        }

        if exited_at.is_none() {
            if let Ok(Some(status)) = child.try_wait() {
                exit_code = status.exit_code() as i32;
                exited_at = Some(std::time::Instant::now());
                // Drop writer and ClosePseudoConsole (pair.master) so conhost.exe flushes
                // and closes stdout instead of deadlocking reader_handle.
                if let Ok(mut guard) = control.pty_writer.lock() {
                    *guard = None;
                }
                drop(master_opt.take());
            }
        } else if let Some(ts) = exited_at {
            if ts.elapsed() >= std::time::Duration::from_secs(3) {
                break;
            }
        }
    }

    if !raw_utf8_tail.is_empty() {
        let rest = String::from_utf8_lossy(&raw_utf8_tail).to_string();
        raw_utf8_tail.clear();
        pending.push_str(&strip_ansi_sequences(&rest));
    }

    let rem = pending.trim().to_string();
    if !rem.is_empty() && rem != last_prompt_sent {
        observer.on_line(&rem);
    }

    drop(master_opt.take());
    if let Ok(mut guard) = control.pty_writer.lock() {
        *guard = None;
    }
    if exited_at.is_none() && !interrupted {
        let _ = reader_handle.join();
    } else {
        drop(rx);
    }

    if let Ok(mut guard) = control.active_pid.lock() {
        *guard = None;
    }

    if control.cancelled.load(Ordering::SeqCst) {
        return Err("Upload Steam cancelado pelo usuário.".to_string());
    }

    Ok(exit_code)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    #[cfg(windows)]
    #[test]
    fn conpty_exits_promptly_without_hanging_on_child_exit() {
        let control = ActiveRunControl::new("test-pty-exit".to_string());
        let args = vec![
            "/D".to_string(),
            "/C".to_string(),
            "echo Successfully finished AppID 480000 build (BuildID 12345678). && echo Unloading Steam API...OK".to_string(),
        ];
        let mut collected = Vec::new();
        let started = Instant::now();
        let code = run_pty_command(
            Path::new("cmd.exe"),
            Path::new("."),
            &args,
            &control,
            &mut |line: &str| collected.push(line.to_string()),
        )
        .expect("ConPTY command should finish without hanging");

        assert_eq!(code, 0);
        assert!(
            started.elapsed().as_secs() < 5,
            "ConPTY waited too long after process exit: {:?}",
            started.elapsed()
        );
        assert!(
            collected.iter().any(|l| l.contains("BuildID 12345678")),
            "expected BuildID line in output: {:?}",
            collected
        );
    }
}
