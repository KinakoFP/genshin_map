//! Team DPS from the community's published gcsim simulations: the KQM Sim
//! Database (db.kqm.gg, the former gcsim database). One request per page of
//! 100 simulations that include the character; only what's needed is kept:
//! each member's name (gcsim's: lowercase English, no spaces) and
//! constellation, and the mean DPS on one target. Nothing about the player is
//! sent. Cached 3 days per character.
use crate::{
    hoyolab::client,
    store::{data_dir, now_ms, read_json, write_json},
};
use serde_json::{json, Map, Value};
use tauri::AppHandle;

const TTL_MS: u64 = 3 * 24 * 60 * 60 * 1000;
const SCHEMA: u64 = 1;
const PAGE: usize = 100;
/// Enough for the most simulated characters (Furina: about 1 800).
const MAX_PAGES: usize = 25;

async fn page(name: &str, skip: usize) -> Result<Vec<Value>, String> {
    let q = json!({ "query": { "summary.char_names": name }, "limit": PAGE, "skip": skip });
    let res = client()
        .get("https://db.kqm.gg/api/db")
        .query(&[("q", q.to_string())])
        .send()
        .await
        .map_err(|e| format!("Base KQM injoignable ({e})"))?;
    if !res.status().is_success() {
        return Err(format!("La base KQM ne répond pas ({}).", res.status().as_u16()));
    }
    let d: Value = res.json().await.map_err(|e| e.to_string())?;
    Ok(d["data"].as_array().cloned().unwrap_or_default())
}

/// One simulation, trimmed: [[member, constellation]…] and DPS. None for
/// several targets (not comparable) or without a result.
fn trim(e: &Value) -> Option<Value> {
    let s = &e["summary"];
    if s["target_count"].as_u64().unwrap_or(1) != 1 {
        return None;
    }
    let dps = s["mean_dps_per_target"].as_f64().filter(|d| *d > 0.0)?;
    let team: Vec<Value> = s["team"]
        .as_array()?
        .iter()
        .map(|c| json!([c["name"], c["cons"].as_u64().unwrap_or(0)]))
        .collect();
    Some(json!({ "team": team, "dps": dps.round() }))
}

pub async fn load_sims(app: &AppHandle, name: &str) -> Result<Value, String> {
    if name.is_empty() || !name.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("Perso inconnu.".into());
    }
    let path = data_dir(app).join("sims-cache.json");
    let mut cache = read_json::<Map<String, Value>>(&path).unwrap_or_default();
    let cached = cache.get(name).filter(|c| c["v"].as_u64() == Some(SCHEMA)).cloned();
    if let Some(c) = &cached {
        if now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < TTL_MS {
            return Ok(c.clone());
        }
    }
    let mut sims = Vec::new();
    for i in 0..MAX_PAGES {
        let list = match page(name, i * PAGE).await {
            Ok(l) => l,
            Err(e) => return cached.ok_or(e),
        };
        sims.extend(list.iter().filter_map(trim));
        if list.len() < PAGE {
            break;
        }
    }
    let out = json!({ "v": SCHEMA, "fetchedAt": now_ms(), "sims": sims });
    cache.insert(name.to_string(), out.clone());
    let _ = write_json(&path, &cache);
    Ok(out)
}
