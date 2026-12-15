//! Current wish banners (featured characters and weapons, start and end),
//! from api.ennead.cc, a community mirror of HoYoLAB's event calendar.
//! Nothing about the player is sent. Cached one hour.
use crate::{
    characters::get_json,
    store::{data_dir, now_ms, read_json, write_json},
};
use serde_json::{json, Value};
use tauri::AppHandle;

const TTL_MS: u64 = 60 * 60 * 1000;

pub async fn load_banners(app: &AppHandle) -> Result<Value, String> {
    let path = data_dir(app).join("banners.json");
    let cached = read_json::<Value>(&path);
    if let Some(c) = &cached {
        if now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < TTL_MS {
            return Ok(c.clone());
        }
    }
    match get_json::<Value>("https://api.ennead.cc/mihoyo/genshin/calendar").await {
        Ok(d) => {
            let item = |x: &Value| json!({ "id": x["id"], "rarity": x["rarity"], "name": x["name"] });
            let banners: Vec<Value> = d["banners"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|b| {
                    let name = b["name"].as_str().unwrap_or("");
                    let kind = if name.contains("Weapon") {
                        "weapon"
                    } else if name.contains("Chronicled") {
                        "chronicled"
                    } else {
                        "character"
                    };
                    json!({
                        "id": b["id"],
                        "kind": kind,
                        "version": b["version"],
                        "start": b["start_time"].as_u64().map(|t| t * 1000),
                        "end": b["end_time"].as_u64().map(|t| t * 1000),
                        "characters": b["characters"].as_array().map(|l| l.iter().map(item).collect::<Vec<_>>()).unwrap_or_default(),
                        "weapons": b["weapons"].as_array().map(|l| l.iter().map(item).collect::<Vec<_>>()).unwrap_or_default(),
                    })
                })
                .collect();
            let out = json!({ "fetchedAt": now_ms(), "banners": banners });
            let _ = write_json(&path, &out);
            Ok(out)
        }
        Err(e) => cached.ok_or(format!("Calendrier des bannières injoignable ({e})")),
    }
}
