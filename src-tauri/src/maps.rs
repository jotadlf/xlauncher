//! Mapas: um PMTiles por mapa (<id>.pmtiles), igual ao Android (MapsPlugin.java).
//! Ficam em ~/.local/share/com.atx.estoa/maps ou numa pasta escolhida (no PC, a
//! pasta escolhida faz o papel do cartão microSD do celular). O que já foi
//! baixado continua onde está: a lista junta as duas pastas.
//! Mesma interface do plugin Android (src/modules/maps/native.ts).

use crate::settings::Settings;
use base64::Engine as _;
use serde::Serialize;
use std::{
    fs,
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    thread,
    time::{Duration, UNIX_EPOCH},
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

/// Vários mapas baixando em sequência (ex.: Brasil completo).
#[derive(Clone, Serialize, Default)]
pub struct BulkState {
    id: String,
    status: String,
    done: u64,
    total: u64,
    count: usize,
    finished: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    failed: Option<usize>,
}

#[derive(Default)]
pub struct MapsState {
    download: Mutex<Option<DownloadState>>,
    cancel: AtomicBool,
    bulk: Mutex<Option<BulkState>>,
    cancel_bulk: AtomicBool,
}

fn default_dir(app: &AppHandle) -> PathBuf {
    app.path().app_data_dir().expect("pasta de dados").join("maps")
}

/// Pasta escolhida pela pessoa (se ainda existir).
fn chosen_dir(app: &AppHandle) -> Option<PathBuf> {
    Settings::load(app).maps_dir.map(PathBuf::from).filter(|p| p.is_dir())
}

/// Base dos novos downloads (mapas e rotas).
pub fn base_dir(app: &AppHandle) -> PathBuf {
    chosen_dir(app).unwrap_or_else(|| app.path().app_data_dir().expect("pasta de dados"))
}

/// Onde os novos mapas vão.
pub fn dir(app: &AppHandle) -> PathBuf {
    let d = chosen_dir(app).map(|p| p.join("estoa-mapas")).unwrap_or_else(|| default_dir(app));
    let _ = fs::create_dir_all(&d);
    d
}

/// Todas as pastas com mapas: a dos novos downloads primeiro.
fn dirs(app: &AppHandle) -> Vec<PathBuf> {
    let mut v = vec![dir(app)];
    let d = default_dir(app);
    if !v.contains(&d) {
        v.push(d);
    }
    v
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

/// Onde está o mapa (em qualquer das pastas).
fn find(app: &AppHandle, id: &str) -> Option<PathBuf> {
    dirs(app).into_iter().map(|d| d.join(format!("{id}.pmtiles"))).find(|f| f.is_file())
}
fn new_file(app: &AppHandle, id: &str) -> PathBuf {
    dir(app).join(format!("{id}.pmtiles"))
}

/// A versão anterior guardava um só, mapa.pmtiles: vira o de Goiás.
fn migrate(app: &AppHandle) {
    let d = default_dir(app);
    let old = d.join("mapa.pmtiles");
    if old.is_file() && !d.join("goias.pmtiles").exists() {
        let _ = fs::rename(&old, d.join("goias.pmtiles"));
    }
    let _ = fs::remove_file(d.join("mapa.json"));
}
fn mtime_ms(m: &fs::Metadata) -> u64 {
    m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Espaço livre na pasta (bytes).
pub fn free_space(p: &Path) -> u64 {
    use std::os::unix::ffi::OsStrExt;
    let Ok(c) = std::ffi::CString::new(p.as_os_str().as_bytes()) else { return 0 };
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c.as_ptr(), &mut s) } != 0 {
        return 0;
    }
    (s.f_bavail as u64).saturating_mul(s.f_frsize as u64)
}

#[derive(Serialize)]
pub struct MapFile {
    id: String,
    size: u64,
    updated: u64,
    /// Na pasta escolhida (o "cartão" do PC)
    card: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StorageInfo {
    has_card: bool,
    card: bool,
    phone_free: u64,
    /// PC: pasta dos novos downloads
    folder: String,
    /// PC: é a pasta padrão do Estoa
    default_folder: bool,
}

#[derive(Serialize)]
pub struct MapInfo {
    exists: bool,
    size: u64,
    path: String,
    updated: u64,
    maps: Vec<MapFile>,
    storage: StorageInfo,
    #[serde(skip_serializing_if = "Option::is_none")]
    download: Option<DownloadState>,
    #[serde(skip_serializing_if = "Option::is_none")]
    bulk: Option<BulkState>,
}

fn list_maps(app: &AppHandle) -> Vec<MapFile> {
    let chosen = chosen_dir(app).map(|p| p.join("estoa-mapas"));
    let mut v: Vec<MapFile> = Vec::new();
    for d in dirs(app) {
        let Ok(rd) = fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            let Some(id) = n.strip_suffix(".pmtiles") else { continue };
            let Ok(m) = e.metadata() else { continue };
            if !m.is_file() || m.len() == 0 || v.iter().any(|x| x.id == id) {
                continue;
            }
            v.push(MapFile { id: id.to_string(), size: m.len(), updated: mtime_ms(&m), card: chosen.as_deref() == Some(d.as_path()) });
        }
    }
    v.sort_by(|a, b| a.id.cmp(&b.id));
    v
}

#[tauri::command]
pub fn maps_info(app: AppHandle, st: State<MapsState>) -> MapInfo {
    migrate(&app);
    let maps = list_maps(&app);
    let d = dir(&app);
    MapInfo {
        exists: !maps.is_empty(),
        size: maps.iter().map(|m| m.size).sum(),
        path: d.display().to_string(),
        updated: maps.iter().map(|m| m.updated).max().unwrap_or(0),
        maps,
        storage: StorageInfo {
            has_card: false,
            card: chosen_dir(&app).is_some(),
            phone_free: free_space(&d),
            default_folder: chosen_dir(&app).is_none(),
            folder: base_dir(&app).display().to_string(),
        },
        download: st.download.lock().unwrap().clone(),
        bulk: st.bulk.lock().unwrap().clone(),
    }
}

/// Apaga um mapa (id) ou, sem id, todos.
#[tauri::command]
pub fn maps_remove(app: AppHandle, id: Option<String>) -> bool {
    match id {
        Some(id) => find(&app, &clean_id(Some(&id))).map(|f| fs::remove_file(f).is_ok()).unwrap_or(false),
        None => {
            let mut ok = true;
            for m in list_maps(&app) {
                if let Some(f) = find(&app, &m.id) {
                    ok &= fs::remove_file(f).is_ok();
                }
            }
            ok
        }
    }
}

/// Baixa url em dest (pelo arquivo .part), chamando progress(feito, total).
pub fn fetch(url: &str, dest: &Path, cancel: &AtomicBool, mut progress: impl FnMut(u64, u64)) -> Result<u64, String> {
    if !url.starts_with("https://") {
        return Err("endereço inválido".into());
    }
    let mut part = dest.as_os_str().to_owned();
    part.push(".part");
    let part = PathBuf::from(part);
    let res = (|| -> Result<u64, String> {
        let r = ureq::AgentBuilder::new()
            .timeout_connect(Duration::from_secs(20))
            .try_proxy_from_env(true)
            .build()
            .get(url)
            .call()
            .map_err(|e| e.to_string())?;
        let total: u64 = r.header("Content-Length").and_then(|v| v.parse().ok()).unwrap_or(0);
        let mut rd = r.into_reader();
        let mut out = fs::File::create(&part).map_err(|e| e.to_string())?;
        let mut buf = vec![0u8; 256 * 1024];
        let mut done = 0u64;
        let mut last = 0u64;
        loop {
            if cancel.load(Ordering::SeqCst) {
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
                progress(done, total);
            }
        }
        out.sync_all().map_err(|e| e.to_string())?;
        if total > 0 && done != total {
            return Err("download incompleto".into());
        }
        fs::rename(&part, dest).map_err(|e| e.to_string())?;
        Ok(done)
    })();
    if res.is_err() {
        let _ = fs::remove_file(&part);
    }
    res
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
        let dest = new_file(&app2, &mid);
        match fetch(&url, &dest, &st.cancel, |done, total| set(DownloadState { status: "baixando".into(), done, total, error: None, id: Some(mid.clone()) })) {
            Ok(done) => set(DownloadState { status: "ok".into(), done, total: done, error: None, id: Some(mid.clone()) }),
            Err(e) if e == "cancelado" => *st.download.lock().unwrap() = None,
            Err(e) => set(DownloadState { status: "erro".into(), error: Some(e), id: Some(mid.clone()), ..Default::default() }),
        }
    });
    Ok(1)
}

#[tauri::command]
pub fn maps_cancel(st: State<MapsState>) {
    st.cancel.store(true, Ordering::SeqCst);
}

#[derive(serde::Deserialize)]
pub struct BulkItem {
    id: String,
    url: String,
}

/// Vários mapas, um depois do outro (Brasil completo). Os que falharem ficam para "Baixar o que falta".
#[tauri::command]
pub fn maps_download_many(app: AppHandle, st: State<MapsState>, id: String, items: Vec<BulkItem>) -> Result<(), String> {
    {
        let mut b = st.bulk.lock().unwrap();
        if b.as_ref().map(|x| x.status == "baixando").unwrap_or(false) {
            return Ok(());
        }
        *b = Some(BulkState { id: id.clone(), status: "baixando".into(), count: items.len(), ..Default::default() });
    }
    st.cancel_bulk.store(false, Ordering::SeqCst);
    let app2 = app.clone();
    thread::spawn(move || {
        let st = app2.state::<MapsState>();
        let mut base = 0u64;
        let mut failed = 0usize;
        for (i, it) in items.iter().enumerate() {
            if st.cancel_bulk.load(Ordering::SeqCst) {
                *st.bulk.lock().unwrap() = None;
                return;
            }
            let mid = clean_id(Some(&it.id));
            let dest = new_file(&app2, &mid);
            let r = fetch(&it.url, &dest, &st.cancel_bulk, |done, _| {
                if let Some(b) = st.bulk.lock().unwrap().as_mut() {
                    b.done = base + done;
                    b.total = b.total.max(b.done);
                }
            });
            match r {
                Ok(n) => base += n,
                Err(e) if e == "cancelado" => {
                    *st.bulk.lock().unwrap() = None;
                    return;
                }
                Err(_) => failed += 1,
            }
            if let Some(b) = st.bulk.lock().unwrap().as_mut() {
                b.finished = i + 1;
                b.done = base;
                b.total = b.total.max(base);
            }
        }
        let mut g = st.bulk.lock().unwrap();
        if let Some(b) = g.as_mut() {
            b.status = if failed > 0 { "erro".into() } else { "ok".into() };
            b.failed = (failed > 0).then_some(failed);
        }
        drop(g);
    });
    Ok(())
}

#[tauri::command]
pub fn maps_cancel_many(st: State<MapsState>) {
    st.cancel_bulk.store(true, Ordering::SeqCst);
}

/// PC: escolhe a pasta dos novos mapas e rotas (o "cartão" do celular). reset = volta ao padrão.
#[tauri::command]
pub async fn maps_pick_folder(app: AppHandle, reset: Option<bool>) -> Result<bool, String> {
    let mut s = Settings::load(&app);
    if reset.unwrap_or(false) {
        s.maps_dir = None;
        s.save(&app);
        return Ok(true);
    }
    let picked = app.dialog().file().set_title("Pasta para os mapas e as rotas").blocking_pick_folder();
    let Some(fp) = picked else { return Ok(false) };
    let p = fp.into_path().map_err(|e| e.to_string())?;
    fs::create_dir_all(p.join("estoa-mapas")).map_err(|_| "Não dá para gravar nessa pasta".to_string())?;
    s.maps_dir = Some(p.display().to_string());
    s.save(&app);
    Ok(true)
}

/// Escolhe um .pmtiles no PC e copia para a pasta dos mapas.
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
        let dest = new_file(&app2, &id);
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
        fs::rename(&part, &dest).map_err(|e| e.to_string())?;
        Ok(serde_json::json!({ "size": done, "id": id }))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Pedaço do mapa em base64 (o MapLibre lê por faixas).
#[tauri::command]
pub async fn maps_read(app: AppHandle, offset: u64, length: u64, id: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let id = clean_id(id.as_deref());
        let f = find(&app, &id).ok_or_else(|| "mapa não encontrado".to_string())?;
        let mut f = fs::File::open(f).map_err(|e| e.to_string())?;
        f.seek(SeekFrom::Start(offset)).map_err(|e| e.to_string())?;
        let mut buf = Vec::with_capacity(length.min(64 * 1024 * 1024) as usize);
        f.take(length).read_to_end(&mut buf).map_err(|e| e.to_string())?;
        Ok(base64::engine::general_purpose::STANDARD.encode(buf))
    })
    .await
    .map_err(|e| e.to_string())?
}
