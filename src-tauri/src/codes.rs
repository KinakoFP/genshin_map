//! Promo codes still active, from hoyo-codes.seria.moe (a community API that
//! checks codes against HoYoverse; nothing about the player is sent). Cached
//! one hour. Redeeming opens HoYoverse's own gift page with the code filled in.
use crate::{
    characters::get_json,
    store::{data_dir, now_ms, read_json, write_json},
};
use serde_json::{json, Map, Value};
use tauri::AppHandle;

const TTL_MS: u64 = 60 * 60 * 1000;
const ITEMS_TTL_MS: u64 = 7 * 24 * 60 * 60 * 1000;
const AMBER: &str = "https://gi.yatta.moe/api/v2";

/// English item name → French name and icon (Project Amber materials and
/// food), to show the rewards as in the game. Cached 7 days.
async fn item_names(app: &AppHandle) -> Map<String, Value> {
    let path = data_dir(app).join("item-names.json");
    let cached = read_json::<Value>(&path);
    if let Some(c) = &cached {
        if now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < ITEMS_TTL_MS {
            return c["items"].as_object().cloned().unwrap_or_default();
        }
    }
    let mut out = Map::new();
    for kind in ["material", "food"] {
        let (Ok(en), Ok(fr)) = (
            get_json::<Value>(&format!("{AMBER}/en/{kind}")).await,
            get_json::<Value>(&format!("{AMBER}/fr/{kind}")).await,
        ) else {
            return cached.and_then(|c| c["items"].as_object().cloned()).unwrap_or_default();
        };
        for (id, e) in en["data"]["items"].as_object().into_iter().flatten() {
            let f = &fr["data"]["items"][id];
            if let (Some(name), Some(fr_name)) = (e["name"].as_str(), f["name"].as_str()) {
                out.entry(name.to_string()).or_insert(json!({ "name": fr_name, "icon": f["icon"] }));
            }
        }
    }
    let _ = write_json(&path, &json!({ "fetchedAt": now_ms(), "items": out }));
    out
}

/// "Primogem*60;Mora*10000" → [{ name, count, icon }], in French when known.
fn rewards(text: &str, items: &Map<String, Value>) -> Vec<Value> {
    text.split(';')
        .map(str::trim)
        .filter(|r| !r.is_empty())
        .map(|r| {
            let (name, count) = r.split_once('*').unwrap_or((r, ""));
            let known = items.get(name.trim());
            json!({
                "name": known.and_then(|k| k["name"].as_str()).unwrap_or(name.trim()),
                "count": count.trim().parse::<u64>().ok(),
                "icon": known.map(|k| k["icon"].clone()).unwrap_or(Value::Null),
            })
        })
        .collect()
}

pub async fn load_codes(app: &AppHandle, force: bool) -> Result<Value, String> {
    let path = data_dir(app).join("codes.json");
    // v2: rewards as a list (French names, icons).
    let cached = read_json::<Value>(&path).filter(|c| c["v"].as_u64() == Some(2));
    if let Some(c) = &cached {
        if !force && now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < TTL_MS {
            return Ok(c.clone());
        }
    }
    match get_json::<Value>("https://hoyo-codes.seria.moe/codes?game=genshin").await {
        Ok(d) => {
            let items = item_names(app).await;
            let codes: Vec<Value> = d["codes"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|c| c["status"].as_str() == Some("OK"))
                .filter_map(|c| {
                    let code = c["code"].as_str()?.trim().to_uppercase();
                    code.chars().all(|ch| ch.is_ascii_alphanumeric()).then(|| {
                        json!({ "id": c["id"], "code": code, "rewards": rewards(c["rewards"].as_str().unwrap_or(""), &items) })
                    })
                })
                .collect();
            let out = json!({ "v": 2, "fetchedAt": now_ms(), "codes": codes });
            let _ = write_json(&path, &out);
            Ok(out)
        }
        Err(e) => cached.ok_or(format!("Liste des codes injoignable ({e})")),
    }
}

/// HoYoverse's gift page with the code filled in (the player signs in there).
pub fn redeem_url(code: &str) -> Result<String, String> {
    if code.is_empty() || code.len() > 32 || !code.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err("Code invalide".into());
    }
    Ok(format!("https://genshin.hoyoverse.com/fr/gift?code={code}"))
}
