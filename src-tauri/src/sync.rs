//! Arquivos: motor de sincronização embutido no Estoa.
//!
//! O motor (protocolo e código do Syncthing v2.2.0, MPL-2.0) vai dentro do
//! pacote como `estoa-sync`, ao lado do executável do Estoa. Ele roda como
//! processo filho enquanto o Estoa está aberto, com configuração, chaves e
//! banco em ~/.local/share/com.atx.estoa/sync. Não usa nem lê nenhum
//! Syncthing instalado no sistema.
//!
//! Mesma interface do plugin Android (src/native/sync.ts).

use crate::settings::Settings;
use serde::{Deserialize, Serialize};
use std::{
    fs,
    io::{Read, Seek, SeekFrom},
    net::TcpListener,
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::Mutex,
    thread,
    time::Duration,
};
use tauri::{AppHandle, Manager, State};

/// Só local. 8385, igual ao celular (8384 fica livre para outro programa).
pub const GUI: &str = "127.0.0.1:8385";
/// Porta de sincronização própria, para não brigar com outro programa na 22000.
const SYNC_PORT: u16 = 22001;

#[derive(Default)]
pub struct Engine {
    child: Mutex<Option<Child>>,
}

pub fn home(app: &AppHandle) -> PathBuf {
    let d = app.path().app_data_dir().expect("pasta de dados").join("sync");
    let _ = fs::create_dir_all(&d);
    d
}

fn log_file(app: &AppHandle) -> PathBuf {
    home(app).join("motor.log")
}

/// O motor fica ao lado do executável (/usr/bin no .deb, usr/bin no AppImage).
fn binary() -> Option<PathBuf> {
    let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    let p = dir.join("estoa-sync");
    p.is_file().then_some(p)
}

fn alive(engine: &Engine) -> bool {
    let mut g = engine.child.lock().unwrap();
    match g.as_mut() {
        Some(c) => match c.try_wait() {
            Ok(None) => true,
            _ => {
                *g = None;
                false
            }
        },
        None => false,
    }
}

fn port_free(port: u16) -> bool {
    TcpListener::bind(("127.0.0.1", port)).is_ok()
}

pub fn start(app: &AppHandle) -> Result<(), String> {
    let engine = app.state::<Engine>();
    if alive(&engine) {
        return Ok(());
    }
    let bin = binary().ok_or("Este pacote veio sem o motor de sincronização. Instale a versão mais nova do Estoa.")?;
    if !port_free(8385) {
        // Motor que sobrou de uma sessão anterior (mesma chave): pede para sair.
        let _ = request(app, "POST", "/rest/system/shutdown", None, 3000);
        for _ in 0..25 {
            if port_free(8385) {
                break;
            }
            thread::sleep(Duration::from_millis(200));
        }
        if !port_free(8385) {
            return Err("A porta local 8385 está ocupada por outro programa.".into());
        }
    }
    let key = Settings::load(app).api_key(app);
    let dir = home(app);
    let log = log_file(app);
    // Registro curto: recomeça se passar de 2 MB.
    if fs::metadata(&log).map(|m| m.len() > 2_000_000).unwrap_or(false) {
        let _ = fs::remove_file(&log);
    }
    let out = fs::OpenOptions::new().create(true).append(true).open(&log).map_err(|e| e.to_string())?;
    let err = out.try_clone().map_err(|e| e.to_string())?;
    let child = Command::new(bin)
        .args(["serve", "--no-browser", "--no-restart", "--no-upgrade"])
        .arg(format!("--home={}", dir.display()))
        .env("STGUIADDRESS", format!("http://{GUI}"))
        .env("STGUIAPIKEY", &key)
        // sem a pasta "Default Folder" em ~/Sync
        .env("STNODEFAULTFOLDER", "1")
        .stdin(Stdio::null())
        .stdout(out)
        .stderr(err)
        .spawn()
        .map_err(|e| format!("Não consegui iniciar o motor: {e}"))?;
    *engine.child.lock().unwrap() = Some(child);

    // Primeira vez: ajusta as opções (porta própria, sem relatórios, sem atualizar sozinho).
    let app2 = app.clone();
    thread::spawn(move || {
        for _ in 0..60 {
            if request(&app2, "GET", "/rest/noauth/health", None, 2000).0 == 200 {
                first_setup(&app2);
                return;
            }
            thread::sleep(Duration::from_millis(500));
        }
    });
    Ok(())
}

fn first_setup(app: &AppHandle) {
    let mut s = Settings::load(app);
    if s.sync_configured {
        return;
    }
    let (code, body) = request(app, "GET", "/rest/config/options", None, 5000);
    if code != 200 {
        return;
    }
    let Ok(mut o) = serde_json::from_str::<serde_json::Value>(&body) else { return };
    o["listenAddresses"] = serde_json::json!([
        format!("tcp://0.0.0.0:{SYNC_PORT}"),
        format!("quic://0.0.0.0:{SYNC_PORT}"),
        "dynamic+https://relays.syncthing.net/endpoint"
    ]);
    o["urAccepted"] = serde_json::json!(-1);
    o["urSeen"] = serde_json::json!(3);
    o["crashReportingEnabled"] = serde_json::json!(false);
    o["autoUpgradeIntervalH"] = serde_json::json!(0);
    o["startBrowser"] = serde_json::json!(false);
    if request(app, "PUT", "/rest/config/options", Some(o.to_string()), 5000).0 < 300 {
        s.sync_configured = true;
        s.save(app);
    }
}

pub fn stop(app: &AppHandle) {
    let engine = app.state::<Engine>();
    if !alive(&engine) {
        return;
    }
    let _ = request(app, "POST", "/rest/system/shutdown", None, 3000);
    for _ in 0..30 {
        if !alive(&engine) {
            return;
        }
        thread::sleep(Duration::from_millis(200));
    }
    let taken = engine.child.lock().unwrap().take();
    if let Some(mut c) = taken {
        let _ = c.kill();
        let _ = c.wait();
    }
}

/// Chamada crua à API local. status 0 = motor fora do ar.
pub fn request(app: &AppHandle, method: &str, path: &str, body: Option<String>, timeout_ms: u64) -> (u16, String) {
    let key = Settings::load(app).api_key(app);
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(3))
        .timeout(Duration::from_millis(timeout_ms.max(1000)))
        .try_proxy_from_env(false)
        .build();
    let req = agent.request(method, &format!("http://{GUI}{path}")).set("X-API-Key", &key);
    let res = match body {
        Some(b) => req.set("Content-Type", "application/json").send_string(&b),
        None => req.call(),
    };
    match res {
        Ok(r) => (r.status(), r.into_string().unwrap_or_default()),
        Err(ureq::Error::Status(code, r)) => (code, r.into_string().unwrap_or_default()),
        Err(e) => (0, e.to_string()),
    }
}

// ---------- comandos (mesma interface do plugin Android) ----------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncInfo {
    available: bool,
    enabled: bool,
    running: bool,
    wifi_only: bool,
    paused_no_wifi: bool,
    storage: bool,
    battery: bool,
    notifications: bool,
    storage_root: String,
    /// Pasta escondida que os Estoas trocam entre si só com o espaço livre de cada um.
    espaco_dir: String,
}

#[tauri::command]
pub fn sync_info(app: AppHandle, engine: State<Engine>) -> SyncInfo {
    SyncInfo {
        available: binary().is_some(),
        enabled: Settings::load(&app).sync_enabled,
        running: alive(&engine),
        wifi_only: false,
        paused_no_wifi: false,
        storage: true,
        battery: true,
        notifications: true,
        storage_root: dirs::home_dir().map(|h| h.display().to_string()).unwrap_or_else(|| "/".into()),
        espaco_dir: espaco_dir(&app).display().to_string(),
    }
}

fn espaco_dir(app: &AppHandle) -> std::path::PathBuf {
    app.path().app_data_dir().expect("pasta de dados").join("espaco")
}

/// % livre do disco (0 a 100), ou None se não deu para ler.
fn free_pct(p: &std::path::Path) -> Option<u8> {
    use std::os::unix::ffi::OsStrExt;
    let c = std::ffi::CString::new(p.as_os_str().as_bytes()).ok()?;
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c.as_ptr(), &mut s) } != 0 || s.f_blocks == 0 {
        return None;
    }
    Some(((s.f_bavail as f64 / s.f_blocks as f64) * 100.0).round().clamp(0.0, 100.0) as u8)
}

/// Espaço livre deste PC: o pior disco entre as pastas sincronizadas (sem pastas, a pasta pessoal).
/// Grava um arquivo vazio "<ID>_<pct>.espaco" na pasta escondida que vai para os outros Estoas.
#[tauri::command]
pub fn sync_space(app: AppHandle, id: String, paths: Vec<String>) -> Result<serde_json::Value, String> {
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') {
        return Err("ID inválido".into());
    }
    let mut pct: Option<u8> = None;
    for p in &paths {
        if let Some(v) = free_pct(std::path::Path::new(p)) {
            pct = Some(pct.map_or(v, |o: u8| o.min(v)));
        }
    }
    let pct = pct.or_else(|| dirs::home_dir().and_then(|h| free_pct(&h))).ok_or("Não deu para ler o disco")?;
    let dir = espaco_dir(&app);
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let want = format!("{id}_{pct}.espaco");
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for e in rd.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            if n.starts_with(&format!("{id}_")) && n.ends_with(".espaco") && n != want {
                let _ = std::fs::remove_file(e.path());
            }
        }
    }
    let f = dir.join(&want);
    if !f.exists() {
        std::fs::write(&f, b"").map_err(|e| e.to_string())?;
    }
    Ok(serde_json::json!({ "pct": pct }))
}

#[tauri::command]
pub async fn sync_set_enabled(app: AppHandle, value: bool) -> Result<(), String> {
    let mut s = Settings::load(&app);
    s.sync_enabled = value;
    s.save(&app);
    tauri::async_runtime::spawn_blocking(move || if value { start(&app) } else { stop(&app); Ok(()) })
        .await
        .map_err(|e| e.to_string())?
}

#[derive(Deserialize)]
pub struct ApiArgs {
    method: String,
    path: String,
    body: Option<String>,
    timeout: Option<u64>,
}

#[derive(Serialize)]
pub struct ApiResp {
    status: u16,
    data: String,
}

#[tauri::command]
pub async fn sync_api(app: AppHandle, o: ApiArgs) -> Result<ApiResp, String> {
    if !o.path.starts_with("/rest/") {
        return Err("caminho inválido".into());
    }
    let m = o.method.to_uppercase();
    if !["GET", "POST", "PUT", "PATCH", "DELETE"].contains(&m.as_str()) {
        return Err("método inválido".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let (status, data) = request(&app, &m, &o.path, o.body, o.timeout.unwrap_or(20000));
        ApiResp { status, data }
    })
    .await
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn sync_qr(text: String) -> Result<String, String> {
    use qrcode::{render::svg, QrCode};
    let code = QrCode::new(text.as_bytes()).map_err(|e| e.to_string())?;
    let svg = code
        .render::<svg::Color>()
        .min_dimensions(260, 260)
        .dark_color(svg::Color("#0b0b0e"))
        .light_color(svg::Color("#ffffff"))
        .build();
    use base64::Engine as _;
    Ok(format!("data:image/svg+xml;base64,{}", base64::engine::general_purpose::STANDARD.encode(svg)))
}

#[tauri::command]
pub fn sync_log(app: AppHandle) -> String {
    let Ok(mut f) = fs::File::open(log_file(&app)) else { return String::new() };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let _ = f.seek(SeekFrom::Start(len.saturating_sub(40_000)));
    let mut s = String::new();
    let _ = f.read_to_string(&mut s);
    s
}

/// Copia o ID (chaves) e a configuração do Estoa para uma pasta.
#[tauri::command]
pub fn sync_export(app: AppHandle, path: String) -> Result<String, String> {
    let dest = PathBuf::from(&path);
    if !dest.is_absolute() {
        return Err("Use um caminho completo, começando com /".into());
    }
    fs::create_dir_all(&dest).map_err(|e| e.to_string())?;
    let src = home(&app);
    for f in ["cert.pem", "key.pem", "config.xml"] {
        fs::copy(src.join(f), dest.join(f)).map_err(|e| format!("{f}: {e}"))?;
    }
    Ok(dest.display().to_string())
}

/// PC sem câmera: lê o QR de uma imagem (ex.: print da tela do celular).
/// QR num quadro da webcam (tons de cinza, largura x altura). Não grava nada.
#[tauri::command]
pub async fn qr_decode_frame(w: u32, h: u32, luma: String) -> Result<Option<String>, String> {
    use base64::Engine;
    tauri::async_runtime::spawn_blocking(move || {
        let data = base64::engine::general_purpose::STANDARD.decode(luma).map_err(|e| e.to_string())?;
        if w == 0 || h == 0 || w > 4096 || h > 4096 || data.len() != (w * h) as usize {
            return Err("Quadro inválido".to_string());
        }
        Ok(decode_luma(w, h, data))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn decode_luma(w: u32, h: u32, data: Vec<u8>) -> Option<String> {
    let img = image::GrayImage::from_raw(w, h, data)?;
    let mut prep = rqrr::PreparedImage::prepare(img);
    prep.detect_grids().into_iter().find_map(|g| g.decode().ok().map(|(_, t)| t))
}

#[cfg(test)]
mod tests {
    #[test]
    fn qr_de_um_quadro_da_webcam() {
        let text = "estoa-grupo:eyJnIjoiZzEifQ";
        let code = qrcode::QrCode::new(text.as_bytes()).unwrap();
        let n = code.width() as u32;
        let (scale, pad) = (8u32, 40u32);
        let (w, h) = (n * scale + 2 * pad + 160, n * scale + 2 * pad);
        let colors = code.to_colors();
        let mut px = vec![200u8; (w * h) as usize];
        for y in 0..n * scale {
            for x in 0..n * scale {
                if colors[((y / scale) * n + x / scale) as usize] == qrcode::Color::Dark {
                    px[((y + pad) * w + x + pad + 80) as usize] = 30;
                }
            }
        }
        assert_eq!(super::decode_luma(w, h, px).as_deref(), Some(text));
        assert_eq!(super::decode_luma(10, 10, vec![128; 100]), None);
    }
}

#[tauri::command]
pub async fn qr_scan_image(app: AppHandle) -> Result<Option<String>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app
        .dialog()
        .file()
        .set_title("Imagem com o QR (print da tela do outro aparelho)")
        .add_filter("Imagem", &["png", "jpg", "jpeg", "webp"])
        .blocking_pick_file();
    let Some(fp) = picked else { return Ok(None) };
    let path = fp.into_path().map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || {
        let img = image::open(&path).map_err(|e| format!("Não consegui abrir a imagem: {e}"))?.to_luma8();
        let mut prep = rqrr::PreparedImage::prepare(img);
        for g in prep.detect_grids() {
            if let Ok((_, text)) = g.decode() {
                return Ok(Some(text));
            }
        }
        Err("Não achei um QR nessa imagem.".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}
