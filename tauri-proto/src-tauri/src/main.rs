#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod overlay;

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

static INTERACTIVE: AtomicBool = AtomicBool::new(true);

/// Alt+G: flip between "interactive" (overlay takes clicks/focus) and
/// "click-through" (clicks reach the game) — Electron's toggleInteractive().
fn toggle_interactive(app: &AppHandle) {
    let interactive = !INTERACTIVE.fetch_xor(true, Ordering::SeqCst);
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.set_ignore_cursor_events(!interactive);
        if interactive {
            let _ = win.set_focus();
        } else {
            overlay::focus_game();
        }
    }
    let _ = app.emit("overlay-focus-change", interactive);
}

fn main() {
    let alt_g = Shortcut::new(Some(Modifiers::ALT), Code::KeyG);

    tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if shortcut == &alt_g && event.state() == ShortcutState::Pressed {
                        toggle_interactive(app);
                    }
                })
                .build(),
        )
        .setup(move |app| {
            app.global_shortcut().register(alt_g)?;
            overlay::start_attach(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running the overlay prototype");
}
