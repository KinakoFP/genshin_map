//! Best teams of a character, with each member's build and sometimes the
//! rotation, from genshin-builds.com (French pages). The site renders them
//! server-side as the props of its « CharacterTeamsSection » component, in
//! Astro's serialised form ([type, value] pairs); robots.txt allows reading.
//! Cached 3 days per character.
use crate::{
    hoyolab::client,
    store::{data_dir, now_ms, read_json, write_json},
};
use serde_json::{json, Map, Value};
use tauri::AppHandle;

const TTL_MS: u64 = 3 * 24 * 60 * 60 * 1000;
const SCHEMA: u64 = 1;

/// Astro props: every value is [0, plain] or [1, array]; objects are plain maps.
fn deserialize(v: &Value) -> Value {
    match v {
        Value::Array(pair) if pair.len() == 2 && pair[0].is_u64() => match pair[0].as_u64() {
            Some(0) => match &pair[1] {
                Value::Object(m) => Value::Object(m.iter().map(|(k, x)| (k.clone(), deserialize(x))).collect()),
                other => other.clone(),
            },
            Some(1) => Value::Array(pair[1].as_array().map(|a| a.iter().map(deserialize).collect()).unwrap_or_default()),
            _ => pair[1].clone(),
        },
        Value::Object(m) => Value::Object(m.iter().map(|(k, x)| (k.clone(), deserialize(x))).collect()),
        other => other.clone(),
    }
}

fn unescape(s: &str) -> String {
    s.replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#x27;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&amp;", "&")
}

/// The teams section's props out of the page, or None if the page changed.
fn extract(html: &str) -> Option<Value> {
    let at = html.find("component-url=\"/_astro/CharacterTeamsSection")?;
    let rest = &html[at..];
    let start = rest.find("props=\"")? + 7;
    let end = rest[start..].find('"')?;
    let raw: Value = serde_json::from_str(&unescape(&rest[start..start + end])).ok()?;
    let props = deserialize(&raw);
    let keep = |k: &str| props.get(k).cloned().unwrap_or(Value::Null);
    Some(json!({
        "teams": keep("teams"),
        "characters": keep("charactersMap"),
        "weapons": keep("weapons"),
        "artifacts": keep("artifacts"),
        "roles": keep("roles"),
    }))
}

/// "Hu Tao" → "hu_tao", "Kaedehara Kazuha" → "kaedehara_kazuha".
fn slug(name_en: &str) -> String {
    name_en
        .to_lowercase()
        .chars()
        .filter_map(|c| match c {
            'a'..='z' | '0'..='9' => Some(c),
            ' ' | '-' => Some('_'),
            _ => None,
        })
        .collect()
}

pub async fn load_teams(app: &AppHandle, name_en: &str) -> Result<Value, String> {
    let key = slug(name_en);
    if key.is_empty() {
        return Err("Perso inconnu.".into());
    }
    let path = data_dir(app).join("teams-cache.json");
    let mut cache = read_json::<Map<String, Value>>(&path).unwrap_or_default();
    let cached = cache.get(&key).cloned();
    if let Some(hit) = &cached {
        let fresh = hit["fetchedAt"].as_u64().is_some_and(|t| now_ms().saturating_sub(t) < TTL_MS);
        if fresh && hit["v"].as_u64() == Some(SCHEMA) {
            return Ok(hit.clone());
        }
    }
    let fetched = async {
        let res = client()
            .get(format!("https://genshin-builds.com/fr/character/{key}"))
            .send()
            .await
            .map_err(|e| format!("genshin-builds.com injoignable ({e})"))?;
        if res.status().as_u16() == 404 {
            return Err("Pas encore d'équipes pour ce perso.".to_string());
        }
        if !res.status().is_success() {
            return Err(format!("genshin-builds.com ne répond pas ({}).", res.status().as_u16()));
        }
        let html = res.text().await.map_err(|e| e.to_string())?;
        extract(&html).ok_or_else(|| "Équipes illisibles : la page de genshin-builds.com a changé.".to_string())
    }
    .await;
    match fetched {
        Ok(mut data) => {
            data["fetchedAt"] = json!(now_ms());
            data["v"] = json!(SCHEMA);
            data["slug"] = json!(key);
            cache.insert(key, data.clone());
            let _ = write_json(&path, &cache);
            Ok(data)
        }
        // Offline or the site changed: an old copy beats nothing.
        Err(e) => cached.filter(|c| c["v"].as_u64() == Some(SCHEMA)).ok_or(e),
    }
}
