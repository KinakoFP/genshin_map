#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod characters;
mod hoyolab;
mod overlay;
mod store;
mod tiles;

use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    sync::atomic::{AtomicBool, Ordering},
};
use store::Collected;
use tauri::{AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

static INTERACTIVE: AtomicBool = AtomicBool::new(true);

/// Alt+M: shrink the overlay to a small corner window (see overlay.rs) that
/// follows the farming route, and back. Going mini also goes click-through so
/// the game keeps the mouse; Alt+G still flips that independently.
fn set_minimap(app: &AppHandle, enabled: bool) {
    if overlay::MINIMAP.swap(enabled, Ordering::SeqCst) == enabled {
        return;
    }
    if enabled && INTERACTIVE.load(Ordering::SeqCst) {
        toggle_interactive(app);
    }
    overlay::apply_minimap(app, enabled);
    let _ = app.emit("minimap-change", enabled);
}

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

// ---- commands (names mirror the Electron IPC channels; see lib/tauriApi.ts) ----

#[tauri::command]
async fn get_map_data(app: AppHandle, lang: String, force_refresh: Option<bool>, map_id: Option<i64>) -> Result<Value, String> {
    hoyolab::load_map_data(&app, map_id.unwrap_or(hoyolab::TEYVAT_MAP_ID), &lang, force_refresh.unwrap_or(false)).await
}

#[tauri::command]
async fn get_character_data(app: AppHandle, force_refresh: Option<bool>) -> Result<Value, String> {
    characters::load_character_data(&app, force_refresh.unwrap_or(false)).await
}

#[tauri::command]
fn get_collected(collected: State<Collected>) -> Vec<i64> {
    collected.all()
}

#[tauri::command]
fn toggle_collected(collected: State<Collected>, point_id: i64) -> Result<Vec<i64>, String> {
    collected.toggle(point_id)
}

#[tauri::command]
async fn reset_labels(
    app: AppHandle,
    collected: State<'_, Collected>,
    label_ids: Vec<i64>,
    lang: String,
    map_id: Option<i64>,
) -> Result<Vec<i64>, String> {
    let data = hoyolab::load_map_data(&app, map_id.unwrap_or(hoyolab::TEYVAT_MAP_ID), &lang, false).await?;
    let labels: HashSet<i64> = label_ids.into_iter().collect();
    let to_clear: HashSet<i64> = data["points"]
        .as_array()
        .into_iter()
        .flatten()
        .filter(|p| p["label_id"].as_i64().is_some_and(|l| labels.contains(&l)))
        .filter_map(|p| p["id"].as_i64())
        .collect();
    collected.remove_where(|id| to_clear.contains(&id))
}

#[tauri::command]
fn get_tile_overrides(app: AppHandle, map_id: i64) -> HashMap<String, String> {
    tiles::get_overrides(&app, map_id)
}

#[tauri::command]
fn get_tile_overrides_dir(app: AppHandle, map_id: i64) -> String {
    tiles::overrides_dir(&app, map_id).to_string_lossy().to_string()
}

#[tauri::command]
fn open_tile_overrides_dir(app: AppHandle, map_id: i64) -> Result<(), String> {
    tiles::open_overrides_dir(&app, map_id)
}

#[tauri::command]
async fn get_point_info(
    cache: State<'_, hoyolab::PointInfoCache>,
    point_id: i64,
    lang: String,
    map_id: Option<i64>,
) -> Result<Value, String> {
    hoyolab::load_point_info(&cache, map_id.unwrap_or(hoyolab::TEYVAT_MAP_ID), point_id, &lang).await
}

#[tauri::command]
fn set_minimap_mode(app: AppHandle, enabled: bool) {
    set_minimap(&app, enabled);
}

#[tauri::command]
fn toggle_overlay_interactive(app: AppHandle) {
    toggle_interactive(&app);
}

#[tauri::command]
fn minimize_window(window: WebviewWindow) {
    let _ = window.minimize();
}

/// Really exits (not just hides): the process also owns the global Alt+G shortcut.
#[tauri::command]
fn close_window(app: AppHandle) {
    app.exit(0);
}

fn main() {
    let alt_g = Shortcut::new(Some(Modifiers::ALT), Code::KeyG);
    let alt_m = Shortcut::new(Some(Modifiers::ALT), Code::KeyM);

    tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if shortcut == &alt_g {
                        toggle_interactive(app);
                    } else if shortcut == &alt_m {
                        set_minimap(app, !overlay::MINIMAP.load(Ordering::SeqCst));
                    }
                })
                .build(),
        )
        .setup(move |app| {
            app.manage(Collected::load(app.handle()));
            app.manage(hoyolab::PointInfoCache::load(app.handle()));
            app.global_shortcut().register(alt_g)?;
            app.global_shortcut().register(alt_m)?;
            overlay::start_attach(app.handle().clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_map_data,
            get_character_data,
            get_collected,
            toggle_collected,
            reset_labels,
            get_tile_overrides,
            get_tile_overrides_dir,
            open_tile_overrides_dir,
            toggle_overlay_interactive,
            get_point_info,
            set_minimap_mode,
            minimize_window,
            close_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running the overlay");
}
