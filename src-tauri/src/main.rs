#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod characters;
mod hoyolab;
mod overlay;
mod panels;
mod quests;
mod sims;
mod builds;
mod gamepad;
mod teams;
mod codes;
mod banners;
mod store;
mod talents;
mod tiles;
mod updates;
mod usage;
mod weapons;
mod wishes;

use serde_json::Value;
use std::{
    collections::{HashMap, HashSet},
    sync::atomic::{AtomicBool, Ordering},
};
use store::Collected;
use tauri::{ipc::Response, AppHandle, Emitter, Manager, State, WebviewWindow};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

static INTERACTIVE: AtomicBool = AtomicBool::new(true);
/// The overlay holds the keyboard (a text field was clicked): see set_keyboard_focus.
static KEYBOARD: AtomicBool = AtomicBool::new(false);

/// Shrink the overlay to a small movable window (see overlay.rs) that follows
/// the farming route, and back. The mini window stays clickable — its own
/// buttons (route prev/next, back to full size) and drag bar need the mouse;
/// it's small enough that the game keeps the rest of the screen — but hands
/// the keyboard back to the game.
fn set_minimap(app: &AppHandle, enabled: bool) {
    if overlay::MINIMAP.swap(enabled, Ordering::SeqCst) == enabled {
        return;
    }
    if enabled {
        set_interactive(app, true);
    }
    overlay::apply_minimap(app, enabled);
    let _ = app.emit("minimap-change", enabled);
}

/// Alt+M while full size: the renderer first asks which route the mini-map
/// should follow (it calls set_minimap_mode once answered), so the overlay
/// must take clicks for that dialog. While mini: straight back to full size.
fn request_minimap_toggle(app: &AppHandle) {
    panels::show_main(app, true);
    if overlay::MINIMAP.load(Ordering::SeqCst) {
        set_minimap(app, false);
    } else {
        set_interactive(app, true);
        let _ = app.emit("minimap-request", ());
    }
}

/// Interactive = the overlay takes clicks. It never takes focus for that:
/// the window is "no-activate" (overlay::set_no_activate), so clicking the
/// map leaves the game in front instead of minimising it. Only a text field
/// takes the keyboard (set_keyboard_focus).
fn set_interactive(app: &AppHandle, interactive: bool) {
    INTERACTIVE.store(interactive, Ordering::SeqCst);
    for win in app.webview_windows().values() {
        let _ = win.set_ignore_cursor_events(!interactive);
    }
    if !interactive {
        release_keyboard(app);
    }
    let _ = app.emit("overlay-focus-change", interactive);
}

/// Takes the keyboard (to type in a field of `win`) or gives it back to the game.
fn take_keyboard(win: &WebviewWindow) {
    KEYBOARD.store(true, Ordering::SeqCst);
    overlay::set_no_activate(win, false);
    let _ = win.set_focus();
}

fn release_keyboard(app: &AppHandle) {
    let was = KEYBOARD.swap(false, Ordering::SeqCst);
    for win in app.webview_windows().values() {
        overlay::set_no_activate(win, true);
    }
    if was {
        overlay::focus_game();
    }
}

/// Alt+B: full size and taking clicks, then the renderer opens « Ma vitrine »
/// on the last character looked at (or closes it, handing clicks back).
/// Detached, it has its own window: that one is shown or hidden.
pub(crate) fn open_build(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("panel-showcase") {
        if win.is_visible().unwrap_or(true) {
            let _ = win.hide();
        } else {
            let _ = win.show();
            overlay::set_no_activate(&win, true);
            set_interactive(app, true);
        }
        return;
    }
    panels::show_main(app, true);
    if overlay::MINIMAP.load(Ordering::SeqCst) {
        set_minimap(app, false);
    }
    set_interactive(app, true);
    let _ = app.emit("build-shortcut", ());
}

/// Alt+G: flip between "interactive" (overlay takes clicks/focus) and
/// "click-through" (clicks reach the game).
fn toggle_interactive(app: &AppHandle) {
    set_interactive(app, !INTERACTIVE.load(Ordering::SeqCst));
}

// ---- commands (exposed to the app as window.api, see lib/tauriApi.ts) ----

#[tauri::command]
async fn get_map_data(app: AppHandle, lang: String, force_refresh: Option<bool>, map_id: Option<i64>) -> Result<Response, String> {
    hoyolab::load_map_json(&app, map_id.unwrap_or(hoyolab::TEYVAT_MAP_ID), &lang, force_refresh.unwrap_or(false)).await
}

#[tauri::command]
async fn get_character_data(app: AppHandle, force_refresh: Option<bool>) -> Result<Value, String> {
    characters::load_character_data(&app, force_refresh.unwrap_or(false)).await
}

#[tauri::command]
async fn get_talent_sheets(app: AppHandle, force_refresh: Option<bool>) -> Result<Value, String> {
    talents::load_talent_sheets(&app, force_refresh.unwrap_or(false)).await
}

#[tauri::command]
async fn get_build_names(app: AppHandle) -> Result<Value, String> {
    builds::load_names(&app).await
}

#[tauri::command]
async fn get_constellations(app: AppHandle, avatar_id: i64) -> Result<Value, String> {
    builds::load_constellations(&app, avatar_id).await
}

#[tauri::command]
async fn get_banners(app: AppHandle) -> Result<Value, String> {
    banners::load_banners(&app).await
}

#[tauri::command]
async fn get_codes(app: AppHandle, force: bool) -> Result<Value, String> {
    codes::load_codes(&app, force).await
}

#[tauri::command]
fn redeem_code(code: String) -> Result<(), String> {
    quests::open_url(&codes::redeem_url(&code)?)
}

#[tauri::command]
async fn get_team_sims(app: AppHandle, name: String) -> Result<Value, String> {
    sims::load_sims(&app, &name).await
}

#[tauri::command]
async fn get_teams(app: AppHandle, name_en: String) -> Result<Value, String> {
    teams::load_teams(&app, &name_en).await
}

#[tauri::command]
async fn get_member_build(app: AppHandle, name_en: String) -> Result<Value, String> {
    teams::load_member(&app, &name_en).await
}

#[tauri::command]
fn get_gamepad_status() -> gamepad::GamepadStatus {
    gamepad::status()
}

#[tauri::command]
fn set_gamepad_enabled(enabled: bool) {
    gamepad::ENABLED.store(enabled, Ordering::SeqCst);
}

/// The controller is browsing menus (longer idle time) or back on the map.
#[tauri::command]
fn set_gamepad_menu(open: bool) {
    gamepad::IN_MENU.store(open, Ordering::SeqCst);
}

/// ○ on the map: buttons go back to the game.
#[tauri::command]
fn leave_gamepad_mode() {
    gamepad::LEAVE.store(true, Ordering::SeqCst);
}

/// △ with « Ma vitrine » detached: on to its window.
#[tauri::command]
fn focus_pad_window(app: AppHandle, label: String) {
    // ○ in a detached panel: the map if it's there, else the game.
    if label == "main" && !panels::windows().contains(&label) {
        return gamepad::LEAVE.store(true, Ordering::SeqCst);
    }
    if let Some(win) = app.get_webview_window(&label) {
        let _ = win.show();
        overlay::set_no_activate(&win, true);
    }
    gamepad::focus_window(&app, &label);
}

/// L1/R1 past a window's last area.
#[tauri::command]
fn next_pad_window(app: AppHandle, by: i32) {
    gamepad::next_window(&app, by);
}

#[tauri::command]
async fn get_weapon_sim(app: AppHandle, id: i64) -> Result<Value, String> {
    builds::load_weapon(&app, id).await
}

#[tauri::command]
async fn get_showcase(app: AppHandle, uid: String, force_refresh: Option<bool>) -> Result<Value, String> {
    builds::load_showcase(&app, uid.trim(), force_refresh.unwrap_or(false)).await
}

#[tauri::command]
fn get_collected(collected: State<Collected>) -> Vec<i64> {
    collected.all()
}

#[tauri::command]
fn toggle_collected(app: AppHandle, collected: State<Collected>, point_id: i64) -> Result<Vec<i64>, String> {
    let ids = collected.toggle(point_id)?;
    // Detached panels count what's left to farm.
    if panels::is_open("prefarm") {
        let _ = app.emit("collected-change", &ids);
    }
    Ok(ids)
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
        // Rows: [id, label_id, …], see hoyolab::point_row.
        .filter(|p| p[1].as_i64().is_some_and(|l| labels.contains(&l)))
        .filter_map(|p| p[0].as_i64())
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
async fn get_map_notices(lang: String) -> Result<Value, String> {
    hoyolab::load_map_notices(&lang).await
}

#[tauri::command]
async fn get_quest_list(app: AppHandle, force_refresh: Option<bool>) -> Result<Value, String> {
    quests::load_list(&app, force_refresh.unwrap_or(false)).await
}

#[tauri::command]
fn get_quest_details(app: AppHandle) -> Value {
    quests::load_details(&app)
}

#[tauri::command]
async fn sync_quest_details(app: AppHandle, ids: Vec<i64>) -> Result<Value, String> {
    quests::sync_details(&app, ids).await
}

#[tauri::command]
async fn get_quest_point_notes(
    app: AppHandle,
    cache: State<'_, hoyolab::PointInfoCache>,
    point_ids: Vec<i64>,
    lang: String,
    map_id: Option<i64>,
) -> Result<Value, String> {
    Ok(quests::point_notes(&app, &cache, map_id.unwrap_or(hoyolab::TEYVAT_MAP_ID), point_ids, &lang).await)
}

#[tauri::command]
async fn get_quest_story(id: i64) -> Result<Value, String> {
    quests::load_story(id).await
}

#[tauri::command]
async fn get_quest_summary(route: String) -> Result<Value, String> {
    quests::load_summary(&route).await
}

#[tauri::command]
fn open_wiki(url: String) -> Result<(), String> {
    quests::open_wiki(&url)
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
fn set_keyboard_focus(app: AppHandle, window: WebviewWindow, enabled: bool) {
    if enabled {
        take_keyboard(&window);
    } else {
        release_keyboard(&app);
    }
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
    panels::save_bounds(&app);
    app.exit(0);
}

fn main() {
    let alt_g = Shortcut::new(Some(Modifiers::ALT), Code::KeyG);
    let alt_m = Shortcut::new(Some(Modifiers::ALT), Code::KeyM);
    // Alt+B: the build of a showcase character, over the game (see open_build).
    let alt_b = Shortcut::new(Some(Modifiers::ALT), Code::KeyB);
    // Route control from inside the game, without taking the mouse back:
    // Alt+→ next group, Alt+← previous, Alt+↓ whole group picked.
    // (Not Alt+Enter: games use it to toggle full screen.)
    let route_keys = [
        (Shortcut::new(Some(Modifiers::ALT), Code::ArrowRight), "next"),
        (Shortcut::new(Some(Modifiers::ALT), Code::ArrowLeft), "prev"),
        (Shortcut::new(Some(Modifiers::ALT), Code::ArrowDown), "done"),
    ];
    let route_handler_keys = route_keys;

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
                        request_minimap_toggle(app);
                    } else if shortcut == &alt_b {
                        open_build(app);
                    } else if let Some((_, action)) = route_handler_keys.iter().find(|(s, _)| s == shortcut) {
                        let _ = app.emit("route-shortcut", *action);
                    }
                })
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(updates::PendingUpdate::default())
        .setup(move |app| {
            app.manage(Collected::load(app.handle()));
            app.manage(hoyolab::PointInfoCache::load(app.handle()));
            app.global_shortcut().register(alt_g)?;
            app.global_shortcut().register(alt_m)?;
            let _ = app.global_shortcut().register(alt_b);
            gamepad::spawn(app.handle().clone());
            wishes::spawn(app.handle().clone());
            // Optional: another app may hold one of these, the overlay still starts.
            for (shortcut, _) in route_keys {
                let _ = app.global_shortcut().register(shortcut);
            }
            // Remember where the user drags the mini-map, so it reopens there.
            if let Some(win) = app.get_webview_window("main") {
                overlay::set_no_activate(&win, true);
                overlay::set_full_size_floor(&win);
                let handle = app.handle().clone();
                win.on_window_event(move |event| {
                    if let tauri::WindowEvent::Moved(pos) = event {
                        overlay::remember_minimap_position(&handle, *pos);
                    }
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_map_data,
            get_character_data,
            get_talent_sheets,
            get_build_names,
            get_showcase,
            get_weapon_sim,
            get_gamepad_status,
            get_teams,
            get_team_sims,
            get_member_build,
            get_codes,
            get_banners,
            get_constellations,
            wishes::get_wishes,
            wishes::import_wishes,
            wishes::wish_link_copied,
            wishes::wish_command,
            wishes::run_wish_command,
            redeem_code,
            set_gamepad_enabled,
            set_gamepad_menu,
            leave_gamepad_mode,
            focus_pad_window,
            next_pad_window,
            panels::detach_panel,
            panels::close_panel,
            panels::attach_panel,
            panels::set_main_visible,
            panels::get_detached,
            panels::main_action,
            get_collected,
            toggle_collected,
            reset_labels,
            get_tile_overrides,
            get_tile_overrides_dir,
            open_tile_overrides_dir,
            toggle_overlay_interactive,
            get_point_info,
            get_quest_list,
            get_quest_details,
            sync_quest_details,
            get_quest_point_notes,
            get_quest_story,
            get_quest_summary,
            open_wiki,
            get_map_notices,
            set_minimap_mode,
            set_keyboard_focus,
            updates::check_update,
            updates::get_release_notes,
            updates::install_update,
            minimize_window,
            close_window,
        ])
        .run(tauri::generate_context!())
        .expect("error while running the overlay");
}
