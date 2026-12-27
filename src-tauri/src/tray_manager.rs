use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::webview::WebviewWindowBuilder;
use tauri::{
    App, AppHandle, Emitter, Manager, Monitor, PhysicalPosition, PhysicalSize, Position, Size,
    State, WebviewUrl, WebviewWindow, WindowEvent,
};

use crate::models::CloseBehavior;
use crate::{storage, window_state, AppState};

pub const MAIN_TRAY_ID: &str = "main-tray";
pub const TRAY_WIDTH_LOGICAL: f64 = 316.0;
pub const TRAY_INITIAL_HEIGHT_LOGICAL: f64 = 340.0;
const TRAY_REOPEN_DEBOUNCE: Duration = Duration::from_millis(240);
const TRAY_FOCUS_GRACE: Duration = Duration::from_millis(450);
pub const NOTIFY_WIDTH_LOGICAL: f64 = 380.0;
pub const NOTIFY_INITIAL_HEIGHT_LOGICAL: f64 = 240.0;
pub const PROMPT_WIDTH_LOGICAL: f64 = 604.0;
pub const PROMPT_INITIAL_HEIGHT_LOGICAL: f64 = 470.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayPromptPayload {
    pub kind: String,
    pub profile_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayCommandEvent {
    pub action: String,
    pub profile_id: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrayOpenedEvent {
    pub pinned: bool,
}

pub struct TrayPopupState {
    last_hidden_at: Mutex<Option<Instant>>,
    last_shown_at: Mutex<Option<Instant>>,
    anchor_x: Mutex<Option<f64>>,
    height: Mutex<f64>,
    pinned: AtomicBool,
}

impl Default for TrayPopupState {
    fn default() -> Self {
        Self {
            last_hidden_at: Mutex::new(None),
            last_shown_at: Mutex::new(None),
            anchor_x: Mutex::new(None),
            height: Mutex::new(TRAY_INITIAL_HEIGHT_LOGICAL),
            pinned: AtomicBool::new(false),
        }
    }
}

impl TrayPopupState {
    fn elapsed_since(slot: &Mutex<Option<Instant>>) -> Option<Duration> {
        slot.lock().ok().and_then(|g| g.map(|ts| ts.elapsed()))
    }

    fn mark_shown(&self, anchor_x: Option<f64>) {
        if let Ok(mut guard) = self.last_shown_at.lock() {
            *guard = Some(Instant::now());
        }
        if let Ok(mut guard) = self.anchor_x.lock() {
            *guard = anchor_x;
        }
    }

    fn mark_hidden(&self) {
        if let Ok(mut guard) = self.last_hidden_at.lock() {
            *guard = Some(Instant::now());
        }
    }

    fn was_hidden_recently(&self) -> bool {
        Self::elapsed_since(&self.last_hidden_at)
            .map(|d| d < TRAY_REOPEN_DEBOUNCE)
            .unwrap_or(false)
    }

    fn is_within_focus_grace(&self) -> bool {
        Self::elapsed_since(&self.last_shown_at)
            .map(|d| d < TRAY_FOCUS_GRACE)
            .unwrap_or(false)
    }

    fn anchor_x(&self) -> Option<f64> {
        self.anchor_x.lock().ok().and_then(|g| *g)
    }

    fn height(&self) -> f64 {
        self.height
            .lock()
            .map(|h| *h)
            .unwrap_or(TRAY_INITIAL_HEIGHT_LOGICAL)
    }

    fn set_height(&self, height: f64) {
        if let Ok(mut guard) = self.height.lock() {
            *guard = height;
        }
    }

    pub fn is_pinned(&self) -> bool {
        self.pinned.load(Ordering::SeqCst)
    }

    pub fn set_pinned(&self, pinned: bool) {
        self.pinned.store(pinned, Ordering::SeqCst);
    }
}

#[cfg(target_os = "windows")]
pub fn apply_windows_autostart(enabled: bool) -> Result<(), String> {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_WRITE};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let subkey = "Software\\Microsoft\\Windows\\CurrentVersion\\Run";
    let value_name = "UnrealBuildStudio";

    if enabled {
        let exe = std::env::current_exe()
            .map_err(|e| format!("Não foi possível localizar o executável: {e}"))?;
        let (run_key, _) = hkcu
            .create_subkey(subkey)
            .map_err(|e| format!("Erro acessando chave de inicialização: {e}"))?;
        let cmd = format!("\"{}\" --tray", exe.to_string_lossy());
        run_key
            .set_value(value_name, &cmd)
            .map_err(|e| format!("Erro registrando inicialização automática: {e}"))?;
    } else if let Ok(run_key) = hkcu.open_subkey_with_flags(subkey, KEY_WRITE) {
        let _ = run_key.delete_value(value_name);
    }

    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn apply_windows_autostart(_enabled: bool) -> Result<(), String> {
    Ok(())
}

fn monitor_for_point(app: &AppHandle, point: Option<PhysicalPosition<f64>>) -> Option<Monitor> {
    if let Some(pt) = point {
        if let Ok(monitors) = app.available_monitors() {
            for m in monitors {
                let pos = m.position();
                let size = m.size();
                let x0 = pos.x as f64;
                let y0 = pos.y as f64;
                let x1 = x0 + size.width as f64;
                let y1 = y0 + size.height as f64;
                if pt.x >= x0 && pt.x <= x1 && pt.y >= y0 && pt.y <= y1 {
                    return Some(m);
                }
            }
        }
    }

    app.get_webview_window("main")
        .and_then(|w| w.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten())
}

fn position_bottom_right_on_monitor(
    win: &WebviewWindow,
    monitor: Option<&Monitor>,
    anchor_x: Option<f64>,
    width_logical: f64,
    height_logical: f64,
) {
    let fallback_mon = monitor
        .cloned()
        .or_else(|| win.current_monitor().ok().flatten())
        .or_else(|| win.app_handle().primary_monitor().ok().flatten());

    let Some(mon) = fallback_mon else {
        return;
    };

    let scale = mon.scale_factor().max(1.0);
    let wa = mon.work_area();
    let wa_left = wa.position.x;
    let wa_top = wa.position.y;
    let wa_right = wa.position.x + wa.size.width as i32;
    let wa_bottom = wa.position.y + wa.size.height as i32;

    let max_h_logical = ((wa.size.height as f64) / scale - 20.0).max(240.0);
    let clamped_h_logical = height_logical.clamp(160.0, max_h_logical);

    let phys_w = (width_logical * scale).round() as i32;
    let phys_h = (clamped_h_logical * scale).round() as i32;
    let margin = (2.0 * scale).round() as i32;

    let desired_x = match anchor_x {
        Some(ax) => ax.round() as i32 - phys_w / 2,
        None => wa_right - phys_w - margin,
    };
    let min_x = wa_left + margin;
    let max_x = (wa_right - phys_w - margin).max(min_x);
    let x = desired_x.clamp(min_x, max_x);

    let desired_y = wa_bottom - phys_h - margin;
    let min_y = wa_top + margin;
    let y = desired_y.max(min_y);

    let _ = win.set_size(Size::Physical(PhysicalSize::new(
        phys_w.max(1) as u32,
        phys_h.max(1) as u32,
    )));
    let _ = win.set_position(Position::Physical(PhysicalPosition::new(x, y)));
}

fn center_window_on_monitor(
    win: &WebviewWindow,
    width_logical: f64,
    height_logical: f64,
) {
    let monitor = win
        .app_handle()
        .get_webview_window("main")
        .and_then(|w| w.current_monitor().ok().flatten())
        .or_else(|| win.current_monitor().ok().flatten())
        .or_else(|| win.app_handle().primary_monitor().ok().flatten());

    let Some(mon) = monitor else {
        return;
    };

    let scale = mon.scale_factor().max(1.0);
    let wa = mon.work_area();
    let max_h_logical = ((wa.size.height as f64) / scale - 32.0).max(280.0);
    let clamped_h_logical = height_logical.clamp(220.0, max_h_logical);

    let phys_w = (width_logical * scale).round() as i32;
    let phys_h = (clamped_h_logical * scale).round() as i32;

    let x = wa.position.x + ((wa.size.width as i32 - phys_w) / 2).max(0);
    let y = wa.position.y + ((wa.size.height as i32 - phys_h) / 2).max(0);

    let _ = win.set_size(Size::Physical(PhysicalSize::new(
        phys_w.max(1) as u32,
        phys_h.max(1) as u32,
    )));
    let _ = win.set_position(Position::Physical(PhysicalPosition::new(x, y)));
}

#[cfg(windows)]
fn force_foreground_hwnd(hwnd: windows_sys::Win32::Foundation::HWND) {
    use windows_sys::Win32::System::Threading::{AttachThreadInput, GetCurrentThreadId};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        BringWindowToTop, GetForegroundWindow, GetWindowThreadProcessId, IsIconic,
        SetForegroundWindow, ShowWindow, SW_RESTORE,
    };
    if hwnd.is_null() {
        return;
    }
    unsafe {
        if IsIconic(hwnd) != 0 {
            ShowWindow(hwnd, SW_RESTORE);
        }
        let fg = GetForegroundWindow();
        let current_tid = GetCurrentThreadId();
        let fg_tid = if !fg.is_null() {
            GetWindowThreadProcessId(fg, std::ptr::null_mut())
        } else {
            0
        };
        let attached =
            fg_tid != 0 && fg_tid != current_tid && AttachThreadInput(current_tid, fg_tid, 1) != 0;
        BringWindowToTop(hwnd);
        SetForegroundWindow(hwnd);
        if attached {
            AttachThreadInput(current_tid, fg_tid, 0);
        }
    }
}

/// Restores the main window (even from minimized or hidden-in-tray state) and elevates it
/// in front of all other windows on screen. When `keep_always_on_top` is true, the window
/// stays pinned above other windows until `set_main_window_always_on_top(app, false)` is called.
pub fn bring_main_window_to_front(app: &AppHandle, keep_always_on_top: bool) {
    let app_handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(tray_win) = app_handle.get_webview_window("tray") {
            let _ = tray_win.hide();
        }
        if let Some(prompt_win) = app_handle.get_webview_window("prompt") {
            let _ = prompt_win.hide();
        }
        if let Some(main_win) = app_handle.get_webview_window("main") {
            let _ = main_win.unminimize();
            let _ = main_win.show();
            let _ = main_win.set_always_on_top(true);
            #[cfg(windows)]
            if let Ok(raw_hwnd) = main_win.hwnd() {
                force_foreground_hwnd(raw_hwnd.0 as windows_sys::Win32::Foundation::HWND);
            }
            let _ = main_win.set_focus();
            let _ = main_win.request_user_attention(Some(tauri::UserAttentionType::Critical));
            if !keep_always_on_top {
                let _ = main_win.set_always_on_top(false);
            }
        }
    });
}

pub fn set_main_window_always_on_top(app: &AppHandle, always_on_top: bool) {
    let app_handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        if let Some(main_win) = app_handle.get_webview_window("main") {
            let _ = main_win.set_always_on_top(always_on_top);
            if !always_on_top {
                let _ = main_win.request_user_attention(None);
            }
        }
    });
}

pub fn show_main_window_inner(app: &AppHandle) {
    if let Some(tray_win) = app.get_webview_window("tray") {
        let _ = tray_win.hide();
    }
    if let Some(prompt_win) = app.get_webview_window("prompt") {
        let _ = prompt_win.hide();
    }
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.unminimize();
        let _ = main_win.show();
        let _ = main_win.set_focus();
    }
    crate::app_updater::trigger_reopen_check_if_stale(app.clone());
}

pub fn hide_main_to_tray_inner(app: &AppHandle) {
    window_state::persist(app, "main");
    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.hide();
    }
}

fn perform_exit_sequence(app: &AppHandle, apply_pending_update: bool) {
    let st = app.state::<AppState>();
    st.allow_exit.store(true, Ordering::SeqCst);
    window_state::persist(app, "main");

    if apply_pending_update {
        for label in ["main", "tray", "notify", "prompt"] {
            if let Some(w) = app.get_webview_window(label) {
                let _ = w.hide();
            }
        }
        let _ = app.remove_tray_by_id(MAIN_TRAY_ID);
        let app_clone = app.clone();
        tauri::async_runtime::spawn_blocking(move || {
            if !crate::app_updater::try_install_pending_on_exit(&app_clone) {
                app_clone.exit(0);
            }
        });
    } else {
        let _ = app.remove_tray_by_id(MAIN_TRAY_ID);
        st.release_single_instance();
        app.exit(0);
    }
}

fn hide_tray_popup_inner(app: &AppHandle) {
    if let Some(tray_win) = app.get_webview_window("tray") {
        if tray_win.is_visible().unwrap_or(false) {
            let _ = app.emit_to("tray", "tray-closed", ());
        }
        let _ = tray_win.hide();
    }
    if let Some(popup) = app.try_state::<TrayPopupState>() {
        popup.mark_hidden();
    }
}

fn handle_tray_focus_lost(app: &AppHandle) {
    let Some(popup) = app.try_state::<TrayPopupState>() else {
        hide_tray_popup_inner(app);
        return;
    };

    if popup.is_pinned() {
        return;
    }

    // The shell briefly reclaims focus after the tray icon click; take it back instead of closing.
    if popup.is_within_focus_grace() {
        if let Some(tray_win) = app.get_webview_window("tray") {
            let _ = tray_win.set_focus();
        }
        return;
    }

    hide_tray_popup_inner(app);
}

fn toggle_tray_popup(app: &AppHandle, click_pos: Option<PhysicalPosition<f64>>) {
    let Some(tray_win) = app.get_webview_window("tray") else {
        return;
    };
    let popup = app.state::<TrayPopupState>();

    if tray_win.is_visible().unwrap_or(false) {
        hide_tray_popup_inner(app);
        return;
    }

    if popup.was_hidden_recently() {
        return;
    }

    let anchor_x = click_pos.map(|p| p.x);
    let monitor = monitor_for_point(app, click_pos);
    position_bottom_right_on_monitor(
        &tray_win,
        monitor.as_ref(),
        anchor_x,
        TRAY_WIDTH_LOGICAL,
        popup.height(),
    );

    popup.mark_shown(anchor_x);
    let _ = app.emit(
        "tray-opened",
        TrayOpenedEvent {
            pinned: popup.is_pinned(),
        },
    );
    let _ = tray_win.show();
    let _ = tray_win.set_focus();
}

fn build_aux_window(
    app: &App,
    label: &str,
    url: &str,
    width: f64,
    height: f64,
    focus_on_create: bool,
) -> tauri::Result<WebviewWindow> {
    let win = WebviewWindowBuilder::new(app, label, WebviewUrl::App(url.into()))
        .title("Unreal Build Studio")
        .inner_size(width, height)
        .transparent(true)
        .decorations(false)
        .resizable(false)
        .skip_taskbar(true)
        .always_on_top(true)
        .shadow(false)
        .focused(focus_on_create)
        .visible(false)
        .build()?;

    let _ = win.set_icon(tauri::include_image!("icons/window-icon.png"));
    Ok(win)
}

pub fn setup_tray_and_windows(app: &App) -> tauri::Result<()> {
    app.manage(TrayPopupState::default());

    let app_handle = app.handle().clone();
    let state = app.state::<AppState>();
    let settings = storage::load_settings(&state.data_dir)
        .unwrap_or_else(|_| storage::default_global_settings());
    let launch_with_tray_flag = std::env::args().any(|a| a == "--tray");
    // A restart repeats the arguments of the launch before it, and a reset ends with the app open.
    let start_in_tray =
        !state.started_from_reset && (launch_with_tray_flag || settings.start_in_tray);

    if let Some(main_win) = app.get_webview_window("main") {
        let _ = main_win.set_icon(tauri::include_image!("icons/window-icon.png"));
        window_state::restore_and_track(&main_win);
        let _ = main_win.set_zoom(settings.appearance.webview_zoom_factor());

        let main_app_handle = app_handle.clone();
        main_win.on_window_event(move |event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let st = main_app_handle.state::<AppState>();
                if !st.allow_exit.load(Ordering::SeqCst) {
                    api.prevent_close();
                    let cfg = storage::load_settings(&st.data_dir)
                        .unwrap_or_else(|_| storage::default_global_settings());
                    let has_active_run = st.has_active_run();

                    match cfg.close_behavior {
                        CloseBehavior::Tray => {
                            hide_main_to_tray_inner(&main_app_handle);
                        }
                        CloseBehavior::Exit if !has_active_run => {
                            let should_apply_update = cfg.auto_install_on_exit
                                && crate::app_updater::has_pending_update(&main_app_handle);
                            perform_exit_sequence(&main_app_handle, should_apply_update);
                        }
                        _ => {
                            show_main_window_inner(&main_app_handle);
                            let _ = main_app_handle.emit("app-close-requested", ());
                        }
                    }
                }
            }
        });

        if !start_in_tray {
            let _ = main_win.show();
            let _ = main_win.set_focus();
        }
    }

    if let Ok(tray_win) = build_aux_window(
        app,
        "tray",
        "index.html?view=tray",
        TRAY_WIDTH_LOGICAL,
        TRAY_INITIAL_HEIGHT_LOGICAL,
        true,
    ) {
        let tray_app_handle = app_handle.clone();
        let tray_win_clone = tray_win.clone();
        tray_win.on_window_event(move |event| match event {
            WindowEvent::Focused(false) => {
                handle_tray_focus_lost(&tray_app_handle);
            }
            WindowEvent::CloseRequested { api, .. } => {
                api.prevent_close();
                let _ = tray_win_clone.hide();
            }
            _ => {}
        });
    }

    if let Ok(notify_win) = build_aux_window(
        app,
        "notify",
        "index.html?view=notify",
        NOTIFY_WIDTH_LOGICAL,
        NOTIFY_INITIAL_HEIGHT_LOGICAL,
        false,
    ) {
        let notify_win_clone = notify_win.clone();
        notify_win.on_window_event(move |event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = notify_win_clone.hide();
            }
        });
    }

    if let Ok(prompt_win) = build_aux_window(
        app,
        "prompt",
        "index.html?view=prompt",
        PROMPT_WIDTH_LOGICAL,
        PROMPT_INITIAL_HEIGHT_LOGICAL,
        true,
    ) {
        let prompt_win_clone = prompt_win.clone();
        prompt_win.on_window_event(move |event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = prompt_win_clone.hide();
            }
        });
    }

    if app.tray_by_id(MAIN_TRAY_ID).is_none() {
        TrayIconBuilder::with_id(MAIN_TRAY_ID)
            .icon(tauri::include_image!("icons/window-icon.png"))
            .tooltip("Unreal Build Studio — Pronto")
            .show_menu_on_left_click(false)
            .on_tray_icon_event(|tray, event| {
                let app_h = tray.app_handle();
                match event {
                    TrayIconEvent::Click {
                        button: MouseButton::Left | MouseButton::Right,
                        button_state: MouseButtonState::Up,
                        position,
                        ..
                    } => {
                        toggle_tray_popup(app_h, Some(position));
                    }
                    TrayIconEvent::DoubleClick {
                        button: MouseButton::Left,
                        ..
                    } => {
                        show_main_window_inner(app_h);
                    }
                    _ => {}
                }
            })
            .build(app)?;
    }

    Ok(())
}

fn build_tooltip_from_snapshot(snapshot: &serde_json::Value) -> String {
    let is_en = snapshot
        .get("language")
        .and_then(|v| v.as_str())
        .map(|l| l == "en")
        .unwrap_or(false);
    let is_running = snapshot
        .get("isRunning")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    let has_failed = snapshot
        .get("lastError")
        .and_then(|v| v.as_str())
        .map(|s| !s.is_empty())
        .unwrap_or(false);
    let profile_name = snapshot
        .get("activeProfile")
        .and_then(|p| p.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("Unreal Build Studio");

    if is_running {
        let stage = snapshot
            .get("stage")
            .and_then(|v| v.as_str())
            .unwrap_or(if is_en { "Running" } else { "Executando" });
        let pct = snapshot
            .get("percent")
            .and_then(|v| v.as_u64())
            .unwrap_or(0);
        format!("Unreal Build Studio — {stage} ({pct}%) · {profile_name}")
    } else if has_failed {
        let fail_lbl = if is_en { "Failed" } else { "Falha" };
        format!("Unreal Build Studio — {fail_lbl} · {profile_name}")
    } else {
        let ready_lbl = if is_en { "Ready" } else { "Pronto" };
        format!("Unreal Build Studio — {ready_lbl} · {profile_name}")
    }
}

#[tauri::command]
pub fn sync_tray_snapshot(
    app: AppHandle,
    state: State<'_, AppState>,
    snapshot: serde_json::Value,
) -> Result<(), String> {
    if let Ok(mut guard) = state.tray_snapshot.lock() {
        *guard = Some(snapshot.clone());
    }
    if let Some(tray) = app.tray_by_id(MAIN_TRAY_ID) {
        let tooltip = build_tooltip_from_snapshot(&snapshot);
        let _ = tray.set_tooltip(Some(tooltip));
    }
    let _ = app.emit("tray-snapshot-updated", snapshot);
    Ok(())
}

#[tauri::command]
pub fn get_tray_snapshot(state: State<'_, AppState>) -> Option<serde_json::Value> {
    state.tray_snapshot.lock().ok().and_then(|g| g.clone())
}

#[tauri::command]
pub fn show_main_window(app: AppHandle, target_screen: Option<String>) -> Result<(), String> {
    show_main_window_inner(&app);
    if let Some(screen) = target_screen {
        let _ = app.emit("tray-navigate", screen);
    }
    Ok(())
}

#[tauri::command]
pub fn hide_main_to_tray(app: AppHandle) -> Result<(), String> {
    hide_main_to_tray_inner(&app);
    Ok(())
}

#[tauri::command]
pub fn hide_tray_popup(app: AppHandle) -> Result<(), String> {
    hide_tray_popup_inner(&app);
    Ok(())
}

#[tauri::command]
pub fn set_tray_pinned(popup: State<'_, TrayPopupState>, pinned: bool) -> bool {
    popup.set_pinned(pinned);
    popup.is_pinned()
}

#[tauri::command]
pub fn resize_tray_popup(
    app: AppHandle,
    popup: State<'_, TrayPopupState>,
    height: f64,
) -> Result<(), String> {
    popup.set_height(height);
    if let Some(tray_win) = app.get_webview_window("tray") {
        let anchor_x = popup.anchor_x();
        let monitor = tray_win
            .current_monitor()
            .ok()
            .flatten()
            .or_else(|| app.primary_monitor().ok().flatten());
        position_bottom_right_on_monitor(
            &tray_win,
            monitor.as_ref(),
            anchor_x,
            TRAY_WIDTH_LOGICAL,
            height,
        );
    }
    Ok(())
}

#[tauri::command]
pub fn trigger_tray_command(
    app: AppHandle,
    action: String,
    profile_id: Option<String>,
) -> Result<(), String> {
    let _ = app.emit(
        "tray-command",
        TrayCommandEvent {
            action,
            profile_id,
        },
    );
    Ok(())
}

#[tauri::command]
pub fn open_prompt_window(
    app: AppHandle,
    state: State<'_, AppState>,
    kind: String,
    profile_id: Option<String>,
) -> Result<(), String> {
    hide_tray_popup_inner(&app);
    let payload = TrayPromptPayload { kind, profile_id };
    if let Ok(mut guard) = state.active_prompt.lock() {
        *guard = Some(payload.clone());
    }

    if let Some(prompt_win) = app.get_webview_window("prompt") {
        center_window_on_monitor(
            &prompt_win,
            PROMPT_WIDTH_LOGICAL,
            PROMPT_INITIAL_HEIGHT_LOGICAL,
        );
        let _ = app.emit("tray-prompt-open", payload);
        let _ = prompt_win.show();
        let _ = prompt_win.set_focus();
    }
    Ok(())
}

#[tauri::command]
pub fn get_active_prompt(state: State<'_, AppState>) -> Option<TrayPromptPayload> {
    state.active_prompt.lock().ok().and_then(|g| g.clone())
}

#[tauri::command]
pub fn resize_prompt_window(app: AppHandle, height: f64) -> Result<(), String> {
    if let Some(prompt_win) = app.get_webview_window("prompt") {
        center_window_on_monitor(&prompt_win, PROMPT_WIDTH_LOGICAL, height);
    }
    Ok(())
}

#[tauri::command]
pub fn hide_prompt_window(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if let Ok(mut guard) = state.active_prompt.lock() {
        *guard = None;
    }
    if let Some(prompt_win) = app.get_webview_window("prompt") {
        let _ = prompt_win.hide();
    }
    Ok(())
}

#[tauri::command]
pub fn show_tray_notification(
    app: AppHandle,
    state: State<'_, AppState>,
    payload: serde_json::Value,
) -> Result<(), String> {
    if let Ok(mut guard) = state.active_notification.lock() {
        *guard = Some(payload.clone());
    }
    if let Some(notify_win) = app.get_webview_window("notify") {
        let monitor = app
            .get_webview_window("main")
            .and_then(|w| w.current_monitor().ok().flatten())
            .or_else(|| app.primary_monitor().ok().flatten());
        position_bottom_right_on_monitor(
            &notify_win,
            monitor.as_ref(),
            None,
            NOTIFY_WIDTH_LOGICAL,
            NOTIFY_INITIAL_HEIGHT_LOGICAL,
        );
        let _ = app.emit("tray-notification-updated", payload);
        let _ = notify_win.show();
    }
    Ok(())
}

#[tauri::command]
pub fn get_tray_notification(state: State<'_, AppState>) -> Option<serde_json::Value> {
    state
        .active_notification
        .lock()
        .ok()
        .and_then(|g| g.clone())
}

#[tauri::command]
pub fn resize_notify_window(app: AppHandle, height: f64) -> Result<(), String> {
    if let Some(notify_win) = app.get_webview_window("notify") {
        let monitor = notify_win
            .current_monitor()
            .ok()
            .flatten()
            .or_else(|| app.primary_monitor().ok().flatten());
        position_bottom_right_on_monitor(
            &notify_win,
            monitor.as_ref(),
            None,
            NOTIFY_WIDTH_LOGICAL,
            height,
        );
    }
    Ok(())
}

#[tauri::command]
pub fn hide_tray_notification(app: AppHandle, state: State<'_, AppState>) -> Result<(), String> {
    if let Ok(mut guard) = state.active_notification.lock() {
        *guard = None;
    }
    if let Some(notify_win) = app.get_webview_window("notify") {
        let _ = notify_win.hide();
    }
    Ok(())
}

#[tauri::command]
pub fn is_main_window_active(app: AppHandle) -> bool {
    if let Some(main_win) = app.get_webview_window("main") {
        let visible = main_win.is_visible().unwrap_or(false);
        let minimized = main_win.is_minimized().unwrap_or(false);
        let focused = main_win.is_focused().unwrap_or(false);
        return visible && !minimized && focused;
    }
    false
}

#[tauri::command]
pub fn exit_application(
    app: AppHandle,
    state: State<'_, AppState>,
    cancel_active: Option<bool>,
) -> Result<(), String> {
    let cancel = cancel_active.unwrap_or(false);
    if cancel {
        if let Ok(guard) = state.active_run.lock() {
            if let Some(ctrl) = guard.as_ref() {
                ctrl.cancel();
            }
        }
    }
    let has_active_run = state.has_active_run();
    let should_apply_update = !cancel
        && !has_active_run
        && crate::app_updater::has_pending_update(&app)
        && storage::load_settings(&state.data_dir)
            .map(|cfg| cfg.auto_install_on_exit)
            .unwrap_or(true);

    perform_exit_sequence(&app, should_apply_update);
    Ok(())
}
