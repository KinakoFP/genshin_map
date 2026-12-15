//! Teams players really use in the Spiral Abyss, per character, from
//! YShelper's public statistics (tens of thousands of players per cycle).
//! Several cycles are added up so that one cycle's Abyss buffs don't decide
//! the ranking. Only a character's name is sent. Cached 3 days per character.
use crate::{
    characters::get_json,
    store::{data_dir, now_ms, read_json, write_json},
    teams::slug,
};
use serde_json::{json, Map, Value};
use std::collections::{HashMap, HashSet};
use tauri::AppHandle;

const TTL_MS: u64 = 3 * 24 * 60 * 60 * 1000;
const SCHEMA: u64 = 1;
const CYCLES: usize = 4;
const KEPT: usize = 8;
/// Fewer uses than this over all cycles says nothing.
const MIN_USES: f64 = 30.0;
/// Pulls the rate of rarely available teams down (few owners, noisy rate).
const PRIOR_OWNERS: f64 = 2000.0;

/// Numbers come as numbers or strings.
fn num(v: &Value) -> f64 {
    v.as_f64().or_else(|| v.as_str().and_then(|s| s.parse().ok())).unwrap_or(0.0)
}

/// The site's English spelling → ours.
fn member_slug(name: &str) -> String {
    match name {
        "Ambor" => "amber".into(),
        n if n.starts_with("Traveler") => "traveler".into(),
        n => slug(n),
    }
}

async fn fetch(role: &str, cycle: Option<u64>) -> Result<Value, String> {
    let role = role.replace(' ', "%20");
    let version = cycle.map(|c| format!("&version={c}")).unwrap_or_default();
    let data =
        get_json::<Value>(&format!("https://api.yshelper.com/ys/getAbyssRank.php?star=all&role={role}&lang=en{version}")).await?;
    if data["result"][3].is_array() { Ok(data) } else { Err("Statistiques des Abysses illisibles.".into()) }
}

/// The value the site's character filter expects for one of our slugs.
fn role_value(data: &Value, key: &str) -> Option<String> {
    // "anemo_traveler_boy" → "TravelerAnemo".
    if let Some((element, _)) = key.split_once("_traveler") {
        let mut c = element.chars();
        let element = c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default();
        return Some(format!("Traveler{element}"));
    }
    data["select_list"].as_array()?.iter().filter_map(|o| o["value"].as_str()).find(|v| member_slug(v) == key).map(String::from)
}

#[derive(Default)]
struct Sum {
    members: Vec<String>,
    uses: f64,
    owners: f64,
    seen: usize,
}

/// Adds up the cycles and ranks: share of the players owning the whole team
/// who used it. A cycle where the team could have been played but doesn't
/// show up counts as unused.
pub(crate) fn rank(cycles: &[Value], key: &str) -> Vec<Value> {
    let me = if key.contains("_traveler") { "traveler" } else { key };
    let mut sums: HashMap<Vec<String>, Sum> = HashMap::new();
    let mut known: Vec<HashSet<String>> = Vec::new();
    for data in cycles {
        let mut names: HashMap<&str, String> = HashMap::new();
        for c in data["result"][0].as_array().into_iter().flatten().flat_map(|g| g["list"].as_array().into_iter().flatten()) {
            if let (Some(icon), Some(name)) = (c["avatar"].as_str(), c["ename"].as_str()) {
                names.insert(icon, member_slug(name));
            }
        }
        for t in data["result"][3].as_array().into_iter().flatten() {
            let members: Option<Vec<String>> = t["role"].as_array().map(|r| {
                r.iter()
                    .filter_map(|m| {
                        let icon = m["avatar"].as_str()?;
                        names.get(icon).cloned().or_else(|| icon.contains("_Player").then(|| "traveler".to_string()))
                    })
                    .collect()
            });
            let Some(members) = members.filter(|m| m.len() == 4 && m.iter().any(|x| x == me)) else { continue };
            let mut id = members.clone();
            id.sort();
            let s = sums.entry(id).or_default();
            s.members = members;
            s.uses += num(&t["use"]);
            s.owners += num(&t["has"]);
            s.seen += 1;
        }
        known.push(names.into_values().chain(["traveler".to_string()]).collect());
    }
    let mut teams: Vec<(f64, Value)> = sums
        .into_values()
        .filter(|s| s.uses >= MIN_USES)
        .map(|s| {
            let possible = known.iter().filter(|k| s.members.iter().all(|m| k.contains(m))).count().max(s.seen);
            let owners = s.owners * possible as f64 / s.seen as f64;
            let score = s.uses / (owners + PRIOR_OWNERS);
            (score, json!({ "members": s.members, "uses": s.uses, "rate": s.uses / owners.max(1.0), "cycles": s.seen }))
        })
        .collect();
    teams.sort_by(|a, b| b.0.total_cmp(&a.0));
    teams.into_iter().take(KEPT).map(|(_, t)| t).collect()
}

/// { teams: [{members, uses, rate, cycles}], from, to }
pub async fn load_usage(app: &AppHandle, key: &str) -> Result<Value, String> {
    let path = data_dir(app).join("team-usage.json");
    let cached = read_json::<Map<String, Value>>(&path).unwrap_or_default().get(key).cloned();
    let cached = cached.filter(|c| c["v"].as_u64() == Some(SCHEMA));
    if let Some(hit) = &cached {
        if hit["fetchedAt"].as_u64().is_some_and(|t| now_ms().saturating_sub(t) < TTL_MS) {
            return Ok(hit.clone());
        }
    }
    let fetched = async {
        let all = fetch("all", None).await?;
        let role = role_value(&all, key).ok_or("Pas de statistiques pour ce perso.")?;
        let history: Vec<(u64, String)> = all["history_list"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|h| Some((h["value"].as_u64()?, h["title"].as_str()?.to_string())))
            .take(CYCLES)
            .collect();
        let mut cycles = Vec::new();
        for (id, _) in &history {
            // One missing cycle is fine.
            if let Ok(d) = fetch(&role, Some(*id)).await {
                cycles.push(d);
            }
        }
        if cycles.is_empty() {
            return Err("Statistiques des Abysses injoignables.".to_string());
        }
        let version = |t: Option<&(u64, String)>| t.map(|(_, s)| s.trim_start_matches('v').split('(').next().unwrap_or("").to_string());
        Ok::<Value, String>(json!({
            "v": SCHEMA,
            "fetchedAt": now_ms(),
            "teams": rank(&cycles, key),
            "from": version(history.last()),
            "to": version(history.first()),
        }))
    }
    .await;
    match fetched {
        Ok(data) => {
            // Read again: another character may have been written meanwhile.
            let mut cache = read_json::<Map<String, Value>>(&path).unwrap_or_default();
            cache.insert(key.to_string(), data.clone());
            let _ = write_json(&path, &cache);
            Ok(data)
        }
        Err(e) => cached.ok_or(e),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn cycle(chars: &[&str], teams: &[(&[&str], u32, u32)]) -> Value {
        json!({ "result": [
            [{ "list": chars.iter().map(|c| json!({ "ename": c, "avatar": format!("{c}.png") })).collect::<Vec<_>>() }], [], [],
            teams.iter().map(|(m, used, has)| json!({ "use": used.to_string(), "has": has,
                "role": m.iter().map(|c| json!({ "avatar": format!("{c}.png") })).collect::<Vec<_>>() })).collect::<Vec<_>>()
        ] })
    }

    #[test]
    fn one_cycle_favourites_rank_below_steady_teams() {
        let chars = ["Nefer", "Lauma", "Columbina", "Nahida", "Ningguang", "Ambor"];
        let steady: (&[&str], u32, u32) = (&["Nefer", "Lauma", "Columbina", "Nahida"], 1000, 10000);
        let buffed: (&[&str], u32, u32) = (&["Nefer", "Lauma", "Columbina", "Ningguang"], 1500, 10000);
        let rare: (&[&str], u32, u32) = (&["Nefer", "Lauma", "Columbina", "Ambor"], 5, 10);
        let cycles = [cycle(&chars, &[buffed, steady, rare]), cycle(&chars, &[steady]), cycle(&chars, &[steady])];
        let teams = rank(&cycles, "nefer");
        assert_eq!(teams.len(), 2);
        assert_eq!(teams[0]["members"][3], "nahida");
        assert_eq!(teams[1]["cycles"], 1);
        assert_eq!(member_slug("Ambor"), "amber");
    }
}
