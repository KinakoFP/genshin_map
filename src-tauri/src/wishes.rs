//! Wish history: reads it from HoYoverse's own endpoint (the one the in-game
//! page uses) and keeps it here, as the server forgets wishes after a few
//! months. That endpoint needs the temporary key found in the history page's
//! address, taken from the game's web cache, the clipboard, or a pasted link.
//! The key only ever goes to HoYoverse: the address is rebuilt around it, so
//! a pasted link can't send it elsewhere, and it is never stored nor shown in
//! an error. Same methods as paimon.moe's import page (MIT).
use crate::{
    hoyolab::client,
    store::{data_dir, now_ms, read_json, write_json},
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, SystemTime},
};
use tauri::{AppHandle, Emitter};

/// Character (301 also returns the second one, 400), weapon, chronicled, standard, beginners.
const BANNERS: [&str; 5] = ["301", "302", "500", "200", "100"];
const PAGE: usize = 20;
/// Dates and featured items of every past banner, to tell won and lost 50/50.
const HISTORY: &str = "https://raw.githubusercontent.com/MadeBaruna/paimon-moe/main/src/data/banners.js";
const HISTORY_TTL_MS: u64 = 12 * 60 * 60 * 1000;
const SCRIPT: &str = include_str!("../scripts/voeux.ps1");
const DROP: &str = "voeux-lien.txt";

static IMPORTING: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
pub struct Wish {
    id: String,
    /// English, which is how banners and items are matched.
    name: String,
    rank: u8,
    /// Server time, "2026-12-16 02:03:04".
    time: String,
    /// 301 or 400 on the character banners.
    gacha: String,
}

#[derive(Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
struct Account {
    region: String,
    updated_at: u64,
    /// Oldest first, by banner.
    wishes: BTreeMap<String, Vec<Wish>>,
    /// Stretches HoYoverse had already forgotten when imported: wishes made
    /// there may be missing.
    gaps: Vec<Gap>,
}

#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
pub struct Gap {
    banner: String,
    /// Time of the last wish kept before, and of the first one read after.
    after: String,
    before: String,
}

/// A gap when the server's history ran out before reaching the wishes kept
/// from last time: what lay between them is gone from HoYoverse.
fn gap_between(kept: Option<&Vec<Wish>>, new: &[Wish], reached_end: bool, banner: &str) -> Option<Gap> {
    let last = kept?.last()?;
    // New wishes come newest first: the oldest read is the last one.
    let first = new.last()?;
    let newer = (first.id.len(), &first.id) > (last.id.len(), &last.id);
    (reached_end && newer).then(|| Gap { banner: banner.into(), after: last.time.clone(), before: first.time.clone() })
}
type Accounts = BTreeMap<String, Account>;

fn store_path(app: &AppHandle) -> PathBuf {
    data_dir(app).join("wishes.json")
}

/// A missing file is an empty history; an unreadable one is an error, so that
/// an import never replaces it with only the last months.
fn read_accounts(path: &Path) -> Result<Accounts, String> {
    match fs::read(path) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|_| format!("Historique enregistré illisible : {}", path.display())),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Accounts::new()),
        Err(e) => Err(format!("Historique enregistré illisible ({e})")),
    }
}

// ---- Finding the link

#[derive(Clone, PartialEq, Debug)]
struct Key {
    /// As in an address (percent-encoded).
    authkey: String,
    china: bool,
}

/// Keys of the wish history addresses in a text, latest first.
fn keys_in(text: &str, any_page: bool) -> Vec<Key> {
    let mut out: Vec<Key> = Vec::new();
    let mut starts: Vec<usize> = text.match_indices("https://").map(|(i, _)| i).collect();
    starts.reverse();
    for start in starts {
        let end = text[start..]
            .find(|c: char| !c.is_ascii_graphic() || "\"'<>`".contains(c))
            .map_or(text.len(), |n| start + n);
        let url = text[start..end].replace("&amp;", "&");
        let query = url.split_once('?').map_or("", |(_, q)| q);
        let query = query.split('#').next().unwrap_or("");
        let Some(raw) = query.split('&').find_map(|p| p.strip_prefix("authkey=")) else { continue };
        if raw.is_empty() || !(any_page || url.contains("gacha")) {
            continue;
        }
        if !raw.chars().all(|c| c.is_ascii_alphanumeric() || "%+/=-_.~".contains(c)) {
            continue;
        }
        let authkey = if raw.contains('%') {
            raw.to_string()
        } else {
            raw.replace('+', "%2B").replace('/', "%2F").replace('=', "%3D")
        };
        let china = url.contains("hk4e_cn") || url.starts_with("https://webstatic.mihoyo.com");
        let key = Key { authkey, china };
        if !out.contains(&key) {
            out.push(key);
        }
        // An old cache holds many expired ones.
        if out.len() == 6 {
            break;
        }
    }
    out
}

/// The game's data folder, as its log writes it ("C:/…/GenshinImpact_Data").
fn data_folder_in(log: &str) -> Option<PathBuf> {
    log.lines().find_map(|line| {
        let end = ["GenshinImpact_Data", "YuanShen_Data"].iter().find_map(|n| line.find(n).map(|i| i + n.len()))?;
        let part = &line[..end];
        // The drive: one letter, then ":/" (but not "https://").
        let start = part.char_indices().find_map(|(i, c)| {
            let rest = part[i..].as_bytes();
            let drive = c.is_ascii_alphabetic() && rest.len() > 3 && rest[1] == b':';
            (drive && matches!(rest[2], b'/' | b'\\') && !matches!(rest[3], b'/' | b'\\')).then_some(i)
        })?;
        Some(PathBuf::from(&part[start..]))
    })
}

fn game_folders() -> Vec<PathBuf> {
    let Some(home) = std::env::var_os("USERPROFILE") else { return Vec::new() };
    let logs = Path::new(&home).join("AppData").join("LocalLow").join("miHoYo");
    ["Genshin Impact", "原神"]
        .iter()
        .filter_map(|n| fs::read(logs.join(n).join("output_log.txt")).ok())
        .filter_map(|b| data_folder_in(&String::from_utf8_lossy(&b)))
        .collect()
}

/// The web cache files under a folder of the game (any level of it), latest first.
fn caches_under(folder: &Path) -> Vec<PathBuf> {
    if folder.is_file() {
        return vec![folder.to_path_buf()];
    }
    let cache = |d: PathBuf| d.join("Cache").join("Cache_Data").join("data_2");
    let game = folder.join("Genshin Impact game");
    let mut found: Vec<(SystemTime, PathBuf)> = Vec::new();
    for base in [folder, game.as_path()] {
        for sub in ["", "GenshinImpact_Data", "YuanShen_Data"] {
            let web = if base.ends_with("webCaches") { base.to_path_buf() } else { base.join(sub).join("webCaches") };
            let versions = fs::read_dir(&web).into_iter().flatten().flatten().map(|e| e.path());
            for file in versions.map(cache).chain([cache(web.clone())]) {
                if let Ok(at) = fs::metadata(&file).and_then(|m| m.modified()) {
                    if !found.iter().any(|(_, f)| *f == file) {
                        found.push((at, file));
                    }
                }
            }
        }
    }
    found.sort_by(|a, b| b.0.cmp(&a.0));
    found.into_iter().map(|(_, f)| f).collect()
}

const OPEN_HISTORY: &str = "Ouvre l’historique des vœux en jeu, attends qu’il s’affiche, puis réessaie.";

fn keys_in_cache(folders: &[PathBuf]) -> Result<Vec<Key>, String> {
    let mut error = None;
    for file in folders.iter().flat_map(|f| caches_under(f)) {
        match fs::read(&file) {
            // One char per byte: the addresses are plain ASCII among binary data.
            Ok(bytes) => {
                let keys = keys_in(&bytes.iter().map(|&b| b as char).collect::<String>(), false);
                if !keys.is_empty() {
                    return Ok(keys);
                }
            }
            Err(e) => error = Some(format!("Cache du jeu illisible ({e})")),
        }
    }
    Err(error.unwrap_or(format!("Lien de l’historique introuvable. {OPEN_HISTORY}")))
}

#[cfg(windows)]
mod clipboard {
    use windows::{
        core::w,
        Win32::{
            Foundation::HGLOBAL,
            System::{
                DataExchange::{CloseClipboard, GetClipboardData, OpenClipboard, RegisterClipboardFormatW},
                Memory::{GlobalLock, GlobalSize, GlobalUnlock},
            },
        },
    };

    const CF_UNICODETEXT: u32 = 13;

    unsafe fn bytes(format: u32) -> Option<Vec<u8>> {
        let handle = HGLOBAL(GetClipboardData(format).ok()?.0);
        let data = GlobalLock(handle) as *const u8;
        if data.is_null() {
            return None;
        }
        let out = std::slice::from_raw_parts(data, GlobalSize(handle)).to_vec();
        let _ = GlobalUnlock(handle);
        Some(out)
    }

    /// The copied text, and its HTML form whose header names the page it comes from.
    pub fn read() -> String {
        unsafe {
            if OpenClipboard(None).is_err() {
                return String::new();
            }
            let html = bytes(RegisterClipboardFormatW(w!("HTML Format"))).unwrap_or_default();
            let text = bytes(CF_UNICODETEXT).unwrap_or_default();
            let _ = CloseClipboard();
            let text: Vec<u16> = text.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
            format!("{}\n{}", String::from_utf16_lossy(&text), String::from_utf8_lossy(&html))
        }
    }
}
#[cfg(not(windows))]
mod clipboard {
    pub fn read() -> String {
        std::process::Command::new("pbpaste")
            .output()
            .map(|o| String::from_utf8_lossy(&o.stdout).into_owned())
            .unwrap_or_default()
    }
}

// ---- Reading the history

#[cfg(not(test))]
fn server(host: &str) -> String {
    format!("https://{host}")
}
/// Tests may stand in for HoYoverse (see `reads_a_whole_history`).
#[cfg(test)]
fn server(host: &str) -> String {
    tests::SERVER.with(|s| s.borrow().clone()).unwrap_or(format!("https://{host}"))
}

fn page_url(key: &Key, banner: &str, page: usize, end_id: &str) -> String {
    let (host, biz) = if key.china {
        ("public-operation-hk4e.mihoyo.com", "hk4e_cn")
    } else {
        ("public-operation-hk4e-sg.hoyoverse.com", "hk4e_global")
    };
    format!(
        "{}/gacha_info/api/getGachaLog?authkey_ver=1&sign_type=2&auth_appid=webview_gacha&init_type=301\
         &game_biz={biz}&lang=en-us&gacha_type={banner}&page={page}&size={PAGE}&end_id={end_id}&authkey={}",
        server(host),
        key.authkey
    )
}

/// What a page answers: HoYoverse's `data`, or why not.
#[derive(Debug, PartialEq)]
enum Refusal {
    Expired,
    TooFast,
    Other(String),
}

fn page_data(body: &Value) -> Result<Value, Refusal> {
    match body["retcode"].as_i64() {
        Some(0) => Ok(body["data"].clone()),
        Some(-110) => Err(Refusal::TooFast),
        Some(-100 | -101) => Err(Refusal::Expired),
        code => Err(Refusal::Other(format!(
            "HoYoverse a refusé la demande ({}, code {})",
            body["message"].as_str().unwrap_or("sans message"),
            code.map_or("?".into(), |c| c.to_string())
        ))),
    }
}

async fn pause(ms: u64) {
    let _ = tauri::async_runtime::spawn_blocking(move || std::thread::sleep(Duration::from_millis(ms))).await;
}

async fn fetch_page(key: &Key, banner: &str, page: usize, end_id: &str) -> Result<Value, Refusal> {
    let url = page_url(key, banner, page, end_id);
    let mut last = Refusal::TooFast;
    for attempt in 0..5 {
        if attempt > 0 {
            pause(1500 * attempt).await;
        }
        // without_url: the address holds the key, it must not end up in a message.
        let network = |e: reqwest::Error| Refusal::Other(format!("HoYoverse injoignable ({})", e.without_url()));
        last = match client().get(&url).timeout(Duration::from_secs(20)).send().await {
            Ok(res) => match res.json::<Value>().await {
                Ok(body) => match page_data(&body) {
                    Err(Refusal::TooFast) => Refusal::TooFast,
                    answer => return answer,
                },
                Err(e) => network(e),
            },
            Err(e) => network(e),
        };
    }
    Err(last)
}

fn message(refusal: Refusal) -> String {
    match refusal {
        Refusal::Expired => format!("Ce lien a expiré (il dure environ un jour). {OPEN_HISTORY}"),
        Refusal::TooFast => "HoYoverse demande de ralentir : réessaie dans une minute.".into(),
        Refusal::Other(m) => m,
    }
}

fn wish_of(row: &Value) -> Option<Wish> {
    Some(Wish {
        id: row["id"].as_str()?.into(),
        name: row["name"].as_str()?.into(),
        rank: row["rank_type"].as_str()?.parse().ok()?,
        time: row["time"].as_str()?.into(),
        gacha: row["gacha_type"].as_str()?.into(),
    })
}

/// Adds new wishes to the kept ones, oldest first; returns how many are new.
fn merge(kept: &mut Vec<Wish>, new: Vec<Wish>) -> usize {
    let before = kept.len();
    let known: std::collections::HashSet<String> = kept.iter().map(|w| w.id.clone()).collect();
    kept.extend(new.into_iter().filter(|w| !known.contains(&w.id)));
    // Ids grow with time: numbers, compared as such.
    kept.sort_by(|a, b| (a.id.len(), &a.id).cmp(&(b.id.len(), &b.id)));
    kept.dedup_by(|a, b| a.id == b.id);
    kept.len() - before
}

/// `tell` follows the reading, a page at a time.
async fn read_history(path: &Path, keys: Vec<Key>, tell: impl Fn(Value)) -> Result<Value, String> {
    let mut accounts = read_accounts(path)?;

    // The first key still valid, tried on the first page.
    let mut first = None;
    let mut refusal = Refusal::Expired;
    for key in keys {
        match fetch_page(&key, BANNERS[0], 1, "0").await {
            Ok(data) => {
                first = Some((key, data));
                break;
            }
            Err(Refusal::Expired) => {}
            Err(e) => {
                refusal = e;
                break;
            }
        }
    }
    let Some((key, data)) = first else { return Err(message(refusal)) };
    let mut ready = Some(data);
    let mut uid = String::new();
    let mut added = 0;
    for banner in BANNERS {
        let mut new: Vec<Wish> = Vec::new();
        let mut end_id = "0".to_string();
        let mut reached_end = false;
        for page in 1.. {
            let data = match ready.take() {
                Some(d) => d,
                None => {
                    pause(400).await;
                    fetch_page(&key, banner, page, &end_id).await.map_err(message)?
                }
            };
            let rows = data["list"].as_array().cloned().unwrap_or_default();
            for row in &rows {
                let id = row["uid"].as_str().unwrap_or("");
                if uid.is_empty() {
                    uid = id.to_string();
                } else if uid != id {
                    return Err("Cet historique mélange deux comptes : redémarre le jeu, puis réessaie.".into());
                }
            }
            if let Some(region) = data["region"].as_str().filter(|r| !r.is_empty() && !uid.is_empty()) {
                accounts.entry(uid.clone()).or_default().region = region.into();
            }
            // Never saved half-read: a gap would go unnoticed next time.
            let wishes = rows.iter().map(wish_of).collect::<Option<Vec<_>>>().ok_or("Réponse de HoYoverse inattendue")?;
            let kept = accounts.get(&uid).and_then(|a| a.wishes.get(banner));
            let seen = wishes.iter().any(|w| kept.is_some_and(|k| k.iter().any(|x| x.id == w.id)));
            if let Some(last) = wishes.last() {
                end_id = last.id.clone();
            }
            new.extend(wishes);
            tell(json!({ "state": "reading", "banner": banner, "count": new.len() }));
            if seen || rows.len() < PAGE {
                reached_end = !seen;
                break;
            }
        }
        if !new.is_empty() {
            let account = accounts.entry(uid.clone()).or_default();
            if let Some(gap) = gap_between(account.wishes.get(banner), &new, reached_end, banner) {
                account.gaps.push(gap);
            }
            added += merge(account.wishes.entry(banner.into()).or_default(), new);
            account.updated_at = now_ms();
            write_json(path, &accounts)?;
        }
    }
    if uid.is_empty() {
        return Err("Ce compte n’a aucun vœu récent chez HoYoverse.".into());
    }
    accounts.entry(uid.clone()).or_default().updated_at = now_ms();
    write_json(path, &accounts)?;
    Ok(json!({ "state": "done", "uid": uid, "added": added }))
}

/// One import at a time; each step is told to every window (`wishes-import`).
async fn import(app: &AppHandle, keys: Result<Vec<Key>, String>, origin: &str) -> Result<(), String> {
    if IMPORTING.swap(true, Ordering::SeqCst) {
        return Err("Un import est déjà en cours".into());
    }
    let _ = app.emit("wishes-import", json!({ "state": "start", "origin": origin }));
    let result = match keys {
        Ok(keys) if keys.is_empty() => Err("Aucun lien d’historique là-dedans. Copie bien tout le texte.".to_string()),
        Ok(keys) => {
            let tell = |step| drop(app.emit("wishes-import", step));
            read_history(&store_path(app), keys, tell).await
        }
        Err(e) => Err(e),
    };
    IMPORTING.store(false, Ordering::SeqCst);
    let _ = app.emit("wishes-import", match &result {
        Ok(done) => done.clone(),
        Err(e) => json!({ "state": "error", "message": e }),
    });
    result.map(|_| ())
}

/// `source`: "game" (its cache), "folder" (same, where `value` says),
/// "clipboard" or "text" (a link, or any text holding it).
#[tauri::command]
pub async fn import_wishes(app: AppHandle, source: String, value: Option<String>) -> Result<(), String> {
    let value = value.unwrap_or_default();
    let keys = match source.as_str() {
        "game" => {
            let folders = game_folders();
            if folders.is_empty() {
                Err(format!("Genshin Impact introuvable sur ce PC. {OPEN_HISTORY}"))
            } else {
                keys_in_cache(&folders)
            }
        }
        "folder" => keys_in_cache(&[PathBuf::from(value.trim().trim_matches('"'))]),
        "clipboard" => Ok(keys_in(&clipboard::read(), false)),
        _ => Ok(keys_in(&value, true)),
    };
    import(&app, keys, &source).await
}

/// Whether a copied history page is in the clipboard (polled while waiting for it).
#[tauri::command]
pub async fn wish_link_copied() -> bool {
    !keys_in(&clipboard::read(), false).is_empty()
}

#[tauri::command]
pub async fn get_wishes(app: AppHandle) -> Result<Value, String> {
    Ok(json!({ "accounts": read_accounts(&store_path(&app))?, "banners": banner_history(&app).await }))
}

// ---- From a terminal (scripts/voeux.ps1)

fn script_path(app: &AppHandle) -> PathBuf {
    data_dir(app).join("voeux.ps1")
}

fn script_args(app: &AppHandle, clipboard: bool) -> Vec<String> {
    let mut args: Vec<String> = ["-NoProfile", "-ExecutionPolicy", "Bypass", "-STA", "-File"].map(String::from).into();
    args.push(script_path(app).to_string_lossy().into_owned());
    if clipboard {
        args.push("-PressePapiers".into());
    }
    args
}

/// The line to paste in a terminal; works in PowerShell and in cmd.
#[tauri::command]
pub fn wish_command(app: AppHandle, clipboard: bool) -> String {
    let args = script_args(&app, clipboard);
    let quoted: Vec<String> = args.into_iter().map(|a| if a.contains(['\\', '/', ' ']) { format!("\"{a}\"") } else { a }).collect();
    format!("powershell {}", quoted.join(" "))
}

/// Opens a terminal with it.
#[tauri::command]
pub fn run_wish_command(app: AppHandle, clipboard: bool) -> Result<(), String> {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NEW_CONSOLE: u32 = 0x10;
        let mut args = script_args(&app, clipboard);
        // Keeps the window open to read the result.
        args.insert(0, "-NoExit".into());
        std::process::Command::new("powershell")
            .args(args)
            .creation_flags(CREATE_NEW_CONSOLE)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("PowerShell ne s’ouvre pas ({e})"))
    }
    #[cfg(not(windows))]
    {
        let _ = (app, clipboard);
        Err("Le terminal PowerShell n’existe que sous Windows".into())
    }
}

/// Puts the script in place, then takes the link it drops while the app runs.
pub fn spawn(app: AppHandle) {
    let path = script_path(&app);
    if fs::read_to_string(&path).ok().as_deref() != Some(SCRIPT) {
        let _ = fs::create_dir_all(data_dir(&app)).and_then(|_| fs::write(&path, SCRIPT));
    }
    let drop = data_dir(&app).join(DROP);
    // Left from a script stopped half-way: too old to be wanted now.
    let _ = fs::remove_file(&drop);
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(1000));
        let Ok(text) = fs::read_to_string(&drop) else { continue };
        if fs::remove_file(&drop).is_err() {
            continue;
        }
        crate::panels::show_main(&app, true);
        // In file order, the latest first.
        let mut keys: Vec<Key> = Vec::new();
        for key in text.lines().flat_map(|l| keys_in(l, false)) {
            if !keys.contains(&key) {
                keys.push(key);
            }
        }
        let _ = tauri::async_runtime::block_on(import(&app, Ok(keys), "terminal"));
    });
}

// ---- Past banners

/// `banners.js` is written one field a line: no need for a JavaScript engine.
fn parse_banners(js: &str) -> Vec<Value> {
    fn text(v: &str) -> String {
        v.trim().trim_end_matches(',').trim_matches(['\'', '"']).to_string()
    }
    let mut out = Vec::new();
    let mut kind = "";
    let mut current: Option<serde_json::Map<String, Value>> = None;
    let mut list: Option<Vec<String>> = None;
    let items = |s: &str| -> Vec<String> {
        s.split(',').map(text).filter(|i| !i.is_empty()).map(|i| i.chars().filter(|c| c.is_ascii_alphanumeric()).collect()).collect()
    };
    for line in js.lines() {
        let l = line.trim();
        if let Some(open) = list.as_mut() {
            if let Some((rest, _)) = l.split_once(']') {
                open.extend(items(rest));
                if let Some(b) = current.as_mut() {
                    b.insert("featured".into(), json!(open));
                }
                list = None;
            } else {
                open.extend(items(l));
            }
            continue;
        }
        match l {
            "characters: [" => kind = "301",
            "weapons: [" => kind = "302",
            "beginners: [" | "standard: [" | "chronicled: [" => kind = "",
            "{" => current = Some(serde_json::Map::new()),
            "}," | "}" => {
                if let Some(mut b) = current.take() {
                    if !kind.is_empty() && b.contains_key("featured") && b.contains_key("start") && b.contains_key("end") {
                        b.insert("banner".into(), json!(kind));
                        out.push(Value::Object(b));
                    }
                }
            }
            _ => {
                let (Some(b), Some((k, v))) = (current.as_mut(), l.split_once(':')) else { continue };
                match k {
                    "start" | "end" => drop(b.insert(k.into(), json!(text(v)))),
                    // Same instant everywhere, written in Asia's time; else each server's own clock.
                    "timezoneDependent" => drop(b.insert("asiaStart".into(), json!(text(v) == "true"))),
                    "timezoneDependentEnd" => drop(b.insert("asiaEnd".into(), json!(text(v) == "true"))),
                    "featured" => match v.trim().trim_start_matches('[').split_once(']') {
                        Some((inner, _)) => drop(b.insert(k.into(), json!(items(inner)))),
                        None => list = Some(items(v.trim().trim_start_matches('['))),
                    },
                    _ => {}
                }
            }
        }
    }
    out
}

/// Cached half a day; without it the wishes still show, only not the 50/50.
async fn banner_history(app: &AppHandle) -> Value {
    let path = data_dir(app).join("banner-history.json");
    let cached = read_json::<Value>(&path);
    if let Some(c) = &cached {
        if now_ms().saturating_sub(c["fetchedAt"].as_u64().unwrap_or(0)) < HISTORY_TTL_MS {
            return c["banners"].clone();
        }
    }
    let text = async { client().get(HISTORY).send().await?.error_for_status()?.text().await };
    let banners = text.await.map(|t| parse_banners(&t)).unwrap_or_default();
    if banners.is_empty() {
        return cached.map_or(json!([]), |c| c["banners"].clone());
    }
    let _ = write_json(&path, &json!({ "fetchedAt": now_ms(), "banners": banners }));
    json!(banners)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        cell::RefCell,
        io::{Read, Write},
        net::TcpListener,
        sync::{Arc, Mutex},
    };

    thread_local! {
        pub static SERVER: RefCell<Option<String>> = const { RefCell::new(None) };
    }

    /// Answers like HoYoverse for one account: `ids` (latest first) on the
    /// character banner, nothing elsewhere; "OLD…" keys are refused, and the
    /// first request is told to slow down.
    fn fake_server(ids: Arc<Mutex<Vec<u64>>>, asked: Arc<Mutex<Vec<String>>>) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}", listener.local_addr().unwrap());
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut buf = [0; 4096];
                let n = stream.read(&mut buf).unwrap_or(0);
                let request = String::from_utf8_lossy(&buf[..n]).into_owned();
                let param = |k: &str| {
                    let query = request.split_whitespace().nth(1).unwrap_or("").split_once('?').map_or("", |q| q.1);
                    query.split('&').find_map(|p| p.strip_prefix(&format!("{k}=")).map(String::from)).unwrap_or_default()
                };
                let first = asked.lock().unwrap().is_empty();
                asked.lock().unwrap().push(format!("{}:{}", param("gacha_type"), param("end_id")));
                let body = if first {
                    json!({ "retcode": -110, "message": "visit too frequently" })
                } else if param("authkey").starts_with("OLD") {
                    json!({ "retcode": -101, "message": "authkey timeout" })
                } else {
                    let after: u64 = param("end_id").parse().unwrap();
                    let list: Vec<Value> = if param("gacha_type") != "301" { vec![] } else {
                        ids.lock().unwrap().iter().filter(|i| after == 0 || **i < after).take(PAGE).map(|i| json!({
                            "uid": "700000001", "gacha_type": if i % 2 == 0 { "301" } else { "400" }, "id": i.to_string(),
                            "time": "2026-12-01 10:00:00", "name": "Cool Steel", "item_type": "Weapon", "rank_type": "3", "item_id": ""
                        })).collect()
                    };
                    json!({ "retcode": 0, "message": "OK", "data": { "list": list, "region": "os_euro" } })
                }.to_string();
                let _ = write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
            }
        });
        url
    }

    #[test]
    fn reads_a_whole_history() {
        let (ids, asked) = (Arc::new(Mutex::new((1..=45u64).rev().collect::<Vec<_>>())), Arc::new(Mutex::new(Vec::new())));
        SERVER.with(|s| *s.borrow_mut() = Some(fake_server(ids.clone(), asked.clone())));
        let path = std::env::temp_dir().join(format!("astrolabe-wishes-{}.json", std::process::id()));
        let _ = fs::remove_file(&path);
        let keys = || keys_in(&format!("{URL} {}", URL.replace("AAA", "OLD")), true);
        // On this thread, for SERVER.
        let run = || futures::executor::block_on(read_history(&path, keys(), |_| {}));
        let rt = tauri::async_runtime::handle();
        let _guard = rt.inner().enter();

        assert_eq!(run().unwrap(), json!({ "state": "done", "uid": "700000001", "added": 45 }));
        let saved = read_accounts(&path).unwrap();
        let kept = &saved["700000001"].wishes["301"];
        assert_eq!((kept.len(), kept[0].id.as_str(), kept[44].id.as_str()), (45, "1", "45"));
        assert_eq!(saved["700000001"].region, "os_euro");

        // Later: 3 new ones, and the oldest gone from the server but kept here.
        *ids.lock().unwrap() = (30..=48u64).rev().collect();
        asked.lock().unwrap().truncate(1);
        assert_eq!(run().unwrap()["added"], 3);
        assert_eq!(read_accounts(&path).unwrap()["700000001"].wishes["301"].len(), 48);
        // One page was enough.
        assert_eq!(asked.lock().unwrap().iter().filter(|a| a.starts_with("301")).count(), 3);

        // A damaged file is never replaced.
        fs::write(&path, "{oops").unwrap();
        assert!(run().is_err());
        assert_eq!(fs::read_to_string(&path).unwrap(), "{oops");
        fs::remove_file(&path).unwrap();
    }

    const URL: &str = "https://gs.hoyoverse.com/genshin/event/e20190909gacha-v3/index.html?authkey_ver=1&sign_type=2&auth_appid=webview_gacha&authkey=AAA%2bb%2f%3d&game_biz=hk4e_global";

    #[test]
    fn finds_the_latest_key_in_a_cache() {
        let cache = format!("\u{0}\u{fe}1/0/{}\u{0}\u{1}junk 1/0/https://x.com/a?authkey=NO&b=1\u{0}1/0/{URL}#/log\u{0}", URL.replace("AAA", "OLD"));
        let keys = keys_in(&cache, false);
        assert_eq!(keys.iter().map(|k| k.authkey.as_str()).collect::<Vec<_>>(), ["AAA%2bb%2f%3d", "OLD%2bb%2f%3d"]);
        assert!(!keys[0].china);
    }

    #[test]
    fn finds_the_key_in_pasted_text() {
        let html = format!("Version:0.9\r\nSourceURL:{}#/log\r\n<html>", URL.replace('&', "&amp;"));
        assert_eq!(keys_in(&html, false).len(), 1);
        let android = format!("Page Web non disponible\nLa page à l’adresse {URL} n’a pas pu être chargée");
        assert_eq!(keys_in(&android, true)[0].authkey, "AAA%2bb%2f%3d");
        assert_eq!(keys_in("https://a.b/?authkey=a+b/=&x=1", true)[0].authkey, "a%2Bb%2F%3D");
        assert!(keys_in("rien ici https://genshin.hoyoverse.com/", true).is_empty());
        assert!(page_url(&keys_in(&android.replace("gs.hoyoverse.com", "evil.com"), true)[0], "301", 1, "0").starts_with("https://public-operation-hk4e-sg.hoyoverse.com/"));
    }

    #[test]
    fn finds_the_game_folder() {
        let log = "[x] https://a.com/GenshinImpact\nWarmup file D:/Jeux vidéo/Genshin Impact game/GenshinImpact_Data/StreamingAssets/x\n";
        assert_eq!(data_folder_in(log).unwrap(), PathBuf::from("D:/Jeux vidéo/Genshin Impact game/GenshinImpact_Data"));
        assert!(data_folder_in("rien").is_none());
    }

    #[test]
    fn finds_caches_from_any_level() {
        let root = std::env::temp_dir().join(format!("astrolabe-wish-{}", std::process::id()));
        let data = root.join("Genshin Impact game").join("GenshinImpact_Data");
        for v in ["2.9.0.0", "2.40.0.0"] {
            let d = data.join("webCaches").join(v).join("Cache").join("Cache_Data");
            fs::create_dir_all(&d).unwrap();
            fs::write(d.join("data_2"), URL.replace("AAA", &v.replace('.', ""))).unwrap();
            std::thread::sleep(Duration::from_millis(20));
        }
        for level in [root.clone(), data.clone(), data.join("webCaches")] {
            let found = caches_under(&level);
            assert_eq!(found.len(), 2, "{level:?}");
            assert!(found[0].to_string_lossy().contains("2.40.0.0"));
        }
        assert!(keys_in_cache(&[root.clone()]).unwrap()[0].authkey.starts_with("24000"));
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn merges_without_losing_or_doubling() {
        let w = |id: &str| Wish { id: id.into(), name: "x".into(), rank: 3, time: "t".into(), gacha: "301".into() };
        let mut kept = vec![w("8"), w("9")];
        assert_eq!(merge(&mut kept, vec![w("11"), w("10"), w("9")]), 2);
        assert_eq!(kept.iter().map(|w| w.id.as_str()).collect::<Vec<_>>(), ["8", "9", "10", "11"]);
    }

    #[test]
    fn explains_refusals() {
        assert_eq!(page_data(&json!({ "retcode": -101, "message": "authkey timeout" })), Err(Refusal::Expired));
        assert_eq!(page_data(&json!({ "retcode": 0, "data": { "list": [] } })), Ok(json!({ "list": [] })));
    }

    #[test]
    fn parses_banners() {
        let js = "export const banners = {\n  standard: [\n    {\n      start: '2000',\n      end: '2200',\n      featured: ['no'],\n    },\n  ],\n  characters: [\n    {\n      name: 'X',\n      start: '2020-09-28 00:00:00',\n      end: '2020-10-18 18:00:00',\n      timezoneDependent: true,\n      featured: ['hu_tao', 'venti'],\n      featuredRare: [\n        'barbara',\n      ],\n    },\n  ],\n  weapons: [\n    {\n      start: 'a',\n      end: 'b',\n      featured: [\n        'flower-wreathed_feathers',\n        'b_c',\n      ],\n    },\n  ],\n};";
        let b = parse_banners(js);
        assert_eq!(b.len(), 2);
        assert_eq!(b[0], json!({ "banner": "301", "start": "2020-09-28 00:00:00", "end": "2020-10-18 18:00:00", "asiaStart": true, "featured": ["hutao", "venti"] }));
        assert_eq!(b[1]["featured"], json!(["flowerwreathedfeathers", "bc"]));
    }

    /// `cargo test -- --ignored real_banners --nocapture`
    #[test]
    #[ignore]
    fn real_banners() {
        let text = tauri::async_runtime::block_on(async { client().get(HISTORY).send().await.unwrap().text().await.unwrap() });
        println!("{}", serde_json::to_string(&parse_banners(&text)).unwrap());
    }

    /// HoYoverse's real answer to a made-up key.
    #[test]
    #[ignore]
    fn real_refusal() {
        let key = keys_in(URL, true).remove(0);
        assert_eq!(tauri::async_runtime::block_on(fetch_page(&key, "301", 1, "0")), Err(Refusal::Expired));
    }
}

#[cfg(test)]
mod gap_tests {
    use super::*;

    fn w(id: &str, time: &str) -> Wish {
        Wish { id: id.into(), name: "x".into(), rank: 3, time: time.into(), gacha: "301".into() }
    }

    #[test]
    fn gap_only_when_history_ran_out_before_the_kept_wishes() {
        let kept = vec![w("100", "2026-01-01 00:00:00"), w("200", "2026-02-01 00:00:00")];
        let new = vec![w("900", "2026-12-01 00:00:00"), w("800", "2026-09-01 00:00:00")];
        let gap = gap_between(Some(&kept), &new, true, "301").unwrap();
        assert_eq!((gap.after.as_str(), gap.before.as_str()), ("2026-02-01 00:00:00", "2026-09-01 00:00:00"));
        // Reached a kept wish: continuous.
        assert!(gap_between(Some(&kept), &new, false, "301").is_none());
        // First import: nothing kept, no gap.
        assert!(gap_between(None, &new, true, "301").is_none());
        assert!(gap_between(Some(&vec![]), &new, true, "301").is_none());
    }

    #[test]
    fn imports_keep_old_wishes_forever_and_never_twice() {
        // First import: months 1 to 6.
        let mut kept = Vec::new();
        let first: Vec<Wish> = (1..=6).map(|m| w(&format!("{m}00"), &format!("2026-{m:02}-01 00:00:00"))).collect();
        assert_eq!(merge(&mut kept, first), 6);
        // Three months later the server only shows months 4 to 9.
        let later: Vec<Wish> = (4..=9).rev().map(|m| w(&format!("{m}00"), &format!("2026-{m:02}-01 00:00:00"))).collect();
        assert_eq!(merge(&mut kept, later.clone()), 3);
        assert_eq!(kept.iter().map(|x| x.id.as_str()).collect::<Vec<_>>(), ["100", "200", "300", "400", "500", "600", "700", "800", "900"]);
        // Scanning again adds nothing.
        assert_eq!(merge(&mut kept, later), 0);
        assert_eq!(kept.len(), 9);
    }
}
