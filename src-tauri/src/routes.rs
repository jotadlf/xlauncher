//! Rotas sem internet no PC: o mesmo cálculo do Android (BRouter, MIT, via
//! OfflineRouter), num Java pequeno (estoa-rotas.jar) que vem no pacote do
//! núcleo e roda com o Java mínimo dele. Os pedaços .rd5 ficam em <pasta>/rotas.
//! Mesma interface do plugin Android (src/modules/maps/routes.ts).

use crate::maps;
use serde::Serialize;
use std::{
    fs,
    path::PathBuf,
    process::Command,
    sync::{
        atomic::{AtomicBool, Ordering},
        Mutex,
    },
    thread,
    time::UNIX_EPOCH,
};
use tauri::{AppHandle, Manager, State};

#[derive(Clone, Serialize, Default)]
pub struct RouteDownload {
    id: String,
    status: String,
    done: u64,
    total: u64,
    count: usize,
    finished: usize,
}

#[derive(Default)]
pub struct RoutesState {
    download: Mutex<Option<RouteDownload>>,
    cancel: AtomicBool,
}

fn seg_dir(app: &AppHandle) -> PathBuf {
    let d = maps::base_dir(app).join("rotas");
    let _ = fs::create_dir_all(&d);
    d
}

/// Pastas com pedaços: a dos novos downloads e a padrão.
fn seg_dirs(app: &AppHandle) -> Vec<PathBuf> {
    let mut v = vec![seg_dir(app)];
    let d = app.path().app_data_dir().expect("pasta de dados").join("rotas");
    if !v.contains(&d) {
        v.push(d);
    }
    v
}

/// Nome de pedaço do BRouter: W55_S20.rd5, E5_N40.rd5...
fn valid_name(n: &str) -> bool {
    let Some(b) = n.strip_suffix(".rd5") else { return false };
    let mut p = b.split('_');
    let ok = |s: Option<&str>, a: char, z: char| s.map(|s| (s.starts_with(a) || s.starts_with(z)) && s.len() > 1 && s[1..].chars().all(|c| c.is_ascii_digit())).unwrap_or(false);
    ok(p.next(), 'W', 'E') && ok(p.next(), 'S', 'N') && p.next().is_none()
}

#[derive(Serialize)]
pub struct RouteFile {
    name: String,
    size: u64,
    updated: u64,
}

#[tauri::command]
pub fn routes_info(app: AppHandle, st: State<RoutesState>) -> serde_json::Value {
    let mut files: Vec<RouteFile> = Vec::new();
    for d in seg_dirs(&app) {
        let Ok(rd) = fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            let name = e.file_name().to_string_lossy().to_string();
            let Ok(m) = e.metadata() else { continue };
            if !valid_name(&name) || !m.is_file() || m.len() == 0 || files.iter().any(|f| f.name == name) {
                continue;
            }
            let updated = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
            files.push(RouteFile { name, size: m.len(), updated });
        }
    }
    let mut o = serde_json::json!({ "files": files });
    if let Some(d) = st.download.lock().unwrap().clone() {
        o["download"] = serde_json::to_value(d).unwrap_or_default();
    }
    o
}

#[derive(serde::Deserialize)]
pub struct RouteItem {
    name: String,
    url: String,
}

#[tauri::command]
pub fn routes_download(app: AppHandle, st: State<RoutesState>, id: String, files: Vec<RouteItem>) -> Result<(), String> {
    if files.iter().any(|f| !valid_name(&f.name) || !f.url.starts_with("https://github.com/jotadlf/xlauncher/releases/download/")) {
        return Err("Pacote de rotas inválido".into());
    }
    {
        let mut d = st.download.lock().unwrap();
        if d.as_ref().map(|x| x.status == "baixando").unwrap_or(false) {
            return Ok(());
        }
        *d = Some(RouteDownload { id: id.clone(), status: "baixando".into(), count: files.len(), ..Default::default() });
    }
    st.cancel.store(false, Ordering::SeqCst);
    let app2 = app.clone();
    thread::spawn(move || {
        let st = app2.state::<RoutesState>();
        let dir = seg_dir(&app2);
        let mut base = 0u64;
        let mut failed = false;
        for (i, f) in files.iter().enumerate() {
            let r = maps::fetch(&f.url, &dir.join(&f.name), &st.cancel, |done, _| {
                if let Some(d) = st.download.lock().unwrap().as_mut() {
                    d.done = base + done;
                    d.total = d.total.max(d.done);
                }
            });
            match r {
                Ok(n) => base += n,
                Err(e) if e == "cancelado" => {
                    *st.download.lock().unwrap() = None;
                    return;
                }
                Err(_) => failed = true,
            }
            if let Some(d) = st.download.lock().unwrap().as_mut() {
                d.finished = i + 1;
                d.done = base;
                d.total = d.total.max(base);
            }
        }
        let mut g = st.download.lock().unwrap();
        if let Some(d) = g.as_mut() {
            d.status = if failed { "erro".into() } else { "ok".into() };
        }
        drop(g);
    });
    Ok(())
}

#[tauri::command]
pub fn routes_cancel(st: State<RoutesState>) {
    st.cancel.store(true, Ordering::SeqCst);
}

#[tauri::command]
pub fn routes_remove(app: AppHandle, names: Option<Vec<String>>) -> serde_json::Value {
    let mut ok = true;
    for d in seg_dirs(&app) {
        let Ok(rd) = fs::read_dir(&d) else { continue };
        for e in rd.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            if valid_name(&n) && names.as_ref().map(|l| l.contains(&n)).unwrap_or(true) {
                ok &= fs::remove_file(e.path()).is_ok();
            }
        }
    }
    serde_json::json!({ "removed": ok })
}

#[derive(serde::Deserialize)]
pub struct Point {
    lat: f64,
    lon: f64,
}

/// Calcula a rota com o BRouter (até 1 min). Os pedaços podem estar nas duas pastas.
#[tauri::command]
pub async fn routes_route(app: AppHandle, from: Point, to: Point, profile: String) -> Result<serde_json::Value, String> {
    let profile = match profile.as_str() {
        "foot" | "bike" => profile,
        _ => "car".to_string(),
    };
    tauri::async_runtime::spawn_blocking(move || {
        let (java, _) = crate::messages::runtime(&app)?;
        let rt = java.parent().and_then(|p| p.parent()).and_then(|p| p.parent()).ok_or("Java do Estoa ausente")?.to_path_buf();
        let jar = rt.join("estoa-rotas.jar");
        let prof = rt.join("brouter");
        if !jar.is_file() {
            return Err("Este pacote veio sem as rotas. Instale a versão mais nova do Estoa.".into());
        }
        // BRouter lê uma pasta só: junta os pedaços das duas pastas com links
        let dirs = seg_dirs(&app);
        let segs = if dirs.len() > 1 && fs::read_dir(&dirs[1]).map(|mut r| r.next().is_some()).unwrap_or(false) {
            let tmp = std::env::temp_dir().join(format!("estoa-rotas-{}", std::process::id()));
            let _ = fs::create_dir_all(&tmp);
            for d in dirs.iter().rev() {
                if let Ok(rd) = fs::read_dir(d) {
                    for e in rd.flatten() {
                        let n = e.file_name();
                        if valid_name(&n.to_string_lossy()) {
                            let link = tmp.join(&n);
                            let _ = fs::remove_file(&link);
                            let _ = std::os::unix::fs::symlink(e.path(), &link);
                        }
                    }
                }
            }
            tmp
        } else {
            dirs[0].clone()
        };
        let out = Command::new(&java)
            .env_remove("JAVA_TOOL_OPTIONS")
            .arg("-Xmx768m")
            .arg("-cp")
            .arg(&jar)
            .arg("com.atx.estoa.routing.Cli")
            .arg(&segs)
            .arg(&prof)
            .arg(&profile)
            .arg(from.lat.to_string())
            .arg(from.lon.to_string())
            .arg(to.lat.to_string())
            .arg(to.lon.to_string())
            .output()
            .map_err(|e| format!("Não consegui calcular a rota: {e}"))?;
        let v: serde_json::Value = serde_json::from_slice(&out.stdout).map_err(|_| "Rota não encontrada".to_string())?;
        if let Some(e) = v["error"].as_str() {
            return Err(e.to_string());
        }
        let mut v = v;
        v["profile"] = profile.into();
        Ok(v)
    })
    .await
    .map_err(|e| e.to_string())?
}
