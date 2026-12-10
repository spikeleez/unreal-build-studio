use crate::storage;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{
    AppHandle, Manager, Monitor, PhysicalPosition, PhysicalSize, Position, Size, WebviewWindow,
    WindowEvent,
};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WindowGeometry {
    pub width: f64,
    pub height: f64,
    #[serde(default)]
    pub maximized: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct PixelRect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

pub type WindowGeometryMap = BTreeMap<String, WindowGeometry>;

pub struct WindowStateStore {
    data_dir: PathBuf,
    geometries: Mutex<WindowGeometryMap>,
}

impl WindowStateStore {
    pub fn load(data_dir: PathBuf) -> Self {
        let geometries = storage::load_window_states(&data_dir).unwrap_or_default();
        Self {
            data_dir,
            geometries: Mutex::new(geometries),
        }
    }
}

fn is_valid_extent(width: f64, height: f64) -> bool {
    width.is_finite() && height.is_finite() && width >= 1.0 && height >= 1.0
}

/// Shrinks a saved logical size so it fits inside the monitor work area.
pub fn fit_to_work_area(
    saved: WindowGeometry,
    work_area_width: f64,
    work_area_height: f64,
) -> Option<(f64, f64)> {
    if !is_valid_extent(saved.width, saved.height)
        || !is_valid_extent(work_area_width, work_area_height)
    {
        return None;
    }
    Some((
        saved.width.min(work_area_width).round(),
        saved.height.min(work_area_height).round(),
    ))
}

pub fn centered_origin(work_area: PixelRect, width: u32, height: u32) -> (i32, i32) {
    let free_x = work_area.width.saturating_sub(width) / 2;
    let free_y = work_area.height.saturating_sub(height) / 2;
    (work_area.x + free_x as i32, work_area.y + free_y as i32)
}

fn work_area_of(monitor: &Monitor) -> PixelRect {
    let area = monitor.work_area();
    PixelRect {
        x: area.position.x,
        y: area.position.y,
        width: area.size.width,
        height: area.size.height,
    }
}

fn resolve_monitor(win: &WebviewWindow) -> Option<Monitor> {
    win.current_monitor()
        .ok()
        .flatten()
        .or_else(|| win.app_handle().primary_monitor().ok().flatten())
}

fn logical_geometry(win: &WebviewWindow, size: PhysicalSize<u32>) -> Option<WindowGeometry> {
    if size.width == 0 || size.height == 0 {
        return None;
    }
    let scale = win.scale_factor().unwrap_or(1.0).max(f64::MIN_POSITIVE);
    Some(WindowGeometry {
        width: f64::from(size.width) / scale,
        height: f64::from(size.height) / scale,
        maximized: false,
    })
}

fn record_normal_size(win: &WebviewWindow, size: PhysicalSize<u32>) {
    if win.is_maximized().unwrap_or(false) || win.is_minimized().unwrap_or(false) {
        return;
    }
    let Some(geometry) = logical_geometry(win, size) else {
        return;
    };
    let store = win.app_handle().state::<WindowStateStore>();
    let Ok(mut geometries) = store.geometries.lock() else {
        return;
    };
    let entry = geometries.entry(win.label().to_string()).or_insert(geometry);
    entry.width = geometry.width;
    entry.height = geometry.height;
}

/// Restores the last saved size (never the position), centers the window on its monitor
/// and keeps the size up to date while the window is resized.
pub fn restore_and_track(win: &WebviewWindow) {
    let saved = {
        let store = win.app_handle().state::<WindowStateStore>();
        store
            .geometries
            .lock()
            .ok()
            .and_then(|g| g.get(win.label()).copied())
    };

    if let Some(monitor) = resolve_monitor(win) {
        let work_area = work_area_of(&monitor);
        let scale = monitor.scale_factor().max(f64::MIN_POSITIVE);

        if let Some((width, height)) = saved.and_then(|geometry| {
            fit_to_work_area(
                geometry,
                f64::from(work_area.width) / scale,
                f64::from(work_area.height) / scale,
            )
        }) {
            let _ = win.set_size(Size::Physical(PhysicalSize::new(
                (width * scale).round() as u32,
                (height * scale).round() as u32,
            )));
        }

        if let Ok(outer) = win.outer_size() {
            let (x, y) = centered_origin(work_area, outer.width, outer.height);
            let _ = win.set_position(Position::Physical(PhysicalPosition::new(x, y)));
        }
    }

    if saved.is_some_and(|geometry| geometry.maximized) {
        let _ = win.maximize();
    }

    let tracked = win.clone();
    win.on_window_event(move |event| {
        if let WindowEvent::Resized(size) = event {
            record_normal_size(&tracked, *size);
        }
    });
}

pub fn persist(app: &AppHandle, label: &str) {
    let Some(win) = app.get_webview_window(label) else {
        return;
    };
    let maximized = win.is_maximized().unwrap_or(false);
    let inner = win.inner_size().ok();
    if let Some(size) = inner {
        record_normal_size(&win, size);
    }
    let current = inner.and_then(|size| logical_geometry(&win, size));

    let store = app.state::<WindowStateStore>();
    let snapshot = {
        let Ok(mut geometries) = store.geometries.lock() else {
            return;
        };
        if !geometries.contains_key(label) {
            let Some(fallback) = current else {
                return;
            };
            geometries.insert(label.to_string(), fallback);
        }
        if let Some(entry) = geometries.get_mut(label) {
            entry.maximized = maximized;
        }
        geometries.clone()
    };
    let _ = storage::save_window_states(&store.data_dir, &snapshot);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn geometry(width: f64, height: f64) -> WindowGeometry {
        WindowGeometry {
            width,
            height,
            maximized: false,
        }
    }

    #[test]
    fn fit_keeps_size_that_fits() {
        assert_eq!(
            fit_to_work_area(geometry(1400.0, 860.0), 1920.0, 1040.0),
            Some((1400.0, 860.0))
        );
    }

    #[test]
    fn fit_shrinks_to_smaller_monitor() {
        assert_eq!(
            fit_to_work_area(geometry(2400.0, 1300.0), 1536.0, 824.0),
            Some((1536.0, 824.0))
        );
    }

    #[test]
    fn fit_rejects_invalid_values() {
        assert_eq!(fit_to_work_area(geometry(0.0, 700.0), 1920.0, 1040.0), None);
        assert_eq!(fit_to_work_area(geometry(f64::NAN, 700.0), 1920.0, 1040.0), None);
        assert_eq!(fit_to_work_area(geometry(1280.0, 720.0), 0.0, 1040.0), None);
    }

    #[test]
    fn centered_origin_respects_work_area_offset() {
        let work_area = PixelRect {
            x: 1920,
            y: 40,
            width: 2560,
            height: 1400,
        };
        assert_eq!(centered_origin(work_area, 1280, 720), (1920 + 640, 40 + 340));
    }

    #[test]
    fn centered_origin_pins_oversized_window_to_work_area_corner() {
        let work_area = PixelRect {
            x: -1920,
            y: 0,
            width: 1920,
            height: 1040,
        };
        assert_eq!(centered_origin(work_area, 2000, 1200), (-1920, 0));
    }
}
