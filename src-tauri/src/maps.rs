//! Mapas: um PMTiles por mapa em ~/.local/share/com.atx.estoa/maps/<id>.pmtiles
//! (mundo leve, Brasil, estados, países), igual ao Android (MapsPlugin.java).
//! Mesma interface do plugin Android (src/modules/maps/native.ts).

use base64::Engine as _;
use serde::Serialize;
use std::{
    fs,
    io::{Read, Seek, SeekFrom, Write},
    path::PathBuf,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[derive(Clone, Serialize, Default)]
pub struct DownloadState {
    status: String, // baixando | ok | erro
    done: u64,
    total: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    id: Option<String>,
}

#[derive(Default)]
pub struct MapsState {
    download: Mutex<Option<DownloadState>>,
    cancel: AtomicBool,
}

fn dir(app: &AppHandle) -> PathBuf {
    let d = app.path().app_data_dir().expect("pasta de dados").join("maps");
    let _ = fs::create_dir_all(&d);
    d
}
/// Igual ao cleanId do Android: minúsculas, letras, números, _ e -.
fn clean_id(id: Option<&str>) -> String {
    let Some(id) = id else { return "goias".into() };
    let mut c: String = id.to_lowercase().chars().map(|ch| if ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '_' || ch == '-' { ch } else { '-' }).collect();
    while c.contains("--") {
        c = c.replace("--", "-");
    }
    let c = c.trim_matches('-').to_string();
    if c.is_empty() { "mapa".into() } else { c }
}
fn file(app: &AppHandle, id: &str) -> PathBuf {
    dir(app).join(format!("{id}.pmtiles"))
}
/// A versão anterior guardava um só, mapa.pmtiles: vira o de Goiás.
fn migrate(app: &AppHandle) {
    let old = dir(app).join("mapa.pmtiles");
    if old.is_file() && !file(app, "goias").exists() {
        let _ = fs::rename(&old, file(app, "goias"));
    }
    let _ = fs::remove_file(dir(app).join("mapa.json"));
}
fn mtime_ms(m: &fs::Metadata) -> u64 {
    m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}
#[allow(dead_code)]
fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[derive(Serialize)]
pub struct MapFile {
    id: String,
    size: u64,
    updated: u64,
}

#[derive(Serialize)]
pub struct MapInfo {
    exists: bool,
    size: u64,
    path: String,
    updated: u64,
    maps: Vec<MapFile>,
    #[serde(skip_serializing_if = "Option::is_none")]
    download: Option<DownloadState>,
}

fn list_maps(app: &AppHandle) -> Vec<MapFile> {
    let mut v: Vec<MapFile> = fs::read_dir(dir(app))
        .map(|rd| {
            rd.flatten()
                .filter_map(|e| {
                    let n = e.file_name().to_string_lossy().to_string();
                    let id = n.strip_suffix(".pmtiles")?.to_string();
                    let m = e.metadata().ok()?;
                    (m.is_file() && m.len() > 0).then(|| MapFile { id, size: m.len(), updated: mtime_ms(&m) })
                })
                .collect()
        })
        .unwrap_or_default();
    v.sort_by(|a, b| a.id.cmp(&b.id));
    v
}

#[tauri::command]
pub fn maps_info(app: AppHandle, st: State<MapsState>) -> MapInfo {
    migrate(&app);
    let maps = list_maps(&app);
    MapInfo {
        exists: !maps.is_empty(),
        size: maps.iter().map(|m| m.size).sum(),
        path: dir(&app).display().to_string(),
        updated: maps.iter().map(|m| m.updated).max().unwrap_or(0),
        maps,
        download: st.download.lock().unwrap().clone(),
    }
}

/// Apaga um mapa (id) ou, sem id, todos.
#[tauri::command]
pub fn maps_remove(app: AppHandle, id: Option<String>) -> bool {
    match id {
        Some(id) => fs::remove_file(file(&app, &clean_id(Some(&id)))).is_ok(),
        None => {
            let mut ok = true;
            for m in list_maps(&app) {
                ok &= fs::remove_file(file(&app, &m.id)).is_ok();
            }
            ok
        }
    }
}

#[tauri::command]
pub fn maps_download(app: AppHandle, st: State<MapsState>, url: String, id: Option<String>) -> Result<u32, String> {
    let mid = clean_id(id.as_deref());
    if !url.starts_with("https://") {
        return Err("endereço inválido".into());
    }
    {
        let mut d = st.download.lock().unwrap();
        if d.as_ref().map(|x| x.status == "baixando").unwrap_or(false) {
            return Ok(1);
        }
        *d = Some(DownloadState { status: "baixando".into(), id: Some(mid.clone()), ..Default::default() });
    }
    st.cancel.store(false, Ordering::SeqCst);
    let app2 = app.clone();
    thread::spawn(move || {
        let st = app2.state::<MapsState>();
        let set = |s: DownloadState| *st.download.lock().unwrap() = Some(s);
        let part = dir(&app2).join(format!("{mid}.pmtiles.part"));
        let res = (|| -> Result<(), String> {
            let r = ureq::AgentBuilder::new()
                .timeout_connect(Duration::from_secs(20))
                .try_proxy_from_env(true)
                .build()
                .get(&url)
                .call()
                .map_err(|e| e.to_string())?;
            let total: u64 = r.header("Content-Length").and_then(|v| v.parse().ok()).unwrap_or(0);
            let mut rd = r.into_reader();
            let mut out = fs::File::create(&part).map_err(|e| e.to_string())?;
            let mut buf = vec![0u8; 256 * 1024];
            let mut done = 0u64;
            let mut last = 0u64;
            loop {
                if st.cancel.load(Ordering::SeqCst) {
                    return Err("cancelado".into());
                }
                let n = rd.read(&mut buf).map_err(|e| e.to_string())?;
                if n == 0 {
                    break;
                }
                out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
                done += n as u64;
                if done - last > 1_000_000 {
                    last = done;
                    set(DownloadState { status: "baixando".into(), done, total, error: None, id: Some(mid.clone()) });
                }
            }
            out.sync_all().map_err(|e| e.to_string())?;
            if total > 0 && done != total {
                return Err("download incompleto".into());
            }
            fs::rename(&part, file(&app2, &mid)).map_err(|e| e.to_string())?;
            set(DownloadState { status: "ok".into(), done, total: done, error: None, id: Some(mid.clone()) });
            Ok(())
        })();
        if let Err(e) = res {
            let _ = fs::remove_file(&part);
            if e == "cancelado" {
                *st.download.lock().unwrap() = None;
            } else {
                set(DownloadState { status: "erro".into(), error: Some(e), id: Some(mid.clone()), ..Default::default() });
            }
        }
    });
    Ok(1)
}

#[tauri::command]
pub fn maps_cancel(st: State<MapsState>) {
    st.cancel.store(true, Ordering::SeqCst);
}

/// Escolhe um .pmtiles no PC e copia para a pasta do Estoa.
#[tauri::command]
pub async fn maps_pick_file(app: AppHandle) -> Result<serde_json::Value, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Escolher mapa (.pmtiles)")
        .add_filter("Mapa PMTiles", &["pmtiles"])
        .blocking_pick_file();
    let Some(fp) = picked else { return Err("CANCELED".into()) };
    let src = fp.into_path().map_err(|e| e.to_string())?;
    let name = src.file_stem().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| "mapa".into());
    let id = clean_id(Some(&name));
    let app2 = app.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<serde_json::Value, String> {
        let part = dir(&app2).join(format!("{id}.pmtiles.part"));
        let mut rd = fs::File::open(&src).map_err(|e| e.to_string())?;
        let mut out = fs::File::create(&part).map_err(|e| e.to_string())?;
        let mut buf = vec![0u8; 1024 * 1024];
        let mut done = 0u64;
        loop {
            let n = rd.read(&mut buf).map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            done += n as u64;
            if done % (16 * 1024 * 1024) < buf.len() as u64 {
                let _ = app2.emit("maps:copyProgress", serde_json::json!({ "done": done }));
            }
        }
        out.sync_all().map_err(|e| e.to_string())?;
        fs::rename(&part, file(&app2, &id)).map_err(|e| e.to_string())?;
        Ok(serde_json::json!({ "size": done, "id": id }))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Pedaço do mapa em base64 (o MapLibre lê por faixas).
#[tauri::command]
pub async fn maps_read(app: AppHandle, offset: u64, length: u64, id: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut f = fs::File::open(file(&app, &clean_id(id.as_deref()))).map_err(|e| e.to_string())?;
        f.seek(SeekFrom::Start(offset)).map_err(|e| e.to_string())?;
        let mut buf = Vec::with_capacity(length.min(64 * 1024 * 1024) as usize);
        f.take(length).read_to_end(&mut buf).map_err(|e| e.to_string())?;
        Ok(base64::engine::general_purpose::STANDARD.encode(buf))
    })
    .await
    .map_err(|e| e.to_string())?
}
