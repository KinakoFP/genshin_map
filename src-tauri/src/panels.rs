//! Detached panels: « Ma vitrine », the day's plan… each in a small window of
//! its own, beside the main one (the map) or instead of it. The main window
//! is only hidden, never closed: it keeps the route and comes back as it was.
//! A window's position and size are remembered per panel.

use crate::{gamepad, overlay, store};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::{
    collections::HashMap,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, WebviewUrl, WebviewWindowBuilder, WindowEvent};

/// Panels that can be detached, with their first size (logical pixels).
const PANELS: [(&str, &str, f64, f64); 6] = [
    ("showcase", "Ma vitrine", 420.0, 720.0),
    ("plan", "Plan du jour", 420.0, 560.0),
    ("primo", "Primogemmes", 420.0, 680.0),
    ("codes", "Codes d'échange", 420.0, 520.0),
    ("wishes", "Vœux", 420.0, 720.0),
    ("prefarm", "Pré-farm", 400.0, 640.0),
];
const PREFIX: &str = "panel-";

/// Panels detached now, in opening order.
static OPEN: Mutex<Vec<&'static str>> = Mutex::new(Vec::new());
static MAIN_VISIBLE: AtomicBool = AtomicBool::new(true);
static BOUNDS: Mutex<Option<HashMap<String, Bounds>>> = Mutex::new(None);

/// Physical pixels, as the window events give them.
#[derive(Clone, Copy, Default, Serialize, Deserialize)]
struct Bounds {
    x: i32,
    y: i32,
    w: u32,
    h: u32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Detached {
    panels: Vec<&'static str>,
    main_visible: bool,
}

pub fn state() -> Detached {
    Detached { panels: OPEN.lock().unwrap().clone(), main_visible: MAIN_VISIBLE.load(Ordering::SeqCst) }
}

/// Labels of the windows on screen, the main one first.
pub fn windows() -> Vec<String> {
    let s = state();
    let main = s.main_visible.then(|| "main".to_string());
    main.into_iter().chain(s.panels.iter().map(|p| format!("{PREFIX}{p}"))).collect()
}

pub fn is_open(panel: &str) -> bool {
    OPEN.lock().unwrap().iter().any(|p| *p == panel)
}

fn changed(app: &AppHandle) {
    let _ = app.emit("detached-change", state());
    gamepad::retarget(app);
}

fn bounds_path(app: &AppHandle) -> std::path::PathBuf {
    store::data_dir(app).join("panel-windows.json")
}

fn bounds_of(app: &AppHandle, panel: &str) -> Option<Bounds> {
    let mut all = BOUNDS.lock().unwrap();
    let all = all.get_or_insert_with(|| store::read_json(&bounds_path(app)).unwrap_or_default());
    all.get(panel).copied().filter(|b| b.w > 0 && b.h > 0)
}

pub fn save_bounds(app: &AppHandle) {
    if let Some(all) = BOUNDS.lock().unwrap().as_ref() {
        let _ = store::write_json(&bounds_path(app), all);
    }
}

/// Still on one of the screens (a monitor may have been unplugged since).
fn on_screen(app: &AppHandle, b: &Bounds) -> bool {
    let (cx, cy) = (b.x + b.w as i32 / 2, b.y + 20);
    app.available_monitors().unwrap_or_default().iter().any(|m| {
        let (p, s) = (m.position(), m.size());
        cx >= p.x && cx < p.x + s.width as i32 && cy >= p.y && cy < p.y + s.height as i32
    })
}

/// Beside the last detached panel when the screen has room, else a little lower
/// than the corner of the main window.
fn first_place(app: &AppHandle, w: u32) -> Option<(i32, i32)> {
    let main = app.get_webview_window("main")?.outer_position().ok()?;
    let open = OPEN.lock().unwrap().clone();
    let beside = open.last().and_then(|p| {
        let last = app.get_webview_window(&format!("{PREFIX}{p}"))?;
        let (p, s) = (last.outer_position().ok()?, last.outer_size().ok()?);
        let screen = last.current_monitor().ok()??;
        let x = p.x + s.width as i32 + 12;
        (x + w as i32 <= screen.position().x + screen.size().width as i32).then_some((x, p.y))
    });
    let step = 36 * (open.len() as i32 + 1);
    Some(beside.unwrap_or((main.x + step, main.y + step)))
}

pub fn show_main(app: &AppHandle, visible: bool) {
    // Nothing left on screen would leave no way back.
    let visible = visible || OPEN.lock().unwrap().is_empty();
    if MAIN_VISIBLE.swap(visible, Ordering::SeqCst) == visible {
        return;
    }
    if let Some(win) = app.get_webview_window("main") {
        let _ = if visible { win.show() } else { win.hide() };
        if visible {
            // Showing it must not take the game's place in front.
            overlay::set_no_activate(&win, true);
        }
    }
    changed(app);
}

// Opening a window from a synchronous command would freeze on Windows.
#[tauri::command]
pub async fn detach_panel(app: AppHandle, panel: String, keep_main: bool) -> Result<(), String> {
    let &(name, title, w, h) = PANELS.iter().find(|p| p.0 == panel).ok_or("unknown panel")?;
    let label = format!("{PREFIX}{name}");
    if app.get_webview_window(&label).is_none() {
        let win = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App("index.html".into()))
            .initialization_script(format!("window.__PANEL__ = '{name}'"))
            .title(title)
            .inner_size(w, h)
            .min_inner_size(320.0, 240.0)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .always_on_top(true)
            .focused(false)
            .build()
            .map_err(|e| e.to_string())?;
        overlay::set_no_activate(&win, true);
        let saved = bounds_of(&app, name).filter(|b| on_screen(&app, b));
        if let Some(b) = saved {
            let _ = win.set_size(PhysicalSize::new(b.w, b.h));
            let _ = win.set_position(PhysicalPosition::new(b.x, b.y));
        } else if let Some((x, y)) = first_place(&app, win.outer_size().map_or(0, |s| s.width)) {
            let _ = win.set_position(PhysicalPosition::new(x, y));
        }
        OPEN.lock().unwrap().push(name);
        let handle = app.clone();
        let tracked = win.clone();
        win.on_window_event(move |event| match event {
            WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                if let (Ok(p), Ok(s)) = (tracked.outer_position(), tracked.inner_size()) {
                    // Minimised windows report a far-off position.
                    if p.x > -30000 && s.width > 0 {
                        let b = Bounds { x: p.x, y: p.y, w: s.width, h: s.height };
                        BOUNDS.lock().unwrap().get_or_insert_with(HashMap::new).insert(name.into(), b);
                    }
                }
            }
            WindowEvent::Destroyed => {
                OPEN.lock().unwrap().retain(|p| *p != name);
                save_bounds(&handle);
                if OPEN.lock().unwrap().is_empty() {
                    show_main(&handle, true);
                }
                changed(&handle);
            }
            _ => {}
        });
    }
    if !keep_main {
        show_main(&app, false);
    }
    changed(&app);
    Ok(())
}

#[tauri::command]
pub async fn close_panel(app: AppHandle, panel: String) {
    if let Some(win) = app.get_webview_window(&format!("{PREFIX}{panel}")) {
        let _ = win.close();
    }
}

/// Back into the main window, which opens it there.
#[tauri::command]
pub async fn attach_panel(app: AppHandle, panel: String) {
    show_main(&app, true);
    let _ = app.emit_to("main", "attach-panel", &panel);
    close_panel(app, panel).await;
}

#[tauri::command]
pub async fn set_main_visible(app: AppHandle, visible: bool) {
    show_main(&app, visible);
}

#[tauri::command]
pub fn get_detached() -> Detached {
    state()
}

/// A detached panel asks the map for something (a route, categories to show).
#[tauri::command]
pub async fn main_action(app: AppHandle, action: Value) {
    show_main(&app, true);
    let _ = app.emit_to("main", "main-action", action);
}
