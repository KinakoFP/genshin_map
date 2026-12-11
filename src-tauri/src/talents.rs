//! Talent priorities, from the Genshin Impact Helper Team's community build
//! sheet (a public Google Sheet updated every game version, one tab per
//! element, with a TALENT PRIORITY column). Only the raw CSV of each element
//! tab is fetched and cached here (24h); lib/talentPriority.ts parses it, the
//! same code under Tauri and Electron. Tabs are discovered from the sheet's
//! own tab list, so a renamed or added tab doesn't need a code change.
use crate::{
    hoyolab::client,
    store::{data_dir, now_ms, read_json, write_json},
};
use serde_json::{json, Map, Value};
use tauri::AppHandle;

pub const SHEET_ID: &str = "1gNxZ2xab1J6o1TuNVWMeLOZ7TPOqrsf3SshP5DLvKzI";
const ELEMENTS: [&str; 7] = ["Pyro", "Hydro", "Anemo", "Electro", "Dendro", "Cryo", "Geo"];
const CACHE_TTL_MS: u64 = 24 * 60 * 60 * 1000;

async fn get_text(url: &str) -> Result<String, String> {
    let res = client().get(url).send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("{} {url}", res.status()));
    }
    res.text().await.map_err(|e| e.to_string())
}

/// (tab name, gid) pairs listed in the sheet's htmlview page:
/// `{name: "Pyro ", pageUrl: "…", gid: "954718212"}`.
fn element_tabs(html: &str) -> Vec<(String, String)> {
    let mut out = Vec::new();
    let mut rest = html;
    while let Some(i) = rest.find("{name: \"") {
        rest = &rest[i + 8..];
        let Some(end) = rest.find('"') else { break };
        let name = rest[..end].trim().to_string();
        let Some(g) = rest.find("gid: \"") else { break };
        let gid: String = rest[g + 6..].chars().take_while(|c| c.is_ascii_digit()).collect();
        if ELEMENTS.iter().any(|e| e.eq_ignore_ascii_case(&name)) && !gid.is_empty() {
            out.push((name, gid));
        }
    }
    out
}

async fn fetch_sheets() -> Result<Value, String> {
    let html = get_text(&format!("https://docs.google.com/spreadsheets/d/{SHEET_ID}/htmlview")).await?;
    let tabs = element_tabs(&html);
    if tabs.is_empty() {
        return Err("onglets introuvables dans la feuille de builds".into());
    }
    let csvs = futures::future::join_all(tabs.iter().map(|(_, gid)| async move {
        get_text(&format!("https://docs.google.com/spreadsheets/d/{SHEET_ID}/export?format=csv&gid={gid}")).await
    }))
    .await;
    let mut sheets = Map::new();
    for ((name, _), csv) in tabs.into_iter().zip(csvs) {
        if let Ok(text) = csv {
            sheets.insert(name, Value::String(text));
        }
    }
    if sheets.is_empty() {
        return Err("feuille de builds injoignable".into());
    }
    Ok(json!({ "fetchedAt": now_ms(), "sheets": sheets }))
}

pub async fn load_talent_sheets(app: &AppHandle, force: bool) -> Result<Value, String> {
    let path = data_dir(app).join("talent-sheets.json");
    let cached = read_json::<Value>(&path);
    if !force {
        if let Some(c) = &cached {
            if now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < CACHE_TTL_MS {
                return Ok(c.clone());
            }
        }
    }
    match fetch_sheets().await {
        Ok(data) => {
            let _ = write_json(&path, &data);
            Ok(data)
        }
        // Stale priorities beat none when offline.
        Err(e) => cached.ok_or(e),
    }
}
