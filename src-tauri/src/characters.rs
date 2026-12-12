//! Runtime character, cost, material-source and talent-domain data from
//! genshin-db's GitHub data files (port of main/characterFetch.ts). Cached
//! 24h; the UI falls back to the snapshot bundled at build time.
use crate::{
    hoyolab::client,
    store::{data_dir, now_ms, read_json, write_json},
    weapons::{fetch_weapons, signatures, Costs, RawCost, SignatureInput},
};
use futures::{stream, StreamExt};
use serde::Deserialize;
use serde_json::{json, Value};
use std::collections::HashMap;
use tauri::AppHandle;

const RAW: &str = "https://raw.githubusercontent.com/theBowja/genshin-db/main/src/data";
const API_LIST: &str = "https://api.github.com/repos/theBowja/genshin-db/contents/src/data/French/characters";
const API_DOMAINS: &str = "https://api.github.com/repos/theBowja/genshin-db/contents/src/data/French/domains";
const API_WEAPONS: &str = "https://api.github.com/repos/theBowja/genshin-db/contents/src/data/French/weapons";
/// Project Amber: which characters and weapons each game version added
/// (from 3.0 on), used to guess the signature weapon of new characters.
const AMBER: &str = "https://gi.yatta.moe/api/v2/fr";
const AMBER_CHANGELOG: &str = "https://gi.yatta.moe/api/v2/static/changelog";
const CACHE_TTL_MS: u64 = 24 * 60 * 60 * 1000;
/// Bump when the payload's content rules change, so caches written by an
/// older build are refetched at once instead of after the 24h TTL.
const CACHE_SCHEMA: u64 = 5;
const CONCURRENCY: usize = 16;
const MORA_ID: i64 = 202;


#[derive(Deserialize)]
struct RawCharacter {
    #[serde(default)]
    id: Option<i64>,
    name: String,
    #[serde(default, rename = "weaponText")]
    weapon_text: Option<String>,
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
    name: Option<String>,
    #[serde(default)]
    rarity: Option<i64>,
    #[serde(default, rename = "typeText")]
    type_text: Option<String>,
    #[serde(default)]
    sources: Vec<String>,
    /// Domain materials only (talent books, weapon ascension materials).
    #[serde(default, rename = "daysOfWeek")]
    days_of_week: Vec<String>,
}

#[derive(Deserialize)]
struct RawReward {
    name: String,
}

#[derive(Deserialize)]
struct RawDomain {
    #[serde(default, rename = "daysOfWeek")]
    days_of_week: Vec<String>,
    #[serde(default, rename = "rewardPreview")]
    reward_preview: Vec<RawReward>,
}

fn weekday(day: &str) -> Option<u8> {
    Some(match day {
        "Dimanche" => 0,
        "Lundi" => 1,
        "Mardi" => 2,
        "Mercredi" => 3,
        "Jeudi" => 4,
        "Vendredi" => 5,
        "Samedi" => 6,
        _ => return None,
    })
}

/// Weekdays (0 = Sunday) each talent book ("Enseignement de ...") can be
/// farmed, read from the talent-book domains ("Domaine de la maîtrise").
async fn fetch_talent_book_days() -> Result<HashMap<String, Vec<u8>>, String> {
    let listing: Vec<Value> = get_json(API_DOMAINS).await?;
    let files: Vec<String> = listing
        .iter()
        .filter_map(|f| f["name"].as_str().map(String::from))
        .filter(|n| n.starts_with("domainofmastery"))
        .collect();
    let domains: Vec<RawDomain> = stream::iter(files)
        .map(|file| async move { get_json::<RawDomain>(&format!("{RAW}/French/domains/{file}")).await.ok() })
        .buffer_unordered(CONCURRENCY)
        .filter_map(|d| async move { d })
        .collect()
        .await;
    let mut out = HashMap::new();
    for d in domains {
        let mut days: Vec<u8> = d.days_of_week.iter().filter_map(|x| weekday(x)).collect();
        days.sort_unstable();
        days.dedup();
        if days.is_empty() {
            continue;
        }
        for r in d.reward_preview.iter().filter(|r| r.name.starts_with("Enseignement ")) {
            out.insert(r.name.clone(), days.clone());
        }
    }
    Ok(out)
}

pub(crate) async fn get_json<T: serde::de::DeserializeOwned>(url: &str) -> Result<T, String> {
    let res = client().get(url).send().await.map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("{} {url}", res.status()));
    }
    res.json().await.map_err(|e| e.to_string())
}

fn slug(english_name: &str) -> String {
    english_name.to_lowercase().chars().filter(|c| c.is_ascii_alphanumeric()).collect()
}

/// Accent-insensitive sort key, so "Émilie" sorts among the E's like the
/// TypeScript fetcher's `localeCompare(…, 'fr')`.
fn sort_key(name: &str) -> String {
    name.to_lowercase()
        .chars()
        .map(|c| match c {
            'à' | 'â' | 'ä' => 'a',
            'ç' => 'c',
            'é' | 'è' | 'ê' | 'ë' => 'e',
            'î' | 'ï' => 'i',
            'ô' | 'ö' => 'o',
            'ù' | 'û' | 'ü' => 'u',
            other => other,
        })
        .collect()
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

/// Character portrait, from Project Amber's asset mirror (already the source
/// of material icons). genshin-db's `mihoyo_icon` links 404 for most recent
/// characters (54 of 124 checked), and its image index lags new
/// releases entirely (no entry for Mitya/Valeriy while their stats were in),
/// so it only supplies the file name — else the usual `UI_AvatarIcon_<Name>`.
/// A wrong guess only shows the initial (see CharacterAvatar.tsx).
fn character_icon(image: &Value, english_name: &str) -> String {
    let file = image["filename_icon"].as_str().map(String::from).unwrap_or_else(|| {
        let id: String = english_name.chars().filter(|c| c.is_ascii_alphanumeric()).collect();
        format!("UI_AvatarIcon_{id}")
    });
    format!("https://gi.yatta.moe/assets/UI/{file}.png")
}

async fn fetch_character_data() -> Result<Value, String> {
    let listing: Vec<Value> = get_json(API_LIST).await?;
    let files: Vec<String> = listing
        .iter()
        .filter_map(|f| f["name"].as_str().map(String::from))
        .filter(|n| n.ends_with(".json") && !n.starts_with("manekin"))
        .collect();

    let images_url = format!("{RAW}/image/characters.json");
    let weapon_images_url = format!("{RAW}/image/weapons.json");
    let (images, talent_book_days, weapon_images, weapons) = futures::try_join!(
        get_json::<Value>(&images_url),
        fetch_talent_book_days(),
        get_json::<Value>(&weapon_images_url),
        fetch_weapons(RAW, API_WEAPONS, CONCURRENCY),
    )?;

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
    // English name per French material name: fallback for map labels whose
    // French translation differs from genshin-db's.
    let mut english_names: HashMap<String, String> = HashMap::new();
    let mut add_slugs = |fr: &Option<Costs>, en: &Option<Costs>| {
        for (phase, list) in fr.iter().flatten() {
            for (i, m) in list.iter().enumerate() {
                if let Some(en_name) = en.as_ref().and_then(|c| c.get(phase)).and_then(|l| l.get(i)) {
                    english_names.entry(m.name.clone()).or_insert_with(|| en_name.name.clone());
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
    for w in &weapons {
        add_slugs(&w.fr.costs, &w.en.costs);
    }

    let materials: Vec<(i64, Option<RawMaterial>)> = stream::iter(slug_by_id.into_iter().filter(|(id, _)| *id != MORA_ID))
        .map(|(id, s)| async move {
            (id, get_json::<RawMaterial>(&format!("{RAW}/French/materials/{s}.json")).await.ok())
        })
        .buffer_unordered(CONCURRENCY)
        .collect()
        .await;
    let mut meta: HashMap<i64, Meta> = HashMap::new();
    // genshin-db "sources" per material, e.g. "Butin d'Opritchniki Fatui": the
    // UI matches them against map enemies (lib/farmSources.ts).
    let mut material_sources: HashMap<String, Vec<String>> = HashMap::new();
    // Weekdays (0 = Sunday) each weapon ascension material can be farmed in its domain.
    let mut weapon_material_days: HashMap<String, Vec<u8>> = HashMap::new();
    for (id, m) in materials {
        let Some(m) = m else {
            meta.insert(id, (None, None));
            continue;
        };
        if let Some(name) = &m.name {
            if !m.sources.is_empty() {
                material_sources.insert(name.clone(), m.sources.clone());
            }
            if m.type_text.as_deref() == Some("Matériau d'élévation d'arme") {
                let mut days: Vec<u8> = m.days_of_week.iter().filter_map(|d| weekday(d)).collect();
                days.sort_unstable();
                days.dedup();
                if !days.is_empty() {
                    weapon_material_days.insert(name.clone(), days);
                }
            }
        }
        meta.insert(id, (m.rarity, m.type_text));
    }
    meta.insert(MORA_ID, (None, Some("Monnaie".into())));

    let mut characters: Vec<(String, Value)> = Vec::new();
    let mut costs = serde_json::Map::new();
    for p in &per_file {
        let Some(ascension) = phases(&p.fr.costs, "ascend", 1, 6, &meta) else { continue };
        let icon = character_icon(&images[&p.key], &p.en.name);
        let first = &ascension[0];
        let name_where = |pred: &dyn Fn(&str) -> bool| {
            first.iter().find(|m| m["typeText"].as_str().is_some_and(pred)).and_then(|m| m["name"].as_str()).map(String::from)
        };
        let specialty = name_where(&is_local_specialty);
        let family = name_where(&|t| t == "Matériau d'amélioration de personnage et d'arme");
        characters.push((
            sort_key(&p.fr.name),
            json!({
                "name": p.fr.name,
                "nameEn": p.en.name,
                "element": p.fr.element_text.clone().unwrap_or_else(|| "Aucun".into()),
                "rarity": p.fr.rarity,
                "weaponType": p.fr.weapon_text,
                "icon": icon,
                "specialty": specialty,
                "commonFamilyKey": family,
            }),
        ));
        let talent = p.talents.as_ref().and_then(|t| phases(&t.costs, "lvl", 2, 10, &meta));
        costs.insert(p.fr.name.clone(), json!({ "ascension": ascension, "talent": talent }));
    }
    characters.sort_by(|a, b| a.0.cmp(&b.0));

    // Weapons with ascension costs (1-2★ ones stop after 4 phases).
    let mut weapon_list: Vec<(i64, String, Value)> = Vec::new();
    let mut weapon_costs = serde_json::Map::new();
    for w in &weapons {
        // A few variants share a French name (quest copies): keep one.
        if weapon_costs.contains_key(&w.fr.name) {
            continue;
        }
        let Some(c) = &w.fr.costs else { continue };
        let count = (1..=6).take_while(|n| c.contains_key(&format!("ascend{n}"))).count() as u32;
        let Some(ascension) = (count > 0).then(|| phases(&w.fr.costs, "ascend", 1, count, &meta)).flatten() else {
            continue;
        };
        // No image: a quest-only copy (the Isshin variants), not a weapon to farm.
        let Some(icon) = weapon_images[&w.key]["filename_icon"]
            .as_str()
            .map(|f| format!("https://gi.yatta.moe/assets/UI/{f}.png"))
        else {
            continue;
        };
        weapon_list.push((
            -w.fr.rarity,
            sort_key(&w.fr.name),
            json!({
                "name": w.fr.name,
                "nameEn": w.en.name,
                "rarity": w.fr.rarity,
                "type": w.fr.weapon_text,
                "icon": icon,
            }),
        ));
        weapon_costs.insert(w.fr.name.clone(), json!(ascension));
    }
    weapon_list.sort_by(|a, b| (a.0, &a.1).cmp(&(b.0, &b.1)));
    let inputs: Vec<SignatureInput> = per_file
        .iter()
        .map(|p| SignatureInput { id: p.fr.id, name_en: &p.en.name, name_fr: &p.fr.name })
        .collect();
    let signature_weapons = signatures(&inputs, &weapons, AMBER, AMBER_CHANGELOG).await;

    Ok(json!({
        "fetchedAt": now_ms(),
        "schema": CACHE_SCHEMA,
        "characters": characters.into_iter().map(|c| c.1).collect::<Vec<_>>(),
        "costs": costs,
        "materialSources": material_sources,
        "talentBookDays": talent_book_days,
        "englishNames": english_names,
        "weapons": weapon_list.into_iter().map(|w| w.2).collect::<Vec<_>>(),
        "weaponCosts": weapon_costs,
        "weaponMaterialDays": weapon_material_days,
        "signatureWeapons": signature_weapons,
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
            let fresh = now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < CACHE_TTL_MS;
            if fresh && c["schema"].as_u64() == Some(CACHE_SCHEMA) {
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

#[cfg(test)]
mod tests {
    /// Network test, run on demand: `cargo test -- --ignored fetches_character_data`.
    /// Writes the payload to $CHARACTER_DATA_OUT when set, to diff against the
    /// TypeScript fetcher's snapshot (src/renderer/src/data/characterData.json).
    #[test]
    #[ignore]
    fn fetches_character_data() {
        let data = tauri::async_runtime::block_on(super::fetch_character_data()).expect("fetch");
        assert!(data["characters"].as_array().is_some_and(|c| c.len() > 100));
        assert!(data["talentBookDays"].as_object().is_some_and(|d| d.len() >= 20));
        if let Ok(path) = std::env::var("CHARACTER_DATA_OUT") {
            std::fs::write(path, serde_json::to_vec(&data).unwrap()).unwrap();
        }
    }
}
