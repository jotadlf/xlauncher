//! Estoa para PC.
//!
//! A interface (React) é a mesma do APK. Aqui ficam só as pontes com o
//! computador: falar com o Syncthing que já roda no PC (API REST local)
//! e criar pastas. Nada sai da máquina: o Syncthing escuta em 127.0.0.1.

use serde::Serialize;
use std::{fs, path::PathBuf, time::Duration};

/// Onde o Syncthing guarda o config.xml (v2 e v1).
fn config_candidates() -> Vec<PathBuf> {
    let mut v = Vec::new();
    if let Ok(p) = std::env::var("STCONFDIR") {
        v.push(PathBuf::from(p).join("config.xml"));
    }
    if let Some(d) = dirs::state_dir() {
        v.push(d.join("syncthing/config.xml"));
    }
    if let Some(d) = dirs::config_dir() {
        v.push(d.join("syncthing/config.xml"));
    }
    if let Some(h) = dirs::home_dir() {
        v.push(h.join("snap/syncthing/common/syncthing/config.xml"));
    }
    v
}

/// Texto entre <tag> e </tag>, dentro de um trecho do XML.
fn tag<'a>(xml: &'a str, name: &str) -> Option<&'a str> {
    let open = format!("<{name}>");
    let close = format!("</{name}>");
    let s = xml.find(&open)? + open.len();
    let e = xml[s..].find(&close)? + s;
    Some(xml[s..e].trim())
}

struct Gui {
    base: String,
    key: String,
    path: PathBuf,
}

fn read_gui() -> Result<Gui, String> {
    for path in config_candidates() {
        let Ok(xml) = fs::read_to_string(&path) else { continue };
        let start = xml.find("<gui").ok_or("config.xml sem seção <gui>")?;
        let end = xml[start..].find("</gui>").map(|e| e + start).unwrap_or(xml.len());
        let gui = &xml[start..end];
        let head = &gui[..gui.find('>').unwrap_or(0)];
        let tls = head.contains("tls=\"true\"");
        let key = tag(gui, "apikey").unwrap_or("").to_string();
        if key.is_empty() {
            return Err("O Syncthing não tem chave de API (apikey) no config.xml.".into());
        }
        let mut addr = tag(gui, "address").unwrap_or("127.0.0.1:8384").to_string();
        if let Some(port) = addr.strip_prefix("0.0.0.0:") {
            addr = format!("127.0.0.1:{port}");
        }
        let scheme = if tls { "https" } else { "http" };
        return Ok(Gui { base: format!("{scheme}://{addr}"), key, path });
    }
    Err("Não achei o Syncthing neste PC (config.xml).".into())
}

#[derive(Serialize)]
struct StInfo {
    address: String,
    config: String,
}

#[tauri::command]
fn st_info() -> Result<StInfo, String> {
    let g = read_gui()?;
    Ok(StInfo { address: g.base, config: g.path.display().to_string() })
}

/// Chama a API REST do Syncthing. Só caminhos /rest/...
#[tauri::command]
async fn st_call(method: String, path: String, body: Option<String>) -> Result<String, String> {
    if !path.starts_with("/rest/") || path.contains("..") {
        return Err("caminho inválido".into());
    }
    let m = method.to_uppercase();
    if !["GET", "POST", "PUT", "PATCH", "DELETE"].contains(&m.as_str()) {
        return Err("método inválido".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let g = read_gui()?;
        if g.base.starts_with("https") {
            return Err("O Syncthing está com HTTPS na interface. Desligue em Ações > Configurações > Interface > Usar HTTPS.".into());
        }
        let agent = ureq::AgentBuilder::new()
            .timeout(Duration::from_secs(20))
            .try_proxy_from_env(false)
            .build();
        let req = agent
            .request(&m, &format!("{}{}", g.base, path))
            .set("X-API-Key", &g.key);
        let res = match body {
            Some(b) => req.set("Content-Type", "application/json").send_string(&b),
            None => req.call(),
        };
        match res {
            Ok(r) => r.into_string().map_err(|e| e.to_string()),
            Err(ureq::Error::Status(code, r)) => {
                let t = r.into_string().unwrap_or_default();
                Err(format!("Syncthing respondeu {code}: {}", t.trim()))
            }
            Err(_) => Err("O Syncthing não respondeu. Ele está rodando? (systemctl --user status syncthing)".into()),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn home_dir() -> String {
    dirs::home_dir().map(|h| h.display().to_string()).unwrap_or_default()
}

/// Cria a pasta (e as de cima) se não existir.
#[tauri::command]
fn ensure_dir(path: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if !p.is_absolute() {
        return Err("use um caminho completo, começando com /".into());
    }
    fs::create_dir_all(&p).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![st_info, st_call, home_dir, ensure_dir])
        .run(tauri::generate_context!())
        .expect("erro ao abrir o Estoa");
}
