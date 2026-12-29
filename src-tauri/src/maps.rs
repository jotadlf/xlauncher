//! Mapas: o PMTiles fica em ~/.local/share/com.atx.estoa/maps/mapa.pmtiles.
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
fn file(app: &AppHandle) -> PathBuf {
    dir(app).join("mapa.pmtiles")
}
fn meta(app: &AppHandle) -> PathBuf {
    dir(app).join("mapa.json")
}
fn now_ms() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}
fn set_meta(app: &AppHandle, source: &str) {
    let _ = fs::write(meta(app), serde_json::json!({ "source": source, "updated": now_ms() }).to_string());
}

#[derive(Serialize)]
pub struct MapInfo {
    exists: bool,
    size: u64,
    path: String,
    source: Option<String>,
    updated: u64,
    #[serde(skip_serializing_if = "Option::is_none")]
    download: Option<DownloadState>,
}

#[tauri::command]
pub fn maps_info(app: AppHandle, st: State<MapsState>) -> MapInfo {
    let f = file(&app);
    let size = fs::metadata(&f).map(|m| m.len()).unwrap_or(0);
    let m: serde_json::Value = fs::read_to_string(meta(&app)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    MapInfo {
        exists: size > 0,
        size,
        path: f.display().to_string(),
        source: m["source"].as_str().map(String::from),
        updated: m["updated"].as_u64().unwrap_or(0),
        download: st.download.lock().unwrap().clone(),
    }
}

#[tauri::command]
pub fn maps_remove(app: AppHandle) -> bool {
    let ok = fs::remove_file(file(&app)).is_ok();
    let _ = fs::remove_file(meta(&app));
    ok
}

#[tauri::command]
pub fn maps_download(app: AppHandle, st: State<MapsState>, url: String) -> Result<u32, String> {
    if !url.starts_with("https://") {
        return Err("endereço inválido".into());
    }
    {
        let mut d = st.download.lock().unwrap();
        if d.as_ref().map(|x| x.status == "baixando").unwrap_or(false) {
            return Ok(1);
        }
        *d = Some(DownloadState { status: "baixando".into(), ..Default::default() });
    }
    st.cancel.store(false, Ordering::SeqCst);
    let app2 = app.clone();
    thread::spawn(move || {
        let st = app2.state::<MapsState>();
        let set = |s: DownloadState| *st.download.lock().unwrap() = Some(s);
        let part = dir(&app2).join("mapa.pmtiles.part");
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
                    set(DownloadState { status: "baixando".into(), done, total, error: None });
                }
            }
            out.sync_all().map_err(|e| e.to_string())?;
            if total > 0 && done != total {
                return Err("download incompleto".into());
            }
            fs::rename(&part, file(&app2)).map_err(|e| e.to_string())?;
            set_meta(&app2, "download");
            set(DownloadState { status: "ok".into(), done, total: done, error: None });
            Ok(())
        })();
        if let Err(e) = res {
            let _ = fs::remove_file(&part);
            if e == "cancelado" {
                *st.download.lock().unwrap() = None;
            } else {
                set(DownloadState { status: "erro".into(), error: Some(e), ..Default::default() });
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
pub async fn maps_pick_file(app: AppHandle) -> Result<u64, String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Escolher mapa (.pmtiles)")
        .add_filter("Mapa PMTiles", &["pmtiles"])
        .blocking_pick_file();
    let Some(fp) = picked else { return Err("CANCELED".into()) };
    let src = fp.into_path().map_err(|e| e.to_string())?;
    let app2 = app.clone();
    tauri::async_runtime::spawn_blocking(move || -> Result<u64, String> {
        let part = dir(&app2).join("mapa.pmtiles.part");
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
        fs::rename(&part, file(&app2)).map_err(|e| e.to_string())?;
        set_meta(&app2, "arquivo");
        Ok(done)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Pedaço do mapa em base64 (o MapLibre lê por faixas).
#[tauri::command]
pub async fn maps_read(app: AppHandle, offset: u64, length: u64) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut f = fs::File::open(file(&app)).map_err(|e| e.to_string())?;
        f.seek(SeekFrom::Start(offset)).map_err(|e| e.to_string())?;
        let mut buf = Vec::with_capacity(length.min(64 * 1024 * 1024) as usize);
        f.take(length).read_to_end(&mut buf).map_err(|e| e.to_string())?;
        Ok(base64::engine::general_purpose::STANDARD.encode(buf))
    })
    .await
    .map_err(|e| e.to_string())?
}
