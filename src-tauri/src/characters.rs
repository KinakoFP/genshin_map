//! Runtime character/cost data from genshin-db's GitHub data files (port of
//! main/characterData.ts). Cached 24h; the UI falls back to bundled JSON.
use crate::{
    hoyolab::client,
    store::{data_dir, now_ms, read_json, write_json},
};
use futures::{stream, StreamExt};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use tauri::AppHandle;

const RAW: &str = "https://raw.githubusercontent.com/theBowja/genshin-db/main/src/data";
const API_LIST: &str = "https://api.github.com/repos/theBowja/genshin-db/contents/src/data/French/characters";
const CACHE_TTL_MS: u64 = 24 * 60 * 60 * 1000;
const CONCURRENCY: usize = 16;
const MORA_ID: i64 = 202;

type Costs = HashMap<String, Vec<RawCost>>;

#[derive(Deserialize, Clone)]
struct RawCost {
    id: i64,
    name: String,
    count: i64,
}

#[derive(Deserialize)]
struct RawCharacter {
    name: String,
    #[serde(default)]
    rarity: i64,
    #[serde(default, rename = "elementText")]
    element_text: Option<String>,
    #[serde(default)]
    costs: Option<Costs>,
}

#[derive(Deserialize)]
struct RawMaterial {
    #[serde(default)]
    rarity: Option<i64>,
    #[serde(default, rename = "typeText")]
    type_text: Option<String>,
}

async fn get_json<T: serde::de::DeserializeOwned>(url: &str) -> Result<T, String> {
    let res = client().get(url).send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("{} {url}", res.status()));
    }
    res.json().await.map_err(|e| e.to_string())
}

fn slug(english_name: &str) -> String {
    english_name.to_lowercase().chars().filter(|c| c.is_ascii_alphanumeric()).collect()
}

fn is_local_specialty(type_text: &str) -> bool {
    type_text.starts_with("Produit de ") || type_text.starts_with("Produit d'")
}

struct PerFile {
    key: String,
    fr: RawCharacter,
    en: RawCharacter,
    talents: Option<RawCharacter>,
}

type Meta = (Option<i64>, Option<String>);

fn cost_json(m: &RawCost, meta: &HashMap<i64, Meta>) -> Value {
    let (rarity, type_text) = meta.get(&m.id).cloned().unwrap_or((None, None));
    json!({ "id": m.id, "name": m.name, "count": m.count, "rarity": rarity, "typeText": type_text })
}

fn phases(costs: &Option<Costs>, prefix: &str, from: u32, to: u32, meta: &HashMap<i64, Meta>) -> Option<Vec<Vec<Value>>> {
    let costs = costs.as_ref()?;
    (from..=to)
        .map(|n| costs.get(&format!("{prefix}{n}")).map(|l| l.iter().map(|m| cost_json(m, meta)).collect()))
        .collect()
}

async fn fetch_character_data() -> Result<Value, String> {
    let listing: Vec<Value> = get_json(API_LIST).await?;
    let files: Vec<String> = listing
        .iter()
        .filter_map(|f| f["name"].as_str().map(String::from))
        .filter(|n| n.ends_with(".json") && !n.starts_with("manekin"))
        .collect();

    let images: Value = get_json(&format!("{RAW}/image/characters.json")).await?;

    let per_file: Vec<PerFile> = stream::iter(files)
        .map(|file| async move {
            let fr_url = format!("{RAW}/French/characters/{file}");
            let en_url = format!("{RAW}/English/characters/{file}");
            let (fr, en) = futures::try_join!(
                get_json::<RawCharacter>(&fr_url),
                get_json::<RawCharacter>(&en_url),
            )?;
            let talents = get_json::<RawCharacter>(&format!("{RAW}/French/talents/{file}")).await.ok();
            Ok::<_, String>(PerFile { key: file.trim_end_matches(".json").to_string(), fr, en, talents })
        })
        .buffer_unordered(CONCURRENCY)
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect::<Result<_, _>>()?;

    // Material meta lives in per-material files named after the English slug;
    // English and French cost lists share ids and order.
    let mut slug_by_id: HashMap<i64, String> = HashMap::new();
    let mut add_slugs = |fr: &Option<Costs>, en: &Option<Costs>| {
        for (phase, list) in fr.iter().flatten() {
            for (i, m) in list.iter().enumerate() {
                if let Some(en_name) = en.as_ref().and_then(|c| c.get(phase)).and_then(|l| l.get(i)) {
                    slug_by_id.entry(m.id).or_insert_with(|| slug(&en_name.name));
                }
            }
        }
    };
    for p in &per_file {
        add_slugs(&p.fr.costs, &p.en.costs);
    }
    let talent_inputs: Vec<(String, Option<Costs>)> = per_file
        .iter()
        .filter_map(|p| p.talents.as_ref().map(|t| (p.key.clone(), t.costs.clone())))
        .collect();
    let talent_en: Vec<(Option<Costs>, Option<Costs>)> = stream::iter(talent_inputs)
        .map(|(key, fr_costs)| async move {
            let en = get_json::<RawCharacter>(&format!("{RAW}/English/talents/{key}.json")).await.ok();
            (fr_costs, en.and_then(|e| e.costs))
        })
        .buffer_unordered(CONCURRENCY)
        .collect()
        .await;
    for (fr, en) in &talent_en {
        add_slugs(fr, en);
    }

    let mut meta: HashMap<i64, Meta> = stream::iter(slug_by_id.into_iter().filter(|(id, _)| *id != MORA_ID))
        .map(|(id, s)| async move {
            let m = get_json::<RawMaterial>(&format!("{RAW}/French/materials/{s}.json")).await.ok();
            (id, (m.as_ref().and_then(|m| m.rarity), m.and_then(|m| m.type_text)))
        })
        .buffer_unordered(CONCURRENCY)
        .collect::<Vec<_>>()
        .await
        .into_iter()
        .collect();
    meta.insert(MORA_ID, (None, Some("Monnaie".into())));

    let mut characters: Vec<(String, Value)> = Vec::new();
    let mut costs = serde_json::Map::new();
    for p in &per_file {
        let Some(ascension) = phases(&p.fr.costs, "ascend", 1, 6, &meta) else { continue };
        let Some(icon) = images[&p.key]["mihoyo_icon"].as_str() else { continue };
        let first = &ascension[0];
        let name_where = |pred: &dyn Fn(&str) -> bool| {
            first.iter().find(|m| m["typeText"].as_str().is_some_and(pred)).and_then(|m| m["name"].as_str()).map(String::from)
        };
        let specialty = name_where(&is_local_specialty);
        let family = name_where(&|t| t == "Matériau d'amélioration de personnage et d'arme");
        characters.push((
            p.fr.name.to_lowercase(),
            json!({
                "name": p.fr.name,
                "element": p.fr.element_text.clone().unwrap_or_else(|| "Aucun".into()),
                "rarity": p.fr.rarity,
                "icon": icon,
                "specialty": specialty,
                "commonFamilyKey": family,
            }),
        ));
        let talent = p.talents.as_ref().and_then(|t| phases(&t.costs, "lvl", 2, 10, &meta));
        costs.insert(p.fr.name.clone(), json!({ "ascension": ascension, "talent": talent }));
    }
    characters.sort_by(|a, b| a.0.cmp(&b.0));
    Ok(json!({
        "fetchedAt": now_ms(),
        "characters": characters.into_iter().map(|c| c.1).collect::<Vec<_>>(),
        "costs": costs,
    }))
}

pub async fn load_character_data(app: &AppHandle, force: bool) -> Result<Value, String> {
    // One refresh at a time; later callers then find the fresh cache.
    static LOCK: tauri::async_runtime::Mutex<()> = tauri::async_runtime::Mutex::const_new(());
    let _guard = LOCK.lock().await;

    let path = data_dir(app).join("character-data.json");
    let cached = read_json::<Value>(&path);
    if !force {
        if let Some(c) = &cached {
            if now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < CACHE_TTL_MS {
                return Ok(c.clone());
            }
        }
    }
    match fetch_character_data().await {
        Ok(data) => {
            let _ = write_json(&path, &data);
            Ok(data)
        }
        // Stale data beats nothing when offline.
        Err(e) => cached.ok_or(e),
    }
}
