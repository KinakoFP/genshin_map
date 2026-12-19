//! Builds: names to read the community build sheet in French, and the
//! player's in-game showcase.
//!
//! - `load_names`: every character, weapon and artifact set from Project Amber
//!   (French name, English name as `route`, icon), cached 7 days. The sheet is
//!   in English; this turns it into game names and icons.
//! - `load_showcase`: the characters a player shows in their in-game profile,
//!   from Enka.Network (public data: only the UID is sent). Cached as long as
//!   Enka says (`ttl`), so refreshing doesn't hammer it.
use crate::{
    characters::get_json,
    hoyolab::client,
    store::{data_dir, now_ms, read_json, write_json},
};
use futures::{stream, StreamExt};
use serde_json::{json, Map, Value};
use tauri::AppHandle;

const AMBER: &str = "https://gi.yatta.moe/api/v2/fr";
const NAMES_TTL_MS: u64 = 7 * 24 * 60 * 60 * 1000;
const NAMES_SCHEMA: u64 = 2;

async fn fetch_names() -> Result<Value, String> {
    let avatars: Value = get_json(&format!("{AMBER}/avatar")).await?;
    let weapons: Value = get_json(&format!("{AMBER}/weapon")).await?;
    let sets: Value = get_json(&format!("{AMBER}/reliquary")).await?;
    let items = |v: &Value| v["data"]["items"].as_object().cloned().unwrap_or_default();

    let mut a = Map::new();
    for (id, x) in items(&avatars) {
        a.insert(
            id,
            json!({ "name": x["name"], "en": x["route"], "icon": x["icon"], "element": x["element"],
                    "rank": x["rank"], "weaponType": x["weaponType"] }),
        );
    }
    let mut w = Map::new();
    for (id, x) in items(&weapons) {
        w.insert(id, json!({ "name": x["name"], "en": x["route"], "icon": x["icon"], "rank": x["rank"], "type": x["type"] }));
    }
    let mut s = Map::new();
    for (id, x) in items(&sets) {
        // The first bonus is the 2-piece one (1-piece for the Prayers sets).
        let mut affixes: Vec<(String, Value)> = x["affixList"].as_object().cloned().unwrap_or_default().into_iter().collect();
        affixes.sort_by(|a, b| a.0.cmp(&b.0));
        let two = affixes.first().map(|(_, t)| t.clone()).unwrap_or(Value::Null);
        let four = affixes.get(1).map(|(_, t)| t.clone()).unwrap_or(Value::Null);
        s.insert(id, json!({ "name": x["name"], "en": x["route"], "icon": x["icon"], "two": two, "four": four }));
    }
    if a.is_empty() || w.is_empty() || s.is_empty() {
        return Err("Project Amber : listes illisibles".into());
    }
    Ok(json!({ "fetchedAt": now_ms(), "v": NAMES_SCHEMA, "avatars": a, "weapons": w, "sets": s }))
}

pub async fn load_names(app: &AppHandle) -> Result<Value, String> {
    let path = data_dir(app).join("build-names.json");
    let cached = read_json::<Value>(&path);
    if let Some(c) = &cached {
        if c["v"].as_u64() == Some(NAMES_SCHEMA)
            && now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < NAMES_TTL_MS
        {
            return Ok(c.clone());
        }
    }
    match fetch_names().await {
        Ok(v) => {
            let _ = write_json(&path, &v);
            Ok(v)
        }
        Err(e) => cached.ok_or(e),
    }
}

/// Normal attack, skill and burst ids of a character, in that order (Project
/// Amber), so the showcase's `skillLevelMap` can be read. Cached for good.
async fn talent_order(app: &AppHandle, avatar_id: i64) -> Vec<i64> {
    let path = data_dir(app).join("avatar-talents.json");
    let mut cache = read_json::<Map<String, Value>>(&path).unwrap_or_default();
    let key = avatar_id.to_string();
    if let Some(ids) = cache.get(&key).and_then(|v| v.as_array()) {
        return ids.iter().filter_map(|v| v.as_i64()).collect();
    }
    let Ok(d) = get_json::<Value>(&format!("{AMBER}/avatar/{avatar_id}")).await else { return vec![] };
    let mut talents: Vec<(i64, &Value)> = d["data"]["talent"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(k, t)| k.parse::<i64>().ok().map(|n| (n, t)))
        .collect();
    talents.sort_by_key(|(n, _)| *n);
    let ids: Vec<i64> = talents
        .iter()
        .filter(|(_, t)| matches!(t["type"].as_i64(), Some(0) | Some(1)))
        .filter_map(|(_, t)| t["skillId"].as_i64())
        .take(3)
        .collect();
    if ids.len() == 3 {
        cache.insert(key, json!(ids));
        let _ = write_json(&path, &cache);
    }
    ids
}

/// Only the stats the build check and the weapon simulator read (ids: see
/// PROP_ID in lib/builds.ts; 1-9 = base, flat and % of HP, ATK, DEF).
const KEPT_PROPS: [&str; 25] = [
    "1", "2", "3", "4", "5", "6", "7", "8", "9", "20", "22", "23", "26", "28", "30", "40", "41", "42", "43", "44", "45",
    "46", "2000", "2001", "2002",
];
/// Bump when the trimmed showcase changes shape: older caches are refetched.
const SHOWCASE_SCHEMA: u64 = 4;
const COSTUMES_TTL_MS: u64 = 7 * 24 * 60 * 60 * 1000;

/// Costume id → its icon and splash art names ("UI_AvatarIcon_…", "UI_Costume_…"),
/// from Enka.Network's public store (GitHub; nothing about the player is sent).
/// Cached 7 days; empty if it can't be read, then skins just show the default art.
async fn costumes(app: &AppHandle) -> Map<String, Value> {
    let path = data_dir(app).join("costumes.json");
    let cached = read_json::<Value>(&path);
    if let Some(c) = &cached {
        if now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < COSTUMES_TTL_MS {
            return c["costumes"].as_object().cloned().unwrap_or_default();
        }
    }
    let url = "https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/gi/avatars.json";
    let name = |v: &Value| v.as_str().map(|s| s.trim_start_matches("/ui/").trim_end_matches(".png").to_string());
    match get_json::<Value>(url).await {
        Ok(store) => {
            let mut out = Map::new();
            for a in store.as_object().into_iter().flat_map(|m| m.values()) {
                for (id, c) in a["Costumes"].as_object().into_iter().flatten() {
                    out.insert(id.clone(), json!({ "icon": name(&c["Icon"]), "art": name(&c["Art"]) }));
                }
            }
            let _ = write_json(&path, &json!({ "fetchedAt": now_ms(), "costumes": out }));
            out
        }
        Err(_) => cached.and_then(|c| c["costumes"].as_object().cloned()).unwrap_or_default(),
    }
}

/// Namecard and profile picture ids → their image names ("UI_NameCardPic_…",
/// "UI_AvatarIcon_…_Circle"), from Enka.Network's public stores (GitHub;
/// nothing about the player is sent). Cached 7 days, like the costumes.
async fn profile_images(app: &AppHandle) -> Value {
    let path = data_dir(app).join("profile-images.json");
    let cached = read_json::<Value>(&path);
    if let Some(c) = &cached {
        if now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < COSTUMES_TTL_MS {
            return c.clone();
        }
    }
    let store = "https://raw.githubusercontent.com/EnkaNetwork/API-docs/master/store/gi";
    let name = |v: &Value| v.as_str().map(|s| s.trim_start_matches("/ui/").split('.').next().unwrap_or("").to_string());
    let read = |list: Value, key: &str| -> Map<String, Value> {
        list.as_object().into_iter().flatten().filter_map(|(id, v)| Some((id.clone(), json!(name(&v[key])?)))).collect()
    };
    match (get_json::<Value>(&format!("{store}/namecards.json")).await, get_json::<Value>(&format!("{store}/pfps.json")).await) {
        (Ok(cards), Ok(pfps)) => {
            let out = json!({ "fetchedAt": now_ms(), "namecards": read(cards, "Icon"), "pictures": read(pfps, "IconPath") });
            let _ = write_json(&path, &out);
            out
        }
        _ => cached.unwrap_or(Value::Null),
    }
}

fn trim_avatar(a: &Value, order: Vec<i64>, costumes: &Map<String, Value>) -> Value {
    let mut props = Map::new();
    for k in KEPT_PROPS {
        if let Some(v) = a["fightPropMap"].get(k) {
            props.insert(k.to_string(), v.clone());
        }
    }
    let mut weapon = Value::Null;
    let mut artifacts = Vec::new();
    for e in a["equipList"].as_array().into_iter().flatten() {
        let flat = &e["flat"];
        if let Some(w) = e.get("weapon") {
            let refine = w["affixMap"].as_object().and_then(|m| m.values().next()).and_then(|v| v.as_i64()).unwrap_or(0) + 1;
            let stats: Vec<Value> = flat["weaponStats"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|s| json!({ "prop": s["appendPropId"], "value": s["statValue"] }))
                .collect();
            weapon = json!({ "id": e["itemId"], "level": w["level"], "refine": refine, "icon": flat["icon"],
                             "rank": flat["rankLevel"], "stats": stats });
        } else if e.get("reliquary").is_some() {
            let subs: Vec<Value> = flat["reliquarySubstats"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|s| json!({ "prop": s["appendPropId"], "value": s["statValue"] }))
                .collect();
            artifacts.push(json!({
                "slot": flat["equipType"], "setId": flat["setId"], "icon": flat["icon"], "rank": flat["rankLevel"],
                "level": e["reliquary"]["level"].as_i64().map(|l| l - 1),
                "main": { "prop": flat["reliquaryMainstat"]["mainPropId"], "value": flat["reliquaryMainstat"]["statValue"] },
                "subs": subs,
            }));
        }
    }
    let level = a["propMap"]["4001"]["val"].as_str().and_then(|s| s.parse::<i64>().ok());
    let ascension = a["propMap"]["1002"]["val"].as_str().and_then(|s| s.parse::<i64>().ok()).unwrap_or(0);
    json!({
        "id": a["avatarId"],
        "level": level,
        "ascension": ascension,
        "constellation": a["talentIdList"].as_array().map(|l| l.len()).unwrap_or(0),
        "friendship": a["fetterInfo"]["expLevel"],
        "skills": a["skillLevelMap"],
        "talentOrder": order,
        "props": props,
        "weapon": weapon,
        "artifacts": artifacts,
        // The skin worn, if not the default outfit.
        "costume": a["costumeId"].as_i64().and_then(|id| costumes.get(&id.to_string()).cloned()),
    })
}

async fn fetch_showcase(app: &AppHandle, uid: &str) -> Result<Value, String> {
    let res = client()
        .get(format!("https://enka.network/api/uid/{uid}/"))
        .header("User-Agent", "Astrolabe")
        .send()
        .await
        .map_err(|e| format!("Enka.Network injoignable ({e})"))?;
    let status = res.status().as_u16();
    if status != 200 {
        return Err(match status {
            400 => "UID invalide.".into(),
            404 => "Aucun joueur avec cet UID.".into(),
            424 => "Le jeu est en maintenance : réessaie plus tard.".into(),
            429 => "Trop de demandes à Enka.Network : réessaie dans une minute.".into(),
            _ => format!("Enka.Network ne répond pas ({status})."),
        });
    }
    let d: Value = res.json().await.map_err(|e| e.to_string())?;
    let p = &d["playerInfo"];
    let raw: Vec<Value> = d["avatarInfoList"].as_array().cloned().unwrap_or_default();
    let costumes = costumes(app).await;
    let costumes = &costumes;
    let images = profile_images(app).await;
    let image = |kind: &str, id: &Value| images[kind].get(id.to_string()).cloned().unwrap_or(Value::Null);
    let avatars: Vec<Value> = stream::iter(raw)
        .map(|a| async move {
            let order = talent_order(app, a["avatarId"].as_i64().unwrap_or(0)).await;
            trim_avatar(&a, order, costumes)
        })
        .buffered(4)
        .collect()
        .await;
    Ok(json!({
        "uid": uid,
        "v": SHOWCASE_SCHEMA,
        "fetchedAt": now_ms(),
        "ttl": d["ttl"].as_u64().unwrap_or(60),
        "player": {
            "nickname": p["nickname"], "level": p["level"], "worldLevel": p["worldLevel"],
            "signature": p["signature"], "achievements": p["finishAchievementNum"],
            "abyss": if p["towerFloorIndex"].is_null() { Value::Null } else { json!(format!("{}-{}", p["towerFloorIndex"], p["towerLevelIndex"])) },
            "avatarId": p["profilePicture"]["avatarId"],
            "namecard": image("namecards", &p["nameCardId"]),
            "picture": image("pictures", &p["profilePicture"]["id"]),
            "shown": p["showAvatarInfoList"].as_array().map(|l| l.iter().map(|x| json!({ "id": x["avatarId"], "level": x["level"] })).collect::<Vec<_>>()).unwrap_or_default(),
        },
        // Empty when the player hides character details in their profile.
        "avatars": avatars,
    }))
}

pub async fn load_showcase(app: &AppHandle, uid: &str, force: bool) -> Result<Value, String> {
    if uid.len() < 9 || uid.len() > 10 || !uid.chars().all(|c| c.is_ascii_digit()) {
        return Err("Un UID fait 9 ou 10 chiffres.".into());
    }
    let path = data_dir(app).join("showcase.json");
    let cached = read_json::<Value>(&path)
        .filter(|c| c["uid"].as_str() == Some(uid) && c["v"].as_u64() == Some(SHOWCASE_SCHEMA));
    if let Some(c) = &cached {
        // Enka refreshes a profile only once its ttl is over.
        let fresh = now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < c["ttl"].as_u64().unwrap_or(60) * 1000;
        if fresh || !force {
            if fresh || now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < 6 * 60 * 60 * 1000 {
                return Ok(c.clone());
            }
        }
    }
    match fetch_showcase(app, uid).await {
        Ok(v) => {
            let _ = write_json(&path, &v);
            Ok(v)
        }
        Err(e) => cached.ok_or(e),
    }
}

/// One weapon for the showcase simulator: its stats at level 90 (Project
/// Amber: base value × growth curve + ascension bonus) and its passive at
/// each refinement. Weapon curves and details never change: cached for good.
pub async fn load_weapon(app: &AppHandle, id: i64) -> Result<Value, String> {
    let path = data_dir(app).join("weapon-sim.json");
    let mut cache = read_json::<Map<String, Value>>(&path).unwrap_or_default();
    let key = id.to_string();
    // Entries cached before the description was kept are fetched again.
    if let Some(hit) = cache.get(&key).filter(|h| h.get("description").is_some()) {
        return Ok(hit.clone());
    }
    let curve_key = "_curve90".to_string();
    let curve = match cache.get(&curve_key) {
        Some(c) => c.clone(),
        None => {
            let c: Value = get_json("https://gi.yatta.moe/api/v2/static/weaponCurve").await?;
            let at90 = c["data"]["90"]["curveInfos"].clone();
            if at90.is_null() {
                return Err("Project Amber : courbes d'armes illisibles".into());
            }
            cache.insert(curve_key, at90.clone());
            at90
        }
    };
    let d: Value = get_json(&format!("{AMBER}/weapon/{id}")).await?;
    let w = &d["data"];
    let promote_bonus = w["upgrade"]["promote"]
        .as_array()
        .and_then(|p| p.last())
        .map(|p| p["addProps"].clone())
        .unwrap_or(Value::Null);
    let mut base = 0.0;
    let mut sub = Value::Null;
    for p in w["upgrade"]["prop"].as_array().into_iter().flatten() {
        let prop = p["propType"].as_str().unwrap_or("");
        let value = p["initValue"].as_f64().unwrap_or(0.0) * curve[p["type"].as_str().unwrap_or("")].as_f64().unwrap_or(1.0)
            + promote_bonus[prop].as_f64().unwrap_or(0.0);
        if prop == "FIGHT_PROP_BASE_ATTACK" {
            base = value;
        } else if !prop.is_empty() {
            sub = json!({ "prop": prop, "value": value });
        }
    }
    let (passive_name, ranks) = w["affix"]
        .as_object()
        .and_then(|m| m.values().next())
        .map(|a| {
            let mut r: Vec<(String, Value)> = a["upgrade"].as_object().cloned().unwrap_or_default().into_iter().collect();
            r.sort_by(|x, y| x.0.cmp(&y.0));
            (a["name"].clone(), r.into_iter().map(|(_, t)| t).collect::<Vec<_>>())
        })
        .unwrap_or((Value::Null, vec![]));
    let entry = json!({
        "id": id, "name": w["name"], "icon": w["icon"], "rank": w["rank"], "type": w["type"],
        "baseAtk": base, "sub": sub, "description": w["description"], "passive": { "name": passive_name, "ranks": ranks },
    });
    cache.insert(key, entry.clone());
    let _ = write_json(&path, &cache);
    Ok(entry)
}

const CONSTELLATIONS_SCHEMA: u64 = 2;

/// "Rituel du sang" text from Amber: <color=…> tags and escaped newlines out.
fn plain_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut in_tag = false;
    for c in s.replace("\\n", "\n").chars() {
        match c {
            '<' => in_tag = true,
            '>' if in_tag => in_tag = false,
            _ if !in_tag => out.push(c),
            _ => {}
        }
    }
    out.replace("{NON_BREAK_SPACE}", "\u{a0}")
}

/// A character's six constellations and the scaling of its three talents
/// (Project Amber), to show what each constellation does and estimate its
/// gain. Talents: label and param indexes of each line, params per level
/// (1-15). Cached 30 days per character.
pub async fn load_constellations(app: &AppHandle, avatar_id: i64) -> Result<Value, String> {
    let path = data_dir(app).join("avatar-constellations.json");
    let mut cache = read_json::<Map<String, Value>>(&path).unwrap_or_default();
    let key = avatar_id.to_string();
    if let Some(hit) = cache.get(&key) {
        let fresh = now_ms().saturating_sub(hit["fetchedAt"].as_u64().unwrap_or(0)) < 30 * 24 * 60 * 60 * 1000;
        if fresh && hit["v"].as_u64() == Some(CONSTELLATIONS_SCHEMA) {
            return Ok(hit.clone());
        }
    }
    let d = match get_json::<Value>(&format!("{AMBER}/avatar/{avatar_id}")).await {
        Ok(d) => d,
        Err(e) => return cache.get(&key).cloned().ok_or(format!("Project Amber injoignable ({e})")),
    };
    let mut out = shape_constellations(&d["data"]);
    out["v"] = json!(CONSTELLATIONS_SCHEMA);
    out["fetchedAt"] = json!(now_ms());
    cache.insert(key, out.clone());
    let _ = write_json(&path, &cache);
    Ok(out)
}

fn shape_constellations(data: &Value) -> Value {
    // Normal attack, skill, burst: the first three active talents, in Amber's order.
    let mut talents: Vec<(i64, &Value)> = data["talent"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(k, t)| k.parse::<i64>().ok().map(|n| (n, t)))
        .filter(|(_, t)| matches!(t["type"].as_i64(), Some(0) | Some(1)))
        .collect();
    talents.sort_by_key(|(n, _)| *n);
    let mut out_talents = Map::new();
    for ((_, t), slot) in talents.iter().take(3).zip(["normal", "skill", "burst"]) {
        let promote = t["promote"].as_object();
        let first = promote.and_then(|p| p.get("1"));
        let lines: Vec<Value> = first
            .and_then(|f| f["description"].as_array())
            .into_iter()
            .flatten()
            .filter_map(|l| l.as_str())
            .filter(|l| !l.is_empty())
            .filter_map(|l| {
                let (label, fmt) = l.split_once('|')?;
                let params: Vec<u64> = fmt
                    .match_indices("{param")
                    .filter_map(|(i, _)| {
                        let rest = &fmt[i + 6..];
                        rest[..rest.find(':')?].parse::<u64>().ok()
                    })
                    .collect();
                Some(json!({ "label": label, "format": fmt, "params": params }))
            })
            .collect();
        let mut levels: Vec<Value> = Vec::new();
        for lv in 1..=15 {
            match promote.and_then(|p| p.get(&lv.to_string())) {
                Some(p) => levels.push(p["params"].clone()),
                None => break,
            }
        }
        out_talents.insert(slot.to_string(), json!({ "name": t["name"], "lines": lines, "levels": levels }));
    }

    let mut cons: Vec<(i64, &Value)> = data["constellation"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(k, c)| k.parse::<i64>().ok().map(|n| (n, c)))
        .collect();
    cons.sort_by_key(|(n, _)| *n);
    let index_slot = |i: i64| match i {
        1 => Some("normal"),
        2 => Some("skill"),
        9 => Some("burst"),
        _ => None,
    };
    let constellations: Vec<Value> = cons
        .iter()
        .map(|(_, c)| {
            let description = plain_text(c["description"].as_str().unwrap_or(""));
            let extra = &c["extraData"]["addTalentExtraLevel"];
            // Some entries lack Amber's flag: « Niveau d'aptitude X +3 » in the text says it too.
            let by_text = description
                .split_once("Niveau d'aptitude")
                .and_then(|(_, rest)| rest.split_once('+'))
                .and_then(|(_, n)| n.chars().next()?.to_digit(10));
            let boost = (extra.is_object() || by_text.is_some()).then(|| {
                let by_name = out_talents
                    .iter()
                    .find(|(_, t)| t["name"].as_str().is_some_and(|n| !n.is_empty() && description.contains(n)))
                    .map(|(k, _)| k.clone());
                json!({
                    "talent": by_name.or(extra["talentIndex"].as_i64().and_then(index_slot).map(String::from)),
                    "levels": extra["extraLevel"].as_u64().or(by_text.map(u64::from)).unwrap_or(3),
                })
            });
            json!({ "name": c["name"], "description": description, "icon": c["icon"], "boost": boost })
        })
        .collect();

    let team_bonuses: Vec<Value> = data["talent"]
        .as_object()
        .into_iter()
        .flatten()
        .filter_map(|(_, t)| team_bonus(t["description"].as_str()?, t["name"].as_str().unwrap_or("")))
        .collect();

    json!({ "constellations": constellations, "talents": out_talents, "teamBonuses": team_bonuses })
}

/// A team bonus the character takes part in, written in the game as « Si
/// l'équipe contient au moins 2 personnages héxères, elle bénéficie de l'effet
/// <Hexerei : Rituel secret> … », then a paragraph titled with that name saying
/// what it gives this character. Read from the text, so later bonuses written
/// the same way are found too.
fn team_bonus(raw: &str, talent: &str) -> Option<Value> {
    let raw = raw.replace("\\n", "\n");
    let rule = raw.find("Si l'équipe contient au moins ")?;
    let after = &raw[rule + "Si l'équipe contient au moins ".len()..];
    let needs: u64 = after.chars().take_while(|c| c.is_ascii_digit()).collect::<String>().parse().ok()?;
    let effect_at = after.find("bénéficie de l'effet <color=")?;
    let named = &after[effect_at..];
    let open = named.find('>')? + 1;
    let close = named.find("</color>")?;
    let name = named[open..close].trim().to_string();
    // The paragraph titled with the bonus's name.
    let title = format!(">{name}</color>\n");
    let body = raw.rfind(&title).map(|i| &raw[i + title.len()..]).unwrap_or("");
    let body = body.split("\n\n").next().unwrap_or("");
    let effect = strip_links(&plain_text(body)).trim().to_string();
    Some(json!({ "name": name, "needs": needs, "effect": effect, "talent": talent }))
}

/// « {LINK#P1232101}Manifestation…{/LINK} » → « Manifestation… ».
fn strip_links(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find("{LINK#").or_else(|| rest.find("{/LINK}")) {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        rest = rest.find('}').map(|j| &rest[j + 1..]).unwrap_or("");
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod team_bonus_tests {
    use super::team_bonus;

    #[test]
    fn reads_hexerei_from_venti_and_durin() {
        let venti = team_bonus("Après avoir terminé le <color=#FFD780FF>devoir de la sorcière « Du réveil du vent »</color>, Venti devient un personnage <color=#FFD780FF>héxère</color>. Si l'équipe contient au moins 2 personnages héxères, elle bénéficie de l'effet <color=#FFD780FF>Hexerei : Rituel secret</color> qui améliore les personnages héxères.\\n\\n<color=#FFD780FF>Hexerei : Rituel secret</color>\\nPendant la durée de l'œil de la tempête créé par son déchaînement élémentaire <color=#FFD780FF>Ode au vent</color>, pendant 4 s après qu'un personnage déployé à proximité a déclenché une réaction de Dispersion ou d'Astrodispersion, ses DGT augmentent de 50 % et l'œil de la tempête de Venti inflige des DGT d'une valeur équivalant à 135 % des DGT d'origine.", "Veillée").unwrap();
        assert_eq!(venti["name"], "Hexerei : Rituel secret");
        assert_eq!(venti["needs"], 2);
        assert!(venti["effect"].as_str().unwrap().starts_with("Pendant la durée de l'œil de la tempête"));
        let durin = team_bonus("Après avoir terminé le <color=#FFD780FF>devoir de la sorcière « De ce monde »</color>, Durin devient un personnage <color=#FFD780FF>héxère</color>. Si l'équipe contient au moins 2 personnages héxères, elle bénéficie de l'effet <color=#FFD780FF>Hexerei : Rituel secret</color> qui améliore les personnages héxères.\\n\\n<color=#FFD780FF>Hexerei : Rituel secret</color>\\nTous les effets, sauf la durée, de l'aptitude d'élévation {LINK#P1232101}<color=#FFD780FF>Manifestation lumineuse du calcul divin</color>{/LINK} augmentent de 75 %.", "Veillée").unwrap();
        assert_eq!(durin["effect"], "Tous les effets, sauf la durée, de l'aptitude d'élévation Manifestation lumineuse du calcul divin augmentent de 75 %.");
        assert!(team_bonus("Augmente l'ATQ de 20 %.", "x").is_none());
    }
}
