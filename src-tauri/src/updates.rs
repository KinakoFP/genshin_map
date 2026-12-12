//! Auto-update from GitHub Releases (tauri-plugin-updater). The release
//! workflow (.github/workflows/release.yml) signs the installer with the
//! project key and publishes `latest.json`; the endpoint and public key are
//! in tauri.conf.json (plugins.updater), so an unsigned or tampered build is
//! refused. The renderer asks once per launch (UpdateDialog.tsx) and installs
//! only when the user says so.
use serde_json::{json, Value};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, State};
use tauri_plugin_updater::{Update, UpdaterExt};

/// The update found by the last check, kept for install_update.
#[derive(Default)]
pub struct PendingUpdate(Mutex<Option<Update>>);

/// Newer release than this build, if any: `{ version, currentVersion, notes, date }`.
#[tauri::command]
pub async fn check_update(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<Option<Value>, String> {
    let update = app.updater().map_err(|e| e.to_string())?.check().await.map_err(|e| e.to_string())?;
    let info = update.as_ref().map(|u| {
        json!({
            "version": u.version,
            "currentVersion": u.current_version,
            "notes": u.body,
            "date": u.date.map(|d| d.to_string()),
        })
    });
    *pending.0.lock().unwrap() = update;
    Ok(info)
}

/// Downloads (reporting `update-progress`), installs and restarts. On
/// Windows the installer runs in passive mode and closes the app itself.
#[tauri::command]
pub async fn install_update(app: AppHandle, pending: State<'_, PendingUpdate>) -> Result<(), String> {
    let update = pending.0.lock().unwrap().take().ok_or("aucune mise à jour en attente")?;
    let progress = app.clone();
    let mut downloaded: u64 = 0;
    update
        .download_and_install(
            move |chunk, total| {
                downloaded += chunk as u64;
                let _ = progress.emit("update-progress", json!({ "downloaded": downloaded, "total": total }));
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())?;
    app.restart();
}

/// What's new in the running version: the notes of its GitHub release (the
/// tag's message, see release.yml), shown once after an update.
/// `{ version, notes }`, notes null when the release has none.
#[tauri::command]
pub async fn get_release_notes(app: AppHandle) -> Result<Value, String> {
    let version = app.package_info().version.to_string();
    let url = format!("https://api.github.com/repos/KinakoFP/genshin_map/releases/tags/v{version}");
    let release: Value = crate::characters::get_json(&url).await?;
    Ok(json!({ "version": version, "notes": release["body"].as_str() }))
}
