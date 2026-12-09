//! Windows-only: keeps the overlay glued on top of the "Genshin Impact" game
//! window, the job `electron-overlay-window` does in the Electron build.
//! On other platforms the window is just a plain always-on-top window.

use std::sync::atomic::AtomicBool;

/// Mini-map mode: a small square window in a corner instead of a full overlay.
pub static MINIMAP: AtomicBool = AtomicBool::new(false);

/// Side of the mini-map square for a given game/screen client size.
fn minimap_side(w: u32, h: u32) -> u32 {
    (w.min(h) as f64 * 0.34).round().clamp(240.0, 520.0) as u32
}

/// Top-right corner, below the game's own top-right icon row.
fn minimap_rect(x: i32, y: i32, w: u32, h: u32) -> (i32, i32, u32, u32) {
    let side = minimap_side(w, h);
    let margin = (h as f64 * 0.02) as i32;
    (x + w as i32 - side as i32 - margin, y + (h as f64 * 0.12) as i32, side, side)
}

#[cfg(windows)]
mod imp {
    use std::{ffi::c_void, thread, time::Duration};
    use super::{minimap_rect, MINIMAP};
    use std::sync::atomic::Ordering;
    use tauri::{AppHandle, Manager, PhysicalPosition, PhysicalSize};
    use windows::{
        core::w,
        Win32::{
            Foundation::{HWND, POINT, RECT},
            Graphics::Gdi::ClientToScreen,
            UI::WindowsAndMessaging::{
                FindWindowW, GetClientRect, GetForegroundWindow, IsIconic, SetForegroundWindow,
            },
        },
    };

    fn find_game() -> Option<HWND> {
        // Same title electron-overlay-window attached to.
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

    /// Gives keyboard focus back to the game (used when going click-through).
    pub fn focus_game() {
        if let Some(hwnd) = find_game() {
            unsafe {
                let _ = SetForegroundWindow(hwnd);
            }
        }
    }

    pub fn start_attach(app: AppHandle) {
        thread::spawn(move || {
            let mut last_rect = None;
            let mut shown: Option<bool> = None;
            loop {
                thread::sleep(Duration::from_millis(250));
                let Some(win) = app.get_webview_window("main") else { continue };
                let own = win.hwnd().map(|h| h.0 as isize).unwrap_or(0);

                let game = find_game();
                let rect = game.and_then(client_rect).map(|r| {
                    if MINIMAP.load(Ordering::SeqCst) {
                        minimap_rect(r.0, r.1, r.2, r.3)
                    } else {
                        r
                    }
                });

                if let Some(r) = rect {
                    if last_rect != Some(r) {
                        let _ = win.set_position(PhysicalPosition::new(r.0, r.1));
                        let _ = win.set_size(PhysicalSize::new(r.2, r.3));
                        last_rect = Some(r);
                    }
                }

                // Visible only while the game (or the overlay itself) is in front.
                let want_visible = match game {
                    Some(g) => {
                        let fg = unsafe { GetForegroundWindow() };
                        fg == g || fg == HWND(own as *mut c_void)
                    }
                    None => false,
                };
                if shown != Some(want_visible) {
                    let _ = if want_visible { win.show() } else { win.hide() };
                    shown = Some(want_visible);
                }
            }
        });
    }
}

#[cfg(windows)]
pub use imp::{focus_game, start_attach};

/// On Windows the attach loop above re-fits the window within 250 ms, so
/// nothing to do. Elsewhere (no game to follow) resize around the monitor,
/// remembering the full-size bounds to restore them afterwards.
#[cfg(windows)]
pub fn apply_minimap(_app: &tauri::AppHandle, _enabled: bool) {}

#[cfg(not(windows))]
pub fn apply_minimap(app: &tauri::AppHandle, enabled: bool) {
    use std::sync::Mutex;
    use tauri::{Manager, PhysicalPosition, PhysicalSize};
    static SAVED: Mutex<Option<(PhysicalPosition<i32>, PhysicalSize<u32>)>> = Mutex::new(None);
    let Some(win) = app.get_webview_window("main") else { return };
    if enabled {
        let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) else { return };
        *SAVED.lock().unwrap() = Some((pos, size));
        let Ok(Some(monitor)) = win.current_monitor() else { return };
        let (m_pos, m_size) = (monitor.position(), monitor.size());
        let r = minimap_rect(m_pos.x, m_pos.y, m_size.width, m_size.height);
        let _ = win.set_size(PhysicalSize::new(r.2, r.3));
        let _ = win.set_position(PhysicalPosition::new(r.0, r.1));
    } else if let Some((pos, size)) = SAVED.lock().unwrap().take() {
        let _ = win.set_size(size);
        let _ = win.set_position(pos);
    }
}

#[cfg(not(windows))]
pub fn focus_game() {}

#[cfg(not(windows))]
pub fn start_attach(_app: tauri::AppHandle) {}
