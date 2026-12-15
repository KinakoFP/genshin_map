//! Best teams of a character: the ones players really use in the Spiral Abyss
//! (usage.rs), each member's build coming from genshin-builds.com. The site's
//! own hand-written teams age badly (they ignore newer characters): they only
//! fill in when the statistics say too little. The site (French pages) renders them
//! server-side as the props of its « CharacterTeamsSection » component, in
//! Astro's serialised form ([type, value] pairs); robots.txt allows reading.
//! Cached 3 days per character.
use crate::{
    hoyolab::client,
    store::{data_dir, now_ms, read_json, write_json},
    usage,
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
pub(crate) fn slug(name_en: &str) -> String {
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

/// A character's page on genshin-builds.com.
async fn load_site(app: &AppHandle, name_en: &str) -> Result<Value, String> {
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

/// Every member the site describes on this page, by slug (first = best team).
fn members(site: &Value) -> Map<String, Value> {
    let mut out = Map::new();
    for m in site["teams"].as_array().into_iter().flatten().flat_map(|t| t["characters"].as_array().into_iter().flatten()) {
        if let Some(id) = m["id"].as_str() {
            out.entry(id.to_string()).or_insert_with(|| m.clone());
        }
    }
    out
}

fn same_members(team: &Value, ids: &[&str]) -> bool {
    let list: Vec<&str> = team["characters"].as_array().into_iter().flatten().filter_map(|m| m["id"].as_str()).collect();
    list.len() == ids.len() && ids.iter().all(|i| list.contains(i))
}

/// Teams from the usage statistics, dressed with what the site says of their
/// members; the site's own teams when the statistics have fewer than three.
fn combine(site: Option<&Value>, usage: Option<&Value>) -> Vec<Value> {
    let empty = Value::Null;
    let site = site.unwrap_or(&empty);
    let known = members(site);
    let site_teams = site["teams"].as_array().cloned().unwrap_or_default();
    let mut out: Vec<Value> = Vec::new();
    for t in usage.and_then(|u| u["teams"].as_array()).into_iter().flatten() {
        let ids: Vec<&str> = t["members"].as_array().into_iter().flatten().filter_map(|m| m.as_str()).collect();
        let written = site_teams.iter().find(|s| same_members(s, &ids));
        let from_written = |id: &str| written.and_then(|w| w["characters"].as_array()?.iter().find(|m| m["id"] == id).cloned());
        let characters: Vec<Value> = ids
            .iter()
            // No build here: the app asks for it when the team is opened.
            .map(|id| from_written(id).or_else(|| known.get(*id).cloned()).unwrap_or_else(|| json!({ "id": id })))
            .collect();
        let text = |k: &str| written.map(|w| w[k].clone()).filter(|v| !v.is_null());
        out.push(json!({
            "name": "",
            "tier": "",
            "description": text("description").unwrap_or(json!("")),
            "core_idea": text("core_idea").unwrap_or(json!("")),
            "rotation": text("rotation").unwrap_or(json!([])),
            "is_f2p": false,
            "characters": characters,
            "usage": { "rate": t["rate"], "uses": t["uses"], "cycles": t["cycles"] },
        }));
    }
    if out.len() < 3 {
        for s in site_teams {
            let ids: Vec<&str> = s["characters"].as_array().into_iter().flatten().filter_map(|m| m["id"].as_str()).collect();
            // The site lists some teams twice.
            if !out.iter().any(|t| same_members(t, &ids)) {
                out.push(s);
            }
        }
    }
    out
}

pub async fn load_teams(app: &AppHandle, name_en: &str) -> Result<Value, String> {
    let key = slug(name_en);
    let site = load_site(app, name_en).await;
    let usage = usage::load_usage(app, &key).await;
    let teams = combine(site.as_ref().ok(), usage.as_ref().ok());
    if teams.is_empty() {
        return Err(site.err().unwrap_or_else(|| "Pas encore d'équipes pour ce perso.".into()));
    }
    let mut data = site.unwrap_or_else(|_| {
        json!({ "characters": {}, "weapons": {}, "artifacts": {}, "roles": {}, "slug": key, "fetchedAt": now_ms() })
    });
    data["teams"] = json!(teams);
    data["usage"] = usage.map(|u| json!({ "from": u["from"], "to": u["to"] })).unwrap_or(Value::Null);
    Ok(data)
}

/// One character's recommended gear as a team member, with the names it uses.
pub async fn load_member(app: &AppHandle, name_en: &str) -> Result<Value, String> {
    let site = load_site(app, name_en).await?;
    let member = members(&site).remove(&slug(name_en)).ok_or("Pas de build connu pour ce perso.")?;
    Ok(json!({
        "member": member,
        "characters": site["characters"],
        "weapons": site["weapons"],
        "artifacts": site["artifacts"],
        "roles": site["roles"],
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn team(ids: [&str; 4], name: &str) -> Value {
        json!({ "name": name, "tier": "SS", "description": "d", "core_idea": "i", "rotation": ["r"], "is_f2p": false,
            "characters": ids.iter().map(|i| json!({ "id": i, "role": "Support", "weapons": [i] })).collect::<Vec<_>>() })
    }

    #[test]
    fn played_teams_replace_the_written_ones() {
        let site = json!({ "teams": [team(["nefer", "lauma", "yaoyao", "aino"], "old"), team(["nefer", "lauma", "nahida", "nilou"], "x")] });
        let used = |m: [&str; 4]| json!({ "members": m, "rate": 0.1, "uses": 100.0, "cycles": 4 });
        let usage = json!({ "teams": [
            used(["nefer", "columbina", "lauma", "nahida"]),
            used(["nefer", "columbina", "lauma", "sucrose"]),
            used(["nefer", "lauma", "nilou", "nahida"]),
        ] });
        let out = combine(Some(&site), Some(&usage));
        assert_eq!(out.len(), 3);
        // Known member dressed, unknown one left for later.
        assert_eq!(out[0]["characters"][2]["weapons"][0], "lauma");
        assert!(out[0]["characters"][1]["weapons"].is_null());
        // Same members, whatever the order: the written text is kept.
        assert_eq!(out[2]["rotation"][0], "r");
        // Statistics missing: the site's teams.
        assert_eq!(combine(Some(&site), None).len(), 2);
    }
}
