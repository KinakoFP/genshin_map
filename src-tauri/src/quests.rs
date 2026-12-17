//! Quest guide data, fetched at runtime from Project Amber (nothing is
//! hard-coded: a new game version shows up on its own).
//!
//! - The quest list (every Archon, Story, World, Event… quest) and the
//!   material names used for rewards: one request each, cached 24h.
//! - Each quest's steps and rewards: one request per quest, so they are
//!   synced in the background (`sync_details`) and kept for good, only
//!   quests not cached yet are fetched.
use crate::{
    characters::get_json,
    hoyolab::{client, load_point_info, PointInfoCache},
    store::{data_dir, now_ms, read_json, write_json},
};
use futures::{stream, StreamExt};
use serde_json::{json, Map, Value};
use std::collections::HashMap;
use tauri::{AppHandle, Emitter};

const AMBER: &str = "https://gi.yatta.moe/api/v2/fr";
const AMBER_CHANGELOG: &str = "https://gi.yatta.moe/api/v2/static/changelog";
const LIST_TTL_MS: u64 = 24 * 60 * 60 * 1000;
/// Steps and rewards almost never change once a quest is out.
const DETAIL_TTL_MS: u64 = 30 * 24 * 60 * 60 * 1000;
const LIST_SCHEMA: u64 = 3;
/// Bump when a quest's cached shape changes: older entries are refetched.
const DETAIL_SCHEMA: u64 = 3;
const DETAIL_CONCURRENCY: usize = 4;
const POINT_CONCURRENCY: usize = 4;

/// Quest id -> first game version listing it (« 57 » for 5.7).
fn quest_versions(changelog: &Value) -> HashMap<i64, i64> {
    let mut out: HashMap<i64, i64> = HashMap::new();
    for (version, entry) in changelog["data"].as_object().into_iter().flatten() {
        let Ok(version) = version.parse::<i64>() else { continue };
        for id in entry["items"]["quest"].as_array().into_iter().flatten() {
            let Some(id) = id.as_i64().or_else(|| id.as_str()?.parse().ok()) else { continue };
            out.entry(id).and_modify(|v| *v = version.min(*v)).or_insert(version);
        }
    }
    out
}

async fn fetch_list() -> Result<Value, String> {
    let quests: Value = get_json(&format!("{AMBER}/quest")).await?;
    // Reward names: materials, plus weapons, furnishings and namecards that
    // some quests give (best effort: a missing list only loses names).
    let mut lists = vec![get_json::<Value>(&format!("{AMBER}/material")).await?];
    for kind in ["weapon", "furniture", "namecard"] {
        if let Ok(v) = get_json::<Value>(&format!("{AMBER}/{kind}")).await {
            lists.push(v);
        }
    }
    // Version each quest came out in (best effort, known from 4.0 on): ids
    // alone don't follow the story.
    let changelog = get_json::<Value>(AMBER_CHANGELOG).await.unwrap_or_default();
    let versions = quest_versions(&changelog);
    let list: Vec<Value> = quests["data"]["items"]
        .as_object()
        .ok_or("Project Amber : liste de quêtes illisible")?
        .values()
        .map(|q| {
            json!({
                "id": q["id"],
                "type": q["type"],
                "chapter": q["chapterNum"],
                "title": q["chapterTitle"],
                "icon": q["chapterIcon"],
                "group": q["chapterImageTitle"],
                "route": q["route"],
                "count": q["chapterCount"],
                "version": q["id"].as_i64().and_then(|id| versions.get(&id)),
            })
        })
        .collect();
    let mut names = Map::new();
    for list in &lists {
        for (id, m) in list["data"]["items"].as_object().into_iter().flatten() {
            names.insert(id.clone(), json!({ "name": m["name"], "icon": m["icon"], "rank": m["rank"] }));
        }
    }
    Ok(json!({ "schema": LIST_SCHEMA, "fetchedAt": now_ms(), "quests": list, "items": names }))
}

/// `{ quests: [{ id, type, chapter, title, icon, group, route, count }], items: { id: { name, icon, rank } } }`
pub async fn load_list(app: &AppHandle, force: bool) -> Result<Value, String> {
    static LOCK: tauri::async_runtime::Mutex<()> = tauri::async_runtime::Mutex::const_new(());
    let _guard = LOCK.lock().await;
    let path = data_dir(app).join("quest-list.json");
    let cached = read_json::<Value>(&path);
    if !force {
        if let Some(c) = &cached {
            let fresh = now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < LIST_TTL_MS;
            if fresh && c["schema"].as_u64() == Some(LIST_SCHEMA) {
                return Ok(c.clone());
            }
        }
    }
    match fetch_list().await {
        Ok(data) => {
            let _ = write_json(&path, &data);
            Ok(data)
        }
        Err(e) => cached.ok_or(e),
    }
}

/// One quest, trimmed to what the guide shows: its sub-quests (steps) with
/// their description, rewards as `[itemId, count, icon, rarity]`, and what
/// they ask (objective verbs, dialogue size) for the time estimate.
async fn fetch_detail(id: i64) -> Result<Value, String> {
    let body: Value = get_json(&format!("{AMBER}/quest/{id}")).await?;
    // Steps come keyed "0", "1"… "10": serde_json sorts keys as text, so
    // put them back in number order.
    let mut entries: Vec<(&String, &Value)> = body["data"]["storyList"].as_object().into_iter().flatten().collect();
    entries.sort_by_key(|(k, _)| k.parse::<i64>().unwrap_or(i64::MAX));
    let steps: Vec<Value> = entries
        .into_iter()
        .map(|(_, s)| {
            let rewards: Vec<Value> = s["reward"]
                .as_object()
                .into_iter()
                .flatten()
                .map(|(rid, r)| {
                    json!([rid.parse::<i64>().unwrap_or(0), r["count"].as_i64().unwrap_or(0), r["icon"], r["rank"]])
                })
                .collect();
            let npcs: Vec<Value> = s["npcList"]
                .as_object()
                .into_iter()
                .flatten()
                .filter_map(|(_, n)| n["name"].as_str().filter(|s| !s.is_empty()).map(|s| json!(s)))
                .collect();
            // What the step asks, for the time estimate: each objective's
            // verb ("parlez", "éliminez"…) counted, and the dialogue size
            // (lines and characters, every branch included).
            let mut acts = Map::new();
            let (mut lines, mut chars) = (0u64, 0u64);
            for objective in s["story"].as_object().into_iter().flatten().map(|(_, o)| o) {
                let verb = objective["title"]
                    .as_str()
                    .and_then(|t| t.split_whitespace().next())
                    .map(|w| w.to_lowercase())
                    .unwrap_or_default();
                let n = acts.get(&verb).and_then(Value::as_u64).unwrap_or(0);
                acts.insert(verb, json!(n + 1));
                for task in objective["taskData"].as_array().into_iter().flatten() {
                    for item in task["items"].as_object().into_iter().flatten().map(|(_, i)| i) {
                        for text in item["text"].as_array().into_iter().flatten() {
                            lines += 1;
                            chars += text["text"].as_str().map_or(0, |t| t.chars().count() as u64);
                        }
                    }
                }
            }
            json!({
                "id": s["id"],
                "title": s["info"]["title"],
                "description": s["info"]["description"],
                "rewards": rewards,
                "npcs": npcs,
                "acts": acts,
                "lines": lines,
                "chars": chars,
            })
        })
        .collect();
    Ok(json!({ "fetchedAt": now_ms(), "v": DETAIL_SCHEMA, "steps": steps }))
}

fn details_path(app: &AppHandle) -> std::path::PathBuf {
    data_dir(app).join("quest-details.json")
}

/// Everything synced so far: `{ questId: { steps: [...] } }`.
pub fn load_details(app: &AppHandle) -> Value {
    read_json::<Value>(&details_path(app)).unwrap_or_else(|| json!({}))
}

/// Fetches the quests among `ids` not cached yet (or older than 30 days),
/// emitting `quest-sync` `{ phase: "details", done, total }` as it goes, and
/// returns the whole cache.
pub async fn sync_details(app: &AppHandle, ids: Vec<i64>) -> Result<Value, String> {
    static LOCK: tauri::async_runtime::Mutex<()> = tauri::async_runtime::Mutex::const_new(());
    let _guard = LOCK.lock().await;
    let path = details_path(app);
    let mut cache: Map<String, Value> = read_json(&path).unwrap_or_default();
    let now = now_ms();
    let todo: Vec<i64> = ids
        .into_iter()
        .filter(|id| {
            cache
                .get(&id.to_string())
                .is_none_or(|c| {
                    c["v"].as_u64() != Some(DETAIL_SCHEMA)
                        || now.saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) > DETAIL_TTL_MS
                })
        })
        .collect();
    let total = todo.len();
    let _ = app.emit("quest-sync", json!({ "phase": "details", "done": 0, "total": total }));
    let mut results = stream::iter(todo).map(|id| async move { (id, fetch_detail(id).await) }).buffer_unordered(DETAIL_CONCURRENCY);
    let mut done = 0;
    while let Some((id, res)) = results.next().await {
        done += 1;
        if let Ok(detail) = res {
            cache.insert(id.to_string(), detail);
        }
        if done % 25 == 0 || done == total {
            let _ = write_json(&path, &cache);
            let _ = app.emit("quest-sync", json!({ "phase": "details", "done": done, "total": total }));
        }
    }
    Ok(Value::Object(cache))
}

/// The note written on each "Quête du monde" map point (it often names the
/// quest), used to place quests on the map: `{ pointId: content }`.
pub async fn point_notes(app: &AppHandle, cache: &PointInfoCache, map_id: i64, ids: Vec<i64>, lang: &str) -> Value {
    let total = ids.len();
    let mut results = stream::iter(ids)
        .map(|id| async move { (id, load_point_info(cache, map_id, id, lang).await) })
        .buffer_unordered(POINT_CONCURRENCY);
    let mut out = Map::new();
    let mut done = 0;
    while let Some((id, res)) = results.next().await {
        done += 1;
        if let Ok(info) = res {
            out.insert(id.to_string(), info["content"].clone());
        }
        if done % 25 == 0 || done == total {
            let _ = app.emit("quest-sync", json!({ "phase": "points", "done": done, "total": total }));
        }
    }
    Value::Object(out)
}

/// A quest's scenes with every line of dialogue, as Project Amber sends them.
/// Asked for when a quest is opened and never written to disk: an Archon
/// quest alone weighs several hundred kB.
pub async fn load_story(id: i64) -> Result<Value, String> {
    let mut body: Value = get_json(&format!("{AMBER}/quest/{id}")).await?;
    match body["data"]["storyList"].take() {
        steps @ Value::Object(_) => Ok(steps),
        _ => Err("Histoire introuvable".into()),
    }
}

/// The « Summary » section of a quest's wiki page (English, CC BY-SA):
/// `{ title, html }`, or null when the page has none.
pub async fn load_summary(route: &str) -> Result<Value, String> {
    let body: Value = client()
        .get("https://genshin-impact.fandom.com/api.php")
        .query(&[
            ("action", "parse"),
            ("page", route),
            ("prop", "text"),
            ("redirects", "1"),
            ("disabletoc", "1"),
            ("formatversion", "2"),
            ("format", "json"),
        ])
        .send()
        .await
        .and_then(|r| r.error_for_status())
        .map_err(|e| e.to_string())?
        .json()
        .await
        .map_err(|e| e.to_string())?;
    let html = body["parse"]["text"].as_str().and_then(summary_section);
    Ok(html.map_or(Value::Null, |h| json!({ "title": body["parse"]["title"], "html": h })))
}

/// What lies between the « Summary » heading and the next one of its level.
fn summary_section(page: &str) -> Option<&str> {
    let rest = &page[page.find("id=\"Summary\"")?..];
    let rest = &rest[rest.find("</h2>")? + 5..];
    Some(rest[..rest.find("<h2").unwrap_or(rest.len())].trim()).filter(|s| !s.is_empty())
}

/// Opens a quest's wiki page in the browser. Only the Genshin wiki is allowed.
pub fn open_wiki(url: &str) -> Result<(), String> {
    if !url.starts_with("https://genshin-impact.fandom.com/wiki/") {
        return Err("Lien non autorisé".into());
    }
    open_url(url)
}

/// Opens a link in the default browser; callers check where it goes.
pub fn open_url(url: &str) -> Result<(), String> {
    let mut cmd = if cfg!(windows) {
        let mut c = std::process::Command::new("rundll32");
        c.arg("url.dll,FileProtocolHandler");
        c
    } else if cfg!(target_os = "macos") {
        std::process::Command::new("open")
    } else {
        std::process::Command::new("xdg-open")
    };
    cmd.arg(url).spawn().map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::{quest_versions, summary_section};

    #[test]
    fn dates_quests_by_first_version() {
        let v = quest_versions(&serde_json::json!({ "data": {
            "58": { "items": { "quest": ["1004", 1602] } }, "57": { "items": { "quest": ["1004"] } }, "56": { "items": {} }
        } }));
        assert_eq!((v[&1004], v[&1602], v.len()), (57, 58, 2));
    }

    #[test]
    fn keeps_only_the_summary() {
        let page = r#"<h2><span id="Quests">Quests</span></h2><p>a</p><h2><span id="Summary">Summary</span></h2><h3>One</h3><p>é</p><h2>Next</h2>"#;
        assert_eq!(summary_section(page), Some("<h3>One</h3><p>é</p>"));
        assert_eq!(summary_section("<h2>Steps</h2><p>a</p>"), None);
    }

    /// Real sites: `cargo test story_from_the_web -- --ignored`.
    #[test]
    #[ignore]
    fn story_from_the_web() {
        tauri::async_runtime::block_on(async {
            assert!(super::load_story(1405).await.unwrap().as_object().unwrap().len() > 3);
            let s = super::load_summary("Masquerade of the Guilty").await.unwrap();
            assert!(s["html"].as_str().unwrap().len() > 2000);
            assert!(super::load_summary("No such quest at all").await.unwrap().is_null());
        });
    }
}
