//! Tiny JSON-file persistence under the app data dir (replaces electron-store).
use serde::{de::DeserializeOwned, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

pub fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

pub fn data_dir(app: &AppHandle) -> PathBuf {
    app.path().app_data_dir().unwrap_or_else(|_| PathBuf::from("."))
}

pub fn read_json<T: DeserializeOwned>(path: &Path) -> Option<T> {
    serde_json::from_slice(&fs::read(path).ok()?).ok()
}

pub fn write_json<T: Serialize>(path: &Path, value: &T) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let bytes = serde_json::to_vec(value).map_err(|e| e.to_string())?;
    // Write-then-rename so a crash mid-write never leaves a truncated cache.
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
}

/// Collected point ids, kept in memory and mirrored to `collected-points.json`.
pub struct Collected {
    path: PathBuf,
    ids: Mutex<Vec<i64>>,
}

impl Collected {
    pub fn load(app: &AppHandle) -> Self {
        let path = data_dir(app).join("collected-points.json");
        let ids = read_json::<Vec<i64>>(&path).unwrap_or_default();
        Self { path, ids: Mutex::new(ids) }
    }

    pub fn all(&self) -> Vec<i64> {
        self.ids.lock().unwrap().clone()
    }

    pub fn toggle(&self, id: i64) -> Result<Vec<i64>, String> {
        let mut ids = self.ids.lock().unwrap();
        match ids.iter().position(|&x| x == id) {
            Some(i) => {
                ids.remove(i);
            }
            None => ids.push(id),
        }
        write_json(&self.path, &*ids)?;
        Ok(ids.clone())
    }

    pub fn remove_where(&self, mut should_remove: impl FnMut(i64) -> bool) -> Result<Vec<i64>, String> {
        let mut ids = self.ids.lock().unwrap();
        ids.retain(|&id| !should_remove(id));
        write_json(&self.path, &*ids)?;
        Ok(ids.clone())
    }
}
