//! Weapons for the weapon farm panel: genshin-db's weapon files (names,
//! rarity, ascension costs) and each character's signature weapon.
//!
//! No data source lists signature weapons, so they come from two places:
//! - a table of the known ones (English names, as in genshin-db);
//! - for characters released after it, a guess from Project Amber's
//!   changelog: the 5★ weapon of the character's type added in the same game
//!   version, kept only when that pairing is unambiguous.
use crate::characters::get_json;
use futures::{stream, StreamExt};
use serde::Deserialize;
use serde_json::Value;
use std::collections::HashMap;

/// English character name -> English signature weapon name.
const KNOWN_SIGNATURES: &[(&str, &str)] = &[
    ("Albedo", "Cinnabar Spindle"),
    ("Alhaitham", "Light of Foliar Incision"),
    ("Arataki Itto", "Redhorn Stonethresher"),
    ("Arlecchino", "Crimson Moon's Semblance"),
    ("Baizhu", "Jadefall's Splendor"),
    ("Chasca", "Astral Vulture's Crimson Plumage"),
    ("Chiori", "Uraku Misugiri"),
    ("Citlali", "Starcaller's Watch"),
    ("Clorinde", "Absolution"),
    ("Cyno", "Staff of the Scarlet Sands"),
    ("Dehya", "Beacon of the Reed Sea"),
    ("Emilie", "Lumidouce Elegy"),
    ("Escoffier", "Symphonist of Scents"),
    ("Eula", "Song of Broken Pines"),
    ("Flins", "Bloodsoaked Ruins"),
    ("Furina", "Splendor of Tranquil Waters"),
    ("Hu Tao", "Staff of Homa"),
    ("Ineffa", "Fractured Halo"),
    ("Kaedehara Kazuha", "Freedom-Sworn"),
    ("Kamisato Ayaka", "Mistsplitter Reforged"),
    ("Kamisato Ayato", "Haran Geppaku Futsu"),
    ("Kinich", "Fang of the Mountain King"),
    ("Lauma", "Nightweaver's Looking Glass"),
    ("Lyney", "The First Great Magic"),
    ("Mavuika", "A Thousand Blazing Suns"),
    ("Mualani", "Surf's Up"),
    ("Nahida", "A Thousand Floating Dreams"),
    ("Navia", "Verdict"),
    ("Nefer", "Reliquary of Truth"),
    ("Neuvillette", "Tome of the Eternal Flow"),
    ("Nilou", "Key of Khaj-Nisut"),
    ("Raiden Shogun", "Engulfing Lightning"),
    ("Sangonomiya Kokomi", "Everlasting Moonglow"),
    ("Shenhe", "Calamity Queller"),
    ("Sigewinne", "Silvershower Heartstrings"),
    ("Skirk", "Azurelight"),
    ("Tartaglia", "Polar Star"),
    ("Tighnari", "Hunter's Path"),
    ("Varesa", "Vivid Notions"),
    ("Venti", "Elegy for the End"),
    ("Wanderer", "Tulaytullah's Remembrance"),
    ("Wriothesley", "Cashflow Supervision"),
    ("Xianyun", "Crane's Echoing Call"),
    ("Xiao", "Primordial Jade Winged-Spear"),
    ("Xilonen", "Peak Patrol Song"),
    ("Yae Miko", "Kagura's Verity"),
    ("Yelan", "Aqua Simulacra"),
    ("Yoimiya", "Thundering Pulse"),
    ("Yumemizuki Mizuki", "Sunny Morning Sleep-In"),
    ("Zhongli", "Vortex Vanquisher"),
];

pub type Costs = HashMap<String, Vec<RawCost>>;

#[derive(Deserialize, Clone)]
pub struct RawCost {
    pub id: i64,
    pub name: String,
    pub count: i64,
}

#[derive(Deserialize)]
pub struct RawWeapon {
    pub id: i64,
    pub name: String,
    #[serde(default)]
    pub rarity: i64,
    #[serde(default, rename = "weaponText")]
    pub weapon_text: Option<String>,
    #[serde(default)]
    pub costs: Option<Costs>,
}

pub struct WeaponFile {
    pub key: String,
    pub fr: RawWeapon,
    pub en: RawWeapon,
}

/// Every weapon, French and English (the English cost names give the
/// material file slugs, like for characters).
pub async fn fetch_weapons(raw: &str, api_list: &str, concurrency: usize) -> Result<Vec<WeaponFile>, String> {
    let listing: Vec<Value> = get_json(api_list).await?;
    let files: Vec<String> = listing
        .iter()
        .filter_map(|f| f["name"].as_str().map(String::from))
        .filter(|n| n.ends_with(".json"))
        .collect();
    let weapons = stream::iter(files)
        .map(|file| async move {
            let (fr_url, en_url) = (format!("{raw}/French/weapons/{file}"), format!("{raw}/English/weapons/{file}"));
            let (fr, en) = futures::try_join!(get_json::<RawWeapon>(&fr_url), get_json::<RawWeapon>(&en_url))
            .ok()?;
            Some(WeaponFile { key: file.trim_end_matches(".json").to_string(), fr, en })
        })
        .buffer_unordered(concurrency)
        .filter_map(|w| async move { w })
        .collect()
        .await;
    Ok(weapons)
}

/// A character as the signature guess needs it.
pub struct SignatureInput<'a> {
    pub id: Option<i64>,
    pub name_en: &'a str,
    pub name_fr: &'a str,
}

/// French character name -> French signature weapon name.
pub async fn signatures(
    characters: &[SignatureInput<'_>],
    weapons: &[WeaponFile],
    amber: &str,
    amber_changelog: &str,
) -> HashMap<String, String> {
    let fr_by_en: HashMap<&str, &str> = weapons.iter().map(|w| (w.en.name.as_str(), w.fr.name.as_str())).collect();
    let fr_by_id: HashMap<i64, &str> = weapons.iter().map(|w| (w.fr.id, w.fr.name.as_str())).collect();
    let mut out = HashMap::new();
    for c in characters {
        if let Some((_, weapon)) = KNOWN_SIGNATURES.iter().find(|(name, _)| *name == c.name_en) {
            if let Some(fr) = fr_by_en.get(weapon) {
                out.insert(c.name_fr.to_string(), fr.to_string());
            }
        }
    }
    // Newer characters: guess from Project Amber. Any failure just leaves them out.
    let guessed = guess_from_changelog(amber, amber_changelog).await.unwrap_or_default();
    for c in characters {
        if out.contains_key(c.name_fr) {
            continue;
        }
        let Some(weapon_id) = c.id.and_then(|id| guessed.get(&id)) else { continue };
        if let Some(fr) = fr_by_id.get(weapon_id) {
            out.insert(c.name_fr.to_string(), fr.to_string());
        }
    }
    out
}

/// Character id -> weapon id: in each game version, a 5★ character whose
/// weapon type got exactly one new 5★ weapon, with no other new 5★ character
/// of that type.
async fn guess_from_changelog(amber: &str, amber_changelog: &str) -> Result<HashMap<i64, i64>, String> {
    let (avatar_url, weapon_url) = (format!("{amber}/avatar"), format!("{amber}/weapon"));
    let (changelog, avatars, weapons) = futures::try_join!(
        get_json::<Value>(amber_changelog),
        get_json::<Value>(&avatar_url),
        get_json::<Value>(&weapon_url),
    )?;
    let avatars = &avatars["data"]["items"];
    let weapons = &weapons["data"]["items"];
    let five_star = |list: &Value, id: &str| list[id]["rank"].as_i64() == Some(5);
    let mut out = HashMap::new();
    for version in changelog["data"].as_object().into_iter().flat_map(|o| o.values()) {
        let items = &version["items"];
        let ids = |kind: &str| -> Vec<String> {
            items[kind].as_array().into_iter().flatten().filter_map(|v| v.as_str().map(String::from)).collect()
        };
        let new_avatars: Vec<String> = ids("avatar").into_iter().filter(|a| five_star(avatars, a)).collect();
        let new_weapons: Vec<String> = ids("weapon").into_iter().filter(|w| five_star(weapons, w)).collect();
        for avatar in &new_avatars {
            let kind = &avatars[avatar.as_str()]["weaponType"];
            let rivals = new_avatars.iter().filter(|a| &avatars[a.as_str()]["weaponType"] == kind).count();
            let candidates: Vec<&String> =
                new_weapons.iter().filter(|w| &weapons[w.as_str()]["type"] == kind).collect();
            if rivals != 1 || candidates.len() != 1 {
                continue;
            }
            if let (Ok(a), Ok(w)) = (avatar.parse::<i64>(), candidates[0].parse::<i64>()) {
                out.insert(a, w);
            }
        }
    }
    Ok(out)
}
