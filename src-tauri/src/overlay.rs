//! The overlay is a standalone always-on-top window (like a companion app):
//! it no longer follows or hides with the game. The only link left is giving
//! keyboard focus back to the "Genshin Impact" window when going click-through.

use std::sync::{
    atomic::{AtomicBool, Ordering},
    Mutex,
};

/// Mini-map mode: a small square window in a corner instead of a full overlay.
pub static MINIMAP: AtomicBool = AtomicBool::new(false);

/// Where the user last dragged the mini-map, as a fraction of the area it
/// lives in (the game's client area on Windows, the monitor elsewhere), so it
/// survives the game window moving/resizing. None = default corner.
static MINI_POS: Mutex<Option<(f64, f64)>> = Mutex::new(None);

/// Side of the mini-map square for a given game/screen client size.
fn minimap_side(w: u32, h: u32) -> u32 {
    (w.min(h) as f64 * 0.34).round().clamp(240.0, 520.0) as u32
}

/// Where the user left it, else top-right below the game's own icon row;
/// always kept fully inside the area.
fn minimap_rect(x: i32, y: i32, w: u32, h: u32) -> (i32, i32, u32, u32) {
    let side = minimap_side(w, h);
    let (max_x, max_y) = ((w.saturating_sub(side)) as f64, (h.saturating_sub(side)) as f64);
    let (fx, fy) = MINI_POS.lock().unwrap().unwrap_or_else(|| {
        let margin = h as f64 * 0.02;
        ((max_x - margin) / max_x.max(1.0), h as f64 * 0.12 / max_y.max(1.0))
    });
    let px = (fx.clamp(0.0, 1.0) * max_x).round() as i32;
    let py = (fy.clamp(0.0, 1.0) * max_y).round() as i32;
    (x + px, y + py, side, side)
}

#[cfg(windows)]
fn game_area() -> Option<(i32, i32, u32, u32)> {
    imp::game_rect()
}

#[cfg(not(windows))]
fn game_area() -> Option<(i32, i32, u32, u32)> {
    None
}

/// The area the mini-map is placed in, in physical pixels.
fn mini_area(app: &tauri::AppHandle) -> Option<(i32, i32, u32, u32)> {
    if let Some(r) = game_area() {
        return Some(r);
    }
    use tauri::Manager;
    let monitor = app.get_webview_window("main")?.current_monitor().ok()??;
    let (p, s) = (monitor.position(), monitor.size());
    Some((p.x, p.y, s.width, s.height))
}

/// Called on every window move: while mini, store the position (relative to
/// its area). Moves we make ourselves land on the same spot, so they're no-ops.
pub fn remember_minimap_position(app: &tauri::AppHandle, pos: tauri::PhysicalPosition<i32>) {
    if !MINIMAP.load(Ordering::SeqCst) {
        return;
    }
    let Some((x, y, w, h)) = mini_area(app) else { return };
    let side = minimap_side(w, h);
    let (max_x, max_y) = ((w.saturating_sub(side)).max(1) as f64, (h.saturating_sub(side)).max(1) as f64);
    let fx = ((pos.x - x) as f64 / max_x).clamp(0.0, 1.0);
    let fy = ((pos.y - y) as f64 / max_y).clamp(0.0, 1.0);
    *MINI_POS.lock().unwrap() = Some((fx, fy));
}

#[cfg(windows)]
mod imp {
    use windows::{
        core::w,
        Win32::{
            Foundation::{HWND, POINT, RECT},
            Graphics::Gdi::ClientToScreen,
            UI::WindowsAndMessaging::{
                FindWindowW, GetClientRect, GetWindowLongPtrW, IsIconic, SetForegroundWindow, SetWindowLongPtrW,
                ShowWindow, GWL_EXSTYLE, SW_RESTORE, WS_EX_APPWINDOW, WS_EX_NOACTIVATE,
            },
        },
    };

    /// The game's client area, if it's running and not minimized.
    pub fn game_rect() -> Option<(i32, i32, u32, u32)> {
        find_game().and_then(client_rect)
    }

    fn find_game() -> Option<HWND> {
        let hwnd = unsafe { FindWindowW(None, w!("Genshin Impact")) }.ok()?;
        if hwnd.0.is_null() || unsafe { IsIconic(hwnd) }.as_bool() {
            return None;
        }
        Some(hwnd)
    }

    /// Client-area rectangle (x, y, w, h) in physical screen pixels.
    fn client_rect(hwnd: HWND) -> Option<(i32, i32, u32, u32)> {
        let mut rect = RECT::default();
        unsafe { GetClientRect(hwnd, &mut rect) }.ok()?;
        let mut origin = POINT { x: 0, y: 0 };
        if !unsafe { ClientToScreen(hwnd, &mut origin) }.as_bool() {
            return None;
        }
        let (w, h) = ((rect.right - rect.left) as u32, (rect.bottom - rect.top) as u32);
        (w > 0 && h > 0).then_some((origin.x, origin.y, w, h))
    }

    /// Gives keyboard focus back to the game, if it is running — restoring
    /// it first if exclusive fullscreen minimised it when we took the keyboard.
    pub fn focus_game() {
        let Ok(hwnd) = (unsafe { FindWindowW(None, w!("Genshin Impact")) }) else { return };
        if hwnd.0.is_null() {
            return;
        }
        unsafe {
            if IsIconic(hwnd).as_bool() {
                let _ = ShowWindow(hwnd, SW_RESTORE);
            }
            let _ = SetForegroundWindow(hwnd);
        }
    }

    /// WS_EX_NOACTIVATE: clicks reach the overlay but never make it the
    /// active window, so a fullscreen game keeps the foreground and doesn't
    /// minimise (what the on-screen keyboard does). WS_EX_APPWINDOW keeps the
    /// taskbar button, which no-activate windows otherwise lose.
    pub fn set_no_activate(win: &tauri::WebviewWindow, on: bool) {
        let Ok(handle) = win.hwnd() else { return };
        let hwnd = HWND(handle.0 as _);
        unsafe {
            let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            let flag = WS_EX_NOACTIVATE.0 as isize;
            let next = (if on { style | flag } else { style & !flag }) | WS_EX_APPWINDOW.0 as isize;
            if next != style {
                SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next);
            }
        }
    }
}

#[cfg(windows)]
pub use imp::{focus_game, set_no_activate};

#[cfg(not(windows))]
pub fn set_no_activate(_win: &tauri::WebviewWindow, _on: bool) {}

/// Shrinks the window to the mini-map square (inside the game's client area
/// when it's running, else the monitor), remembering the full-size bounds to
/// restore them afterwards. The window never follows the game on its own.
pub fn apply_minimap(app: &tauri::AppHandle, enabled: bool) {
    use tauri::{Manager, PhysicalPosition, PhysicalSize};
    static SAVED: Mutex<Option<(PhysicalPosition<i32>, PhysicalSize<u32>)>> = Mutex::new(None);
    let Some(win) = app.get_webview_window("main") else { return };
    if enabled {
        // The full-size floor below would stop the window shrinking to the square.
        let _ = win.set_min_size(None::<tauri::Size>);
        let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) else { return };
        *SAVED.lock().unwrap() = Some((pos, size));
        let Some((x, y, w, h)) = mini_area(app) else { return };
        let r = minimap_rect(x, y, w, h);
        let _ = win.set_size(PhysicalSize::new(r.2, r.3));
        let _ = win.set_position(PhysicalPosition::new(r.0, r.1));
    } else {
        if let Some((pos, size)) = SAVED.lock().unwrap().take() {
            let _ = win.set_size(size);
            let _ = win.set_position(pos);
        }
        set_full_size_floor(&win);
    }
}

/// Smallest full-size window the layout still handles (see the "Window
/// resized by hand" rules in index.css). Lifted while mini.
pub fn set_full_size_floor(win: &tauri::WebviewWindow) {
    let _ = win.set_min_size(Some(tauri::Size::Logical(tauri::LogicalSize::new(480.0, 420.0))));
}

#[cfg(not(windows))]
pub fn focus_game() {}
