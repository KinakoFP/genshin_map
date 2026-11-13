//! Windows-only: keeps the overlay glued on top of the "Genshin Impact" game
//! window, the job `electron-overlay-window` does in the Electron build.
//! On other platforms the window is just a plain always-on-top window.

#[cfg(windows)]
mod imp {
    use std::{ffi::c_void, thread, time::Duration};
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
                let rect = game.and_then(client_rect);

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

#[cfg(not(windows))]
pub fn focus_game() {}

#[cfg(not(windows))]
pub fn start_attach(_app: tauri::AppHandle) {}
