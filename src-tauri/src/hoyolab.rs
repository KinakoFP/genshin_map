//! HoYoLAB map API client + 6h on-disk cache (port of main/hoyolabApi.ts and
//! loadMapData in main/ipc.ts). Payloads stay `serde_json::Value`: the shape is
//! defined by shared/mapTypes.ts on the TS side, Rust only passes it through.
use crate::store::{data_dir, now_ms, read_json, write_json};
use serde_json::{json, Value};
use std::sync::OnceLock;
use tauri::AppHandle;

pub const TEYVAT_MAP_ID: i64 = 2;
const BASE_URL: &str = "https://sg-public-api.hoyolab.com/common/map_user/ys_obc";
const CACHE_TTL_MS: u64 = 6 * 60 * 60 * 1000;

pub fn client() -> &'static reqwest::Client {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        reqwest::Client::builder().user_agent("Mozilla/5.0").build().expect("http client")
    })
}

async fn get(path: &str, params: Vec<(&'static str, String)>) -> Result<Value, String> {
    let url = format!("{BASE_URL}{path}");
    let res = client()
        .get(&url)
        .query(&[("app_sn", "ys_obc")])
        .query(&params)
        .send()
        .await
        .map_err(|e| format!("HoYoLAB API request failed: {e}"))?;
    if !res.status().is_success() {
        return Err(format!("HoYoLAB API request failed: {} {url}", res.status()));
    }
    let mut body: Value = res.json().await.map_err(|e| e.to_string())?;
    if body["retcode"].as_i64() != Some(0) {
        return Err(format!("HoYoLAB API error: {} {}", body["retcode"], body["message"]));
    }
    Ok(body["data"].take())
}

fn params(map_id: i64, lang: &str) -> Vec<(&'static str, String)> {
    vec![("map_id", map_id.to_string()), ("lang", lang.to_string())]
}

async fn fetch_map_info(map_id: i64, lang: &str) -> Result<Value, String> {
    let mut data = get("/v3/map/info", params(map_id, lang)).await?;
    let mut info = data["info"].take();
    let has_pyramid = info["detail_v2"]["map_version"].as_str().is_some_and(|s| !s.is_empty());
    let detail = info["detail"].as_str().unwrap_or("").to_string();
    if detail.is_empty() && !has_pyramid {
        return Err(format!(
            "\"{}\" n'a pas de tuiles disponibles sur cette carte (map_id={map_id}).",
            info["name"].as_str().unwrap_or("?")
        ));
    }
    let obj = info.as_object_mut().ok_or("unexpected map info shape")?;
    if detail.is_empty() {
        obj.remove("detail");
    } else {
        obj.insert("detail".into(), serde_json::from_str(&detail).map_err(|e| e.to_string())?);
    }
    Ok(info)
}

async fn fetch_label_tree(map_id: i64, lang: &str) -> Result<Value, String> {
    Ok(get("/v2/map/label/tree", params(map_id, lang)).await?["tree"].take())
}

async fn fetch_point_list(map_id: i64, lang: &str) -> Result<Value, String> {
    Ok(get("/v3/map/point/list", params(map_id, lang)).await?["point_list"].take())
}

/// Nation/area boxes + sub-map jump points, highest `sort` first.
async fn fetch_area_labels(map_id: i64, lang: &str) -> Result<Value, String> {
    let mut list = get("/v1/map/get_area_pageLabel", params(map_id, lang)).await?["list"].take();
    if let Some(arr) = list.as_array_mut() {
        arr.sort_by_key(|a| std::cmp::Reverse(a["sort"].as_i64().unwrap_or(0)));
    }
    Ok(list)
}

/// Named zones inside each nation ("Vallée Tombétoile", "Île de Watatsumi"),
/// with their sub-zones: the place-name anchors HoYoLAB draws on its own map.
/// Each carries a bounding box in map coordinates and, at the top level, the
/// `area_id` of its nation (the same id points carry). HoYoLAB sends ids and
/// coordinates as strings: they're normalised to numbers here.
async fn fetch_zones(map_id: i64, lang: &str) -> Result<Value, String> {
    let list = get("/v1/map/map_anchor/list", params(map_id, lang)).await?["list"].take();
    fn num(v: &Value) -> f64 {
        v.as_f64().or_else(|| v.as_str().and_then(|s| s.parse().ok())).unwrap_or(0.0)
    }
    fn zone(z: &Value, area_id: f64) -> Value {
        let own_area = num(&z["area_id"]);
        let area = if own_area > 0.0 { own_area } else { area_id };
        json!({
            "id": num(&z["id"]) as i64,
            "name": z["name"].as_str().unwrap_or(""),
            "area_id": area as i64,
            "map_id": num(&z["map_id"]) as i64,
            "l_x": num(&z["l_x"]), "l_y": num(&z["l_y"]),
            "r_x": num(&z["r_x"]), "r_y": num(&z["r_y"]),
            "children": z["children"].as_array().map(|c| c.iter().map(|c| zone(c, area)).collect::<Vec<_>>()).unwrap_or_default(),
        })
    }
    Ok(Value::Array(list.as_array().map(|l| l.iter().map(|z| zone(z, 0.0)).collect()).unwrap_or_default()))
}

/// Ids of every tiled map in HoYoLAB's catalogue (`node_type` 2 = a map, 1 =
/// a folder): Teyvat plus sub-maps like Enkanomiya or the Frostmoon, so new
/// ones show up without a code change.
async fn fetch_map_ids(lang: &str) -> Result<Value, String> {
    let data = get("/v1/map/list", params(TEYVAT_MAP_ID, lang)).await?;
    fn visit(nodes: &Value, out: &mut Vec<i64>) {
        for n in nodes.as_array().into_iter().flatten() {
            let tiled = n["detail_v2"]["map_version"].as_str().is_some_and(|s| !s.is_empty());
            if n["node_type"].as_i64() == Some(2) && tiled {
                if let Some(id) = n["id"].as_i64() {
                    out.push(id);
                }
            }
            visit(&n["children"], out);
        }
    }
    let mut ids = Vec::new();
    visit(&data["all_map_list"], &mut ids);
    Ok(json!(ids))
}

/// What the app uses of a point, as one row `[id, label_id, x, y, area_id,
/// z_level, group_id, floor_id]`: HoYoLAB sends 14 named fields (author,
/// dates…) for each of Teyvat's 90 000 points, five times the size.
fn point_row(p: &Value) -> Value {
    // A hundredth of a game unit is far below a pixel.
    let round = |v: &Value| (v.as_f64().unwrap_or(0.0) * 100.0).round() / 100.0;
    let group = &p["point_group"];
    let mut row = vec![
        p["id"].clone(),
        p["label_id"].clone(),
        json!(round(&p["x_pos"])),
        json!(round(&p["y_pos"])),
        p["area_id"].clone(),
        p["z_level"].clone(),
    ];
    if group.is_object() {
        row.extend([group["group_id"].clone(), group["floor_id"].clone()]);
    }
    Value::Array(row)
}

fn slim_points(entry: &mut Value) {
    if let Some(points) = entry["points"].as_array() {
        if points.first().is_some_and(Value::is_object) {
            entry["points"] = Value::Array(points.iter().map(point_row).collect());
        }
    }
    entry["slim"] = json!(true);
}

/// Just enough of a cache file to know whether it can be sent as it is.
#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct CacheHead {
    #[serde(default)]
    fetched_at: u64,
    #[serde(default)]
    slim: bool,
}

/// The map's data as JSON text for the renderer. A recent cache file goes
/// through untouched: building a tree of it first took over 100 MB.
pub async fn load_map_json(app: &AppHandle, map_id: i64, lang: &str, force: bool) -> Result<tauri::ipc::Response, String> {
    if !force {
        if let Ok(text) = std::fs::read_to_string(map_path(app, map_id, lang)) {
            let head: Option<CacheHead> = serde_json::from_str(&text).ok();
            if head.is_some_and(|h| h.slim && now_ms().saturating_sub(h.fetched_at) < CACHE_TTL_MS) {
                return Ok(tauri::ipc::Response::new(text));
            }
        }
    }
    let data = load_map_data(app, map_id, lang, force).await?;
    Ok(tauri::ipc::Response::new(serde_json::to_string(&data).map_err(|e| e.to_string())?))
}

fn map_path(app: &AppHandle, map_id: i64, lang: &str) -> std::path::PathBuf {
    data_dir(app).join("map-cache").join(format!("{map_id}_{lang}.json"))
}

pub async fn load_map_data(app: &AppHandle, map_id: i64, lang: &str, force: bool) -> Result<Value, String> {
    let path = map_path(app, map_id, lang);
    if !force {
        if let Some(mut cached) = read_json::<Value>(&path) {
            let fetched = cached["fetchedAt"].as_u64().unwrap_or(0);
            // Caches written before zones existed are refetched once.
            if now_ms().saturating_sub(fetched) < CACHE_TTL_MS && cached.get("zones").is_some() {
                if cached["slim"] != json!(true) {
                    slim_points(&mut cached);
                    let _ = write_json(&path, &cached);
                }
                return Ok(cached);
            }
        }
    }
    let (info, mut tree, points, areas, map_ids, zones) = futures::try_join!(
        fetch_map_info(map_id, lang),
        fetch_label_tree(map_id, lang),
        fetch_point_list(map_id, lang),
        // Global list (same for every map_id); a failure here shouldn't sink the map.
        async { Ok(fetch_area_labels(map_id, lang).await.unwrap_or_else(|_| json!([]))) },
        // Map catalogue; optional (the renderer falls back to the area list).
        async { Ok::<_, String>(fetch_map_ids(lang).await.unwrap_or(Value::Null)) },
        // Zones for the region farm; optional too.
        async { Ok::<_, String>(fetch_zones(map_id, lang).await.unwrap_or_else(|_| json!([]))) }
    )?;
    // Label ids are shared across languages: tag each node with its English
    // name, used to match items whose French name differs from genshin-db's.
    if lang != "en-us" {
        if let Ok(english) = fetch_label_tree(map_id, "en-us").await {
            let mut en_by_id = std::collections::HashMap::new();
            collect_names(&english, &mut en_by_id);
            tag_english(&mut tree, &en_by_id);
        }
    }
    let mut entry = json!({
        "fetchedAt": now_ms(),
        "mapInfo": info,
        "labelTree": tree,
        "points": points,
        "areas": areas,
        "mapIds": map_ids,
        "zones": zones,
    });
    slim_points(&mut entry);
    let _ = write_json(&path, &entry);
    Ok(entry)
}

fn collect_names(nodes: &Value, out: &mut std::collections::HashMap<i64, String>) {
    for n in nodes.as_array().into_iter().flatten() {
        if let (Some(id), Some(name)) = (n["id"].as_i64(), n["name"].as_str()) {
            out.insert(id, name.to_string());
        }
        collect_names(&n["children"], out);
    }
}

fn tag_english(nodes: &mut Value, en_by_id: &std::collections::HashMap<i64, String>) {
    for n in nodes.as_array_mut().into_iter().flatten() {
        if let Some(name) = n["id"].as_i64().and_then(|id| en_by_id.get(&id)) {
            n["name_en"] = Value::String(name.clone());
        }
        tag_english(&mut n["children"], en_by_id);
    }
}

// ---- per-point details (photo + description), fetched lazily on click ----

const POINT_INFO_TTL_MS: u64 = 7 * 24 * 60 * 60 * 1000;

/// Point id -> trimmed `/v1/map/point/info` payload, mirrored to `point-info.json`.
pub struct PointInfoCache {
    path: std::path::PathBuf,
    entries: std::sync::Mutex<std::collections::HashMap<String, Value>>,
}

impl PointInfoCache {
    pub fn load(app: &AppHandle) -> Self {
        let path = data_dir(app).join("map-cache").join("point-info.json");
        let entries = read_json(&path).unwrap_or_default();
        Self { path, entries: std::sync::Mutex::new(entries) }
    }
}

/// Community photo + note for one point. The list endpoint doesn't carry
/// them, so they're fetched one by one when a marker is opened.
pub async fn load_point_info(cache: &PointInfoCache, map_id: i64, point_id: i64, lang: &str) -> Result<Value, String> {
    let key = format!("{map_id}_{lang}_{point_id}");
    if let Some(hit) = cache.entries.lock().unwrap().get(&key) {
        if now_ms().saturating_sub(hit["fetchedAt"].as_u64().unwrap_or(0)) < POINT_INFO_TTL_MS {
            return Ok(hit.clone());
        }
    }
    let mut p = params(map_id, lang);
    p.push(("point_id", point_id.to_string()));
    let data = get("/v1/map/point/info", p).await?;
    let info = &data["info"];
    let mut images: Vec<Value> = Vec::new();
    if let Some(img) = info["img"].as_str().filter(|s| !s.is_empty()) {
        images.push(Value::String(img.to_string()));
    }
    for u in info["url_list"].as_array().into_iter().flatten() {
        if let Some(s) = u.as_str().or_else(|| u["url"].as_str()).filter(|s| !s.is_empty()) {
            if !images.iter().any(|i| i == s) {
                images.push(Value::String(s.to_string()));
            }
        }
    }
    let entry = json!({
        "fetchedAt": now_ms(),
        "id": point_id,
        "content": info["content"].as_str().unwrap_or(""),
        "images": images,
        "video": info["video"],
        "author": info["author_name"].as_str().unwrap_or(""),
        "contributors": data["correct_user_list"].as_array().map(|l| l.iter().filter_map(|u| u["name"].as_str()).map(|s| Value::String(s.into())).collect::<Vec<_>>()).unwrap_or_default(),
    });
    let snapshot = {
        let mut entries = cache.entries.lock().unwrap();
        entries.insert(key, entry.clone());
        entries.clone()
    };
    let _ = write_json(&cache.path, &snapshot);
    Ok(entry)
}

/// The map's public announcements ("Mise à jour du 13 mars : …"), newest
/// first: `[{ id, content (HTML), updateTime (seconds) }]`. Not cached: one
/// small request per launch.
pub async fn load_map_notices(lang: &str) -> Result<Value, String> {
    let list = get("/v1/map/get_public_notice", params(TEYVAT_MAP_ID, lang)).await?["list"].take();
    let mut notices: Vec<Value> = list
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|n| {
            let content = n["content"].as_str().filter(|c| !c.trim().is_empty())?;
            Some(json!({
                "id": n["id"].as_i64().unwrap_or(0),
                "content": content,
                "updateTime": n["update_time"].as_i64().unwrap_or(0),
            }))
        })
        .collect();
    notices.sort_by_key(|n| std::cmp::Reverse(n["updateTime"].as_i64().unwrap_or(0)));
    Ok(Value::Array(notices))
}
