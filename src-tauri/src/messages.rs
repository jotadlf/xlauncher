//! Mensagens: núcleo do Briar no PC (briar-headless, GPLv3), com Tor.
//!
//! O pacote leva `estoa-briar-pc.tar.gz` (o núcleo e um Java mínimo).
//! Na primeira vez ele é extraído em ~/.local/share/com.atx.estoa/briar-runtime.
//! A conta, as chaves e as conversas ficam em ~/.local/share/com.atx.estoa/briar,
//! criptografadas pela senha. A API do núcleo escuta só em 127.0.0.1:7010.
//!
//! Mesma interface do plugin Android (src/native/messages.ts): conta, contatos
//! por link, conversas com imagens (anexos do Briar), apagar mensagens e ver a
//! localização que o contato manda. A parte que a API padrão do briar-headless
//! não tem vem da extensão do Estoa (pc/briar-estoa, rotas /v1/estoa/...).

use crate::settings::Settings;
use std::{
    fs,
    io::{Read, Seek, SeekFrom, Write},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::Mutex,
    thread,
    time::Duration,
};
use tauri::{AppHandle, Manager};

pub const PORT: u16 = 7010;

#[derive(Default)]
pub struct MsgState {
    child: Mutex<Option<Child>>,
    error: Mutex<Option<String>>,
}

fn base(app: &AppHandle) -> PathBuf {
    app.path().app_data_dir().expect("pasta de dados")
}
fn data_dir(app: &AppHandle) -> PathBuf {
    base(app).join("briar")
}
fn runtime_dir(app: &AppHandle) -> PathBuf {
    base(app).join("briar-runtime")
}
fn log_file(app: &AppHandle) -> PathBuf {
    base(app).join("briar.log")
}
fn account_exists(app: &AppHandle) -> bool {
    data_dir(app).join("key").join("db.key").is_file()
}

/// Extrai o núcleo e o Java do pacote, uma vez por versão do pacote.
fn ensure_runtime(app: &AppHandle) -> Result<(PathBuf, PathBuf), String> {
    let tgz = app
        .path()
        .resolve("resources/estoa-briar-pc.tar.gz", tauri::path::BaseDirectory::Resource)
        .map_err(|e| e.to_string())?;
    if !tgz.is_file() {
        return Err("Este pacote veio sem o núcleo das Mensagens. Instale a versão mais nova do Estoa.".into());
    }
    let rt = runtime_dir(app);
    let java = rt.join("estoa-briar/jre/bin/java");
    let jar = rt.join("estoa-briar/briar-headless.jar");
    let stamp = rt.join("pacote.txt");
    let want = fs::metadata(&tgz)
        .map(|m| {
            let t = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_secs()).unwrap_or(0);
            format!("{}-{}", m.len(), t)
        })
        .unwrap_or_default();
    if java.is_file() && jar.is_file() && fs::read_to_string(&stamp).ok().as_deref() == Some(&want) {
        return Ok((java, jar));
    }
    let _ = fs::remove_dir_all(&rt);
    fs::create_dir_all(&rt).map_err(|e| e.to_string())?;
    let ok = Command::new("tar")
        .arg("-xzf")
        .arg(&tgz)
        .arg("-C")
        .arg(&rt)
        .status()
        .map_err(|e| format!("tar: {e}"))?
        .success();
    if !ok || !java.is_file() {
        return Err("Não consegui preparar o núcleo das Mensagens.".into());
    }
    let _ = fs::write(&stamp, want);
    Ok((java, jar))
}

fn alive(st: &MsgState) -> bool {
    let mut g = st.child.lock().unwrap();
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

fn token(app: &AppHandle) -> String {
    fs::read_to_string(data_dir(app).join("auth_token")).unwrap_or_default().trim().to_string()
}

fn call(app: &AppHandle, method: &str, path: &str, body: Option<serde_json::Value>) -> Result<(u16, String), String> {
    let agent = ureq::AgentBuilder::new().timeout(Duration::from_secs(20)).try_proxy_from_env(false).build();
    let req = agent
        .request(method, &format!("http://127.0.0.1:{PORT}/v1{path}"))
        .set("Authorization", &format!("Bearer {}", token(app)));
    let res = match body {
        Some(b) => req.set("Content-Type", "application/json").send_string(&b.to_string()),
        None => req.call(),
    };
    match res {
        Ok(r) => Ok((r.status(), r.into_string().unwrap_or_default())),
        Err(ureq::Error::Status(c, r)) => Ok((c, r.into_string().unwrap_or_default())),
        Err(_) => Err("As Mensagens ainda não estão prontas.".into()),
    }
}

fn json(app: &AppHandle, method: &str, path: &str, body: Option<serde_json::Value>) -> Result<serde_json::Value, String> {
    let (code, text) = call(app, method, path, body)?;
    if code >= 400 {
        let v: serde_json::Value = serde_json::from_str(&text).unwrap_or_default();
        let msg = match v["error"].as_str() {
            Some("INVALID_LINK") => "Link inválido.".to_string(),
            Some("INVALID_PUBLIC_KEY") => "Link inválido.".to_string(),
            Some("CONTACT_EXISTS") => format!("Essa pessoa já é seu contato ({}).", v["remoteAuthorName"].as_str().unwrap_or("")),
            Some("PENDING_EXISTS") => "Esse contato já está esperando.".to_string(),
            _ => format!("Erro {code}"),
        };
        return Err(msg);
    }
    Ok(serde_json::from_str(&text).unwrap_or(serde_json::Value::Null))
}

fn ready(app: &AppHandle) -> bool {
    call(app, "GET", "/contacts/add/link", None).map(|r| r.0 == 200).unwrap_or(false)
}

/// Liga o núcleo e responde às perguntas dele (apelido e senha) pela entrada padrão.
fn spawn(app: &AppHandle, answers: String) -> Result<(), String> {
    let st = app.state::<MsgState>();
    if alive(&st) {
        return Ok(());
    }
    let (java, jar) = ensure_runtime(app)?;
    let dir = data_dir(app);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let log = log_file(app);
    if fs::metadata(&log).map(|m| m.len() > 2_000_000).unwrap_or(false) {
        let _ = fs::remove_file(&log);
    }
    let out = fs::OpenOptions::new().create(true).append(true).open(&log).map_err(|e| e.to_string())?;
    let err = out.try_clone().map_err(|e| e.to_string())?;
    let mut child = Command::new(java)
        .arg("-Xmx512m")
        .arg("-jar")
        .arg(jar)
        .arg(format!("--port={PORT}"))
        .arg(format!("--data-dir={}", dir.display()))
        .arg("-v")
        .env_remove("JAVA_TOOL_OPTIONS")
        .stdin(Stdio::piped())
        .stdout(out)
        .stderr(err)
        .spawn()
        .map_err(|e| format!("Não consegui abrir as Mensagens: {e}"))?;
    if let Some(mut stdin) = child.stdin.take() {
        let _ = stdin.write_all(answers.as_bytes());
        let _ = stdin.flush();
    }
    *st.error.lock().unwrap() = None;
    *st.child.lock().unwrap() = Some(child);
    Ok(())
}

/// Espera o núcleo responder (ou sair com erro).
fn wait_start(app: &AppHandle) -> Result<(), String> {
    let st = app.state::<MsgState>();
    for _ in 0..240 {
        if ready(app) {
            return Ok(());
        }
        if !alive(&st) {
            let tail = log_tail(app, 4000);
            let e = if tail.contains("Password invalid") {
                "Senha errada.".to_string()
            } else if tail.contains("stronger password") {
                "Escolha uma senha mais forte.".to_string()
            } else {
                "As Mensagens fecharam ao iniciar. Veja o registro.".to_string()
            };
            *st.error.lock().unwrap() = Some(e.clone());
            return Err(e);
        }
        thread::sleep(Duration::from_millis(500));
    }
    Err("As Mensagens demoraram para abrir.".into())
}

pub fn stop(app: &AppHandle) {
    if let Some(mut c) = app.state::<MsgState>().child.lock().unwrap().take() {
        let _ = c.kill();
        let _ = c.wait();
    }
}

fn log_tail(app: &AppHandle, n: u64) -> String {
    let Ok(mut f) = fs::File::open(log_file(app)) else { return String::new() };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let _ = f.seek(SeekFrom::Start(len.saturating_sub(n)));
    let mut s = String::new();
    let _ = f.read_to_string(&mut s);
    s
}

/// Estado do Tor lido do registro do núcleo.
fn tor_state(app: &AppHandle) -> &'static str {
    let t = log_tail(app, 200_000);
    match t.rfind("Bootstrapped ") {
        Some(i) if t[i..].starts_with("Bootstrapped 100") => "ACTIVE",
        Some(_) => "ENABLING",
        None => "ENABLING",
    }
}

// ---------- comandos ----------

macro_rules! blocking {
    ($app:ident, $body:block) => {
        tauri::async_runtime::spawn_blocking(move || $body).await.map_err(|e| e.to_string())?
    };
}

#[tauri::command]
pub async fn msg_status(app: AppHandle) -> Result<serde_json::Value, String> {
    blocking!(app, {
        let st = app.state::<MsgState>();
        if !alive(&st) {
            if let Some(e) = st.error.lock().unwrap().clone() {
                let state = if account_exists(&app) { "locked" } else { "no_account" };
                return Ok(serde_json::json!({ "state": state, "error": e }));
            }
            let state = if account_exists(&app) { "locked" } else { "no_account" };
            return Ok(serde_json::json!({ "state": state }));
        }
        if !ready(&app) {
            return Ok(serde_json::json!({ "state": "starting" }));
        }
        Ok(serde_json::json!({ "state": "running", "tor": tor_state(&app), "wifi": "INACTIVE" }))
    })
}

#[tauri::command]
pub async fn msg_create_account(app: AppHandle, name: String, password: String) -> Result<(), String> {
    blocking!(app, {
        if account_exists(&app) {
            return Err("Já existe uma conta neste PC.".into());
        }
        let name = name.trim().to_string();
        if name.is_empty() || name.contains('\n') || password.contains('\n') {
            return Err("Apelido ou senha inválidos.".into());
        }
        let mut s = Settings::load(&app);
        s.msg_name = Some(name.clone());
        s.save(&app);
        spawn(&app, format!("{name}\n{password}\n{password}\n"))?;
        wait_start(&app)
    })
}

#[tauri::command]
pub async fn msg_sign_in(app: AppHandle, password: String) -> Result<(), String> {
    blocking!(app, {
        if password.contains('\n') {
            return Err("Senha inválida.".into());
        }
        spawn(&app, format!("{password}\n"))?;
        wait_start(&app)
    })
}

#[tauri::command]
pub async fn msg_shutdown(app: AppHandle) -> Result<(), String> {
    blocking!(app, {
        stop(&app);
        Ok(())
    })
}

#[tauri::command]
pub async fn msg_profile(app: AppHandle) -> Result<serde_json::Value, String> {
    blocking!(app, {
        let v = json(&app, "GET", "/contacts/add/link", None)?;
        let name = Settings::load(&app).msg_name.unwrap_or_default();
        Ok(serde_json::json!({ "name": name, "link": v["link"] }))
    })
}

#[tauri::command]
pub async fn msg_contacts(app: AppHandle) -> Result<serde_json::Value, String> {
    blocking!(app, {
        let list = json(&app, "GET", "/contacts", None)?;
        let contacts: Vec<_> = list
            .as_array()
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .map(|c| {
                let real = c["author"]["name"].as_str().unwrap_or("").to_string();
                let name = c["alias"].as_str().map(String::from).unwrap_or_else(|| real.clone());
                serde_json::json!({
                    "id": c["contactId"],
                    "name": name,
                    "realName": real,
                    "connected": c["connected"].as_bool().unwrap_or(false),
                    "unread": c["unreadCount"].as_i64().unwrap_or(0),
                    "count": c["unreadCount"].as_i64().unwrap_or(0),
                    "last": c["lastChatActivity"].as_i64().unwrap_or(0),
                    "sharing": false,
                    "loc": c["contactId"].as_i64().and_then(|id| last_location(&app, id)),
                })
            })
            .collect();
        let pend = json(&app, "GET", "/contacts/add/pending", None)?;
        let pending: Vec<_> = pend
            .as_array()
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .map(|p| {
                serde_json::json!({
                    "id": p["pendingContact"]["pendingContactId"],
                    "alias": p["pendingContact"]["alias"],
                    "state": p["state"].as_str().unwrap_or("").to_uppercase(),
                    "time": p["pendingContact"]["timestamp"],
                })
            })
            .collect();
        Ok(serde_json::json!({ "contacts": contacts, "pending": pending }))
    })
}

#[tauri::command]
pub async fn msg_add_contact(app: AppHandle, link: String, alias: String) -> Result<(), String> {
    blocking!(app, {
        json(&app, "POST", "/contacts/add/pending", Some(serde_json::json!({ "link": link.trim(), "alias": alias.trim() })))?;
        Ok(())
    })
}

#[tauri::command]
pub async fn msg_remove_pending(app: AppHandle, id: String) -> Result<(), String> {
    blocking!(app, {
        json(&app, "DELETE", "/contacts/add/pending", Some(serde_json::json!({ "pendingContactId": id })))?;
        Ok(())
    })
}

#[tauri::command]
pub async fn msg_remove_contact(app: AppHandle, id: i64) -> Result<(), String> {
    blocking!(app, {
        json(&app, "DELETE", &format!("/contacts/{id}"), None)?;
        forget_location(&app, id, true);
        Ok(())
    })
}

#[tauri::command]
pub async fn msg_rename_contact(app: AppHandle, id: i64, alias: Option<String>) -> Result<(), String> {
    blocking!(app, {
        let alias = match alias.map(|a| a.trim().to_string()).filter(|a| !a.is_empty()) {
            Some(a) => a,
            None => {
                // Sem apelido: volta ao nome que a pessoa escolheu.
                let list = json(&app, "GET", "/contacts", None)?;
                list.as_array()
                    .and_then(|l| l.iter().find(|c| c["contactId"].as_i64() == Some(id)))
                    .and_then(|c| c["author"]["name"].as_str())
                    .unwrap_or("")
                    .to_string()
            }
        };
        json(&app, "PUT", &format!("/contacts/{id}/alias"), Some(serde_json::json!({ "alias": alias })))?;
        Ok(())
    })
}

fn list_messages(app: &AppHandle, id: i64) -> Result<Vec<serde_json::Value>, String> {
    Ok(json(app, "GET", &format!("/estoa/messages/{id}"), None)?.as_array().cloned().unwrap_or_default())
}

// ---------- Localização que o contato manda (mesmo texto do Android) ----------

const MARK: &str = "📍 Estoa · localização";
const MARK_STOP: &str = "📍 Estoa · parou de compartilhar a localização";

fn is_location_text(t: &str) -> bool {
    t.starts_with(MARK) || t.starts_with(MARK_STOP)
}

fn loc_file(app: &AppHandle) -> PathBuf {
    base(app).join("localizacoes.json")
}

fn loc_load(app: &AppHandle) -> serde_json::Map<String, serde_json::Value> {
    fs::read_to_string(loc_file(app))
        .ok()
        .and_then(|t| serde_json::from_str::<serde_json::Value>(&t).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default()
}

fn loc_save(app: &AppHandle, m: &serde_json::Map<String, serde_json::Value>) {
    let _ = fs::write(loc_file(app), serde_json::Value::Object(m.clone()).to_string());
}

/// "lat, lon ±acc m" na segunda linha do texto.
fn parse_pos(text: &str) -> Option<(f64, f64, Option<i64>)> {
    for line in text.lines().skip(1) {
        let (a, rest) = line.split_once(',')?;
        let lat: f64 = a.trim().parse().ok()?;
        let rest = rest.trim();
        let (b, acc) = match rest.split_once('±') {
            Some((b, acc)) => (b.trim(), acc.trim().trim_end_matches('m').trim().parse::<i64>().ok()),
            None => (rest, None),
        };
        let lon: f64 = b.parse().ok()?;
        if (-90.0..=90.0).contains(&lat) && (-180.0..=180.0).contains(&lon) {
            return Some((lat, lon, acc));
        }
        return None;
    }
    None
}

fn last_location(app: &AppHandle, id: i64) -> Option<serde_json::Value> {
    let o = loc_load(app).get(&id.to_string())?.clone();
    let time = o["time"].as_i64()?;
    let now = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).ok()?.as_millis() as i64;
    // Mais de 1 dia sem notícia: considera parado (igual ao Android)
    if now - time > 24 * 3600_000 {
        return None;
    }
    let mut r = serde_json::json!({ "lat": o["lat"], "lon": o["lon"], "time": time });
    if o["acc"].is_i64() {
        r["acc"] = o["acc"].clone();
    }
    Some(r)
}

fn forget_location(app: &AppHandle, id: i64, all: bool) {
    let mut m = loc_load(app);
    if all {
        m.remove(&id.to_string());
    } else if let Some(o) = m.get_mut(&id.to_string()).and_then(|o| o.as_object_mut()) {
        o.remove("msg");
    }
    loc_save(app, &m);
}

/// Tira as posições da conversa, guarda a mais nova recebida e apaga as antigas
/// do banco (só a última de cada contato fica, como no Android).
fn take_locations(app: &AppHandle, id: i64, list: Vec<serde_json::Value>) -> Vec<serde_json::Value> {
    let (locs, rest): (Vec<_>, Vec<_>) = list.into_iter().partition(|m| m["text"].as_str().map(is_location_text).unwrap_or(false));
    let mut incoming: Vec<_> = locs.iter().filter(|m| !m["local"].as_bool().unwrap_or(true)).collect();
    incoming.sort_by_key(|m| m["time"].as_i64().unwrap_or(0));
    if let Some(newest) = incoming.last() {
        let text = newest["text"].as_str().unwrap_or("");
        let time = newest["time"].as_i64().unwrap_or(0);
        let mut m = loc_load(app);
        let key = id.to_string();
        let old_time = m.get(&key).and_then(|o| o["time"].as_i64()).unwrap_or(0);
        if time >= old_time {
            if text.starts_with(MARK_STOP) {
                m.remove(&key);
            } else if let Some((lat, lon, acc)) = parse_pos(text) {
                let mut o = serde_json::json!({ "lat": lat, "lon": lon, "time": time, "msg": newest["id"] });
                if let Some(a) = acc {
                    o["acc"] = a.into();
                }
                m.insert(key, o);
            }
            loc_save(app, &m);
        }
        let old: Vec<_> = incoming[..incoming.len() - 1].iter().map(|m| m["id"].clone()).collect();
        if !old.is_empty() {
            let _ = call(app, "POST", &format!("/estoa/messages/{id}/delete"), Some(serde_json::json!({ "ids": old })));
        }
    }
    rest
}

#[tauri::command]
pub async fn msg_messages(app: AppHandle, id: i64) -> Result<serde_json::Value, String> {
    blocking!(app, {
        let list = list_messages(&app, id)?;
        let mut out: Vec<_> = take_locations(&app, id, list)
            .into_iter()
            .map(|m| {
                serde_json::json!({
                    "id": m["id"],
                    "time": m["time"],
                    "local": m["local"].as_bool().unwrap_or(false),
                    "sent": m["sent"].as_bool().unwrap_or(false),
                    "seen": m["seen"].as_bool().unwrap_or(false),
                    "kind": m["kind"],
                    "text": m["text"],
                    "attachments": m["attachments"],
                    "images": m["images"],
                })
            })
            .collect();
        out.sort_by_key(|m| m["time"].as_i64().unwrap_or(0));
        Ok(serde_json::json!({ "messages": out }))
    })
}

/// Recebeu mensagem: confere se é posição (para o mapa ficar em dia sem abrir a conversa).
#[tauri::command]
pub async fn msg_received(app: AppHandle, id: i64) -> Result<(), String> {
    blocking!(app, {
        let list = list_messages(&app, id)?;
        take_locations(&app, id, list);
        Ok(())
    })
}

/// Id da extensão (base64 de URL) para o formato da API padrão (base64 comum).
fn std_b64(id: &str) -> String {
    id.replace('-', "+").replace('_', "/")
}

/// Conversa aberta: marca as recebidas como lidas.
#[tauri::command]
pub async fn msg_set_open(app: AppHandle, id: i64) -> Result<(), String> {
    blocking!(app, {
        for m in list_messages(&app, id)? {
            if !m["local"].as_bool().unwrap_or(true) && !m["read"].as_bool().unwrap_or(true) {
                let mid = std_b64(m["id"].as_str().unwrap_or(""));
                let _ = call(&app, "POST", &format!("/messages/{id}/read"), Some(serde_json::json!({ "messageId": mid })));
            }
        }
        Ok(())
    })
}

fn bad_request(app: &AppHandle, method: &str, path: &str, body: serde_json::Value) -> Result<serde_json::Value, String> {
    let (code, text) = call(app, method, path, Some(body))?;
    if code == 400 {
        // Javalin manda o motivo em texto, ou {"title": "..."} em JSON
        let v: serde_json::Value = serde_json::from_str(&text).unwrap_or_default();
        let why = v["title"].as_str().map(String::from).unwrap_or_else(|| text.trim().to_string());
        return Err(if why.is_empty() || why.len() > 200 { "Não deu para enviar.".into() } else { why });
    }
    if code >= 400 {
        return Err(format!("Erro {code}"));
    }
    Ok(serde_json::from_str(&text).unwrap_or(serde_json::Value::Null))
}

#[tauri::command]
pub async fn msg_send(app: AppHandle, id: i64, text: String) -> Result<(), String> {
    blocking!(app, {
        bad_request(&app, "POST", &format!("/estoa/messages/{id}"), serde_json::json!({ "text": text }))?;
        Ok(())
    })
}

/// Limite do Briar por imagem (MediaConstants.MAX_IMAGE_SIZE).
const MAX_IMAGE: usize = 32 * 1024 - 100;

/// Reduz como o Android: começa em 1000 px e baixa qualidade e tamanho até
/// caber em ~32 KB. Gravar de novo em JPEG tira os metadados (GPS, aparelho, data).
fn compress(path: &std::path::Path) -> Result<Vec<u8>, String> {
    use image::{DynamicImage, ImageDecoder, ImageReader};
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > 60 * 1024 * 1024 {
        return Err("Imagem grande demais.".into());
    }
    let reader = ImageReader::open(path).and_then(|r| r.with_guessed_format()).map_err(|_| "Não deu para abrir a imagem".to_string())?;
    let mut dec = reader.into_decoder().map_err(|_| "Não é uma imagem".to_string())?;
    let orient = dec.orientation().ok();
    let mut img = DynamicImage::from_decoder(dec).map_err(|_| "Não deu para abrir a imagem".to_string())?;
    if let Some(o) = orient {
        img.apply_orientation(o);
    }
    let img = DynamicImage::ImageRgb8(img.to_rgb8());
    for dim in [1000u32, 800, 640, 480, 360, 240] {
        let out = if img.width().max(img.height()) > dim { img.resize(dim, dim, image::imageops::FilterType::Triangle) } else { img.clone() };
        for q in (10..=80).rev().step_by(10) {
            let mut buf = Vec::new();
            let enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut buf, q as u8);
            if out.write_with_encoder(enc).is_err() {
                continue;
            }
            if buf.len() <= MAX_IMAGE {
                return Ok(buf);
            }
        }
    }
    Err("Não deu para reduzir a imagem".into())
}

/// PC: escolhe a imagem num arquivo (no celular é a galeria).
#[tauri::command]
pub async fn msg_send_image(app: AppHandle, id: i64, text: Option<String>) -> Result<serde_json::Value, String> {
    use base64::Engine;
    use tauri_plugin_dialog::DialogExt;
    let picked = app
        .dialog()
        .file()
        .set_title("Imagem para enviar")
        .add_filter("Imagem", &["jpg", "jpeg", "png", "webp", "gif", "bmp"])
        .blocking_pick_file();
    let Some(fp) = picked else { return Ok(serde_json::json!({ "cancelled": true })) };
    let path = fp.into_path().map_err(|e| e.to_string())?;
    blocking!(app, {
        let jpeg = compress(&path)?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(&jpeg);
        let t = text.map(|t| t.trim().to_string()).filter(|t| !t.is_empty());
        bad_request(&app, "POST", &format!("/estoa/messages/{id}"), serde_json::json!({ "text": t, "image": b64 }))?;
        Ok(serde_json::json!({}))
    })
}

/// A imagem guardada no banco criptografado, como data URL para a tela.
#[tauri::command]
pub async fn msg_image(app: AppHandle, g: String, id: String, kind: String) -> Result<serde_json::Value, String> {
    blocking!(app, {
        let enc = |s: &str| s.replace('+', "%2B").replace('/', "%2F").replace('=', "%3D");
        let path = format!("/estoa/attachment?g={}&id={}&type={}", enc(&g), enc(&id), enc(&kind));
        let v = json(&app, "GET", &path, None)?;
        if v["ready"].as_bool() != Some(true) {
            return Ok(serde_json::json!({ "ready": false }));
        }
        // O tipo vem de quem mandou: só tipos de imagem conhecidos vão para a tela.
        let ty = v["type"].as_str().unwrap_or("image/jpeg");
        if !matches!(ty, "image/jpeg" | "image/png" | "image/gif" | "image/webp") {
            return Ok(serde_json::json!({ "ready": false, "blocked": true }));
        }
        Ok(serde_json::json!({ "ready": true, "dataUrl": format!("data:{ty};base64,{}", v["data"].as_str().unwrap_or("")) }))
    })
}

/// Apaga o histórico da conversa só neste PC; o contato continua.
#[tauri::command]
pub async fn msg_clear_chat(app: AppHandle, id: i64) -> Result<serde_json::Value, String> {
    blocking!(app, {
        let v = json(&app, "DELETE", &format!("/messages/{id}/all"), None)?;
        forget_location(&app, id, false);
        Ok(serde_json::json!({ "all": v["allDeleted"].as_bool().unwrap_or(true) }))
    })
}

/// Para o canal de eventos (WebSocket do núcleo).
#[tauri::command]
pub fn msg_events(app: AppHandle) -> serde_json::Value {
    serde_json::json!({ "url": format!("ws://127.0.0.1:{PORT}/v1/ws"), "token": token(&app) })
}

#[tauri::command]
pub fn msg_debug_log(app: AppHandle) -> serde_json::Value {
    serde_json::json!({ "crash": null, "recent": log_tail(&app, 40_000), "logcat": "" })
}

#[cfg(test)]
mod tests {
    #[test]
    fn imagem_cabe_no_limite_do_briar() {
        let mut img = image::RgbImage::new(3000, 2000);
        let mut x: u32 = 12345;
        for p in img.pixels_mut() {
            x = x.wrapping_mul(1103515245).wrapping_add(12345);
            *p = image::Rgb([(x >> 16) as u8, (x >> 8) as u8, x as u8]);
        }
        let f = std::env::temp_dir().join("estoa-teste-imagem.png");
        img.save(&f).unwrap();
        let jpeg = super::compress(&f).unwrap();
        assert!(jpeg.len() <= super::MAX_IMAGE, "{} bytes", jpeg.len());
        let back = image::load_from_memory(&jpeg).unwrap();
        assert!(back.width().max(back.height()) <= 1000);
        assert_eq!(super::parse_pos("📍 Estoa · localização\n-17.881234, -51.714321 ±12 m\nhttps://x"), Some((-17.881234, -51.714321, Some(12))));
        assert_eq!(super::parse_pos("📍 Estoa · localização\n-17.8, -51.7\nhttps://x"), Some((-17.8, -51.7, None)));
    }
}
