//! Local tile overrides: `<row>-<col>.(png|jpg|jpeg|webp)` files dropped into
//! `<app data>/tile-overrides/<mapId>/` (port of main/tileOverrides.ts).
use crate::store::data_dir;
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{collections::HashMap, fs, path::PathBuf};
use tauri::AppHandle;

pub fn overrides_dir(app: &AppHandle, map_id: i64) -> PathBuf {
    data_dir(app).join("tile-overrides").join(map_id.to_string())
}

fn mime_for(ext: &str) -> Option<&'static str> {
    match ext {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "webp" => Some("image/webp"),
        _ => None,
    }
}

pub fn get_overrides(app: &AppHandle, map_id: i64) -> HashMap<String, String> {
    let mut out = HashMap::new();
    let Ok(entries) = fs::read_dir(overrides_dir(app, map_id)) else { return out };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        let Some((stem, ext)) = name.rsplit_once('.') else { continue };
        let Some(mime) = mime_for(&ext.to_lowercase()) else { continue };
        let Some((row, col)) = stem.split_once('-') else { continue };
        if row.is_empty() || col.is_empty() || !row.bytes().all(|b| b.is_ascii_digit()) || !col.bytes().all(|b| b.is_ascii_digit()) {
            continue;
        }
        if let Ok(bytes) = fs::read(entry.path()) {
            out.insert(format!("{row}-{col}"), format!("data:{mime};base64,{}", STANDARD.encode(bytes)));
        }
    }
    out
}

/// Creates the folder if needed and opens it in the system file manager.
pub fn open_overrides_dir(app: &AppHandle, map_id: i64) -> Result<(), String> {
    let dir = overrides_dir(app, map_id);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let opener = if cfg!(windows) { "explorer" } else if cfg!(target_os = "macos") { "open" } else { "xdg-open" };
    std::process::Command::new(opener).arg(&dir).spawn().map(|_| ()).map_err(|e| e.to_string())
}
