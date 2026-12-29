//! Mensagens: núcleo do Briar no PC (briar-headless, GPLv3), com Tor.
//!
//! O pacote leva `estoa-briar-pc.tar.gz` (o núcleo e um Java mínimo).
//! Na primeira vez ele é extraído em ~/.local/share/com.atx.estoa/briar-runtime.
//! A conta, as chaves e as conversas ficam em ~/.local/share/com.atx.estoa/briar,
//! criptografadas pela senha. A API do núcleo escuta só em 127.0.0.1:7010.
//!
//! Mesma interface do plugin Android (src/native/messages.ts), no que o núcleo
//! do Briar para PC oferece: conta, contatos por link, conversas de texto.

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
    let want = format!("{}", fs::metadata(&tgz).map(|m| m.len()).unwrap_or(0));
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
    Ok(json(app, "GET", &format!("/messages/{id}"), None)?.as_array().cloned().unwrap_or_default())
}

#[tauri::command]
pub async fn msg_messages(app: AppHandle, id: i64) -> Result<serde_json::Value, String> {
    blocking!(app, {
        let mut out: Vec<_> = list_messages(&app, id)?
            .into_iter()
            .map(|m| {
                let text = m["text"].as_str().map(String::from);
                serde_json::json!({
                    "id": m["id"],
                    "time": m["timestamp"],
                    "local": m["local"].as_bool().unwrap_or(false),
                    "sent": m["sent"].as_bool().unwrap_or(false),
                    "seen": m["seen"].as_bool().unwrap_or(false),
                    "kind": if m["type"] == "PrivateMessage" && text.is_some() { "text" } else { "other" },
                    "text": text,
                })
            })
            .collect();
        out.sort_by_key(|m| m["time"].as_i64().unwrap_or(0));
        Ok(serde_json::json!({ "messages": out }))
    })
}

/// Conversa aberta: marca as recebidas como lidas.
#[tauri::command]
pub async fn msg_set_open(app: AppHandle, id: i64) -> Result<(), String> {
    blocking!(app, {
        for m in list_messages(&app, id)? {
            if !m["local"].as_bool().unwrap_or(true) && !m["read"].as_bool().unwrap_or(true) {
                let _ = call(&app, "POST", &format!("/messages/{id}/read"), Some(serde_json::json!({ "messageId": m["id"] })));
            }
        }
        Ok(())
    })
}

#[tauri::command]
pub async fn msg_send(app: AppHandle, id: i64, text: String) -> Result<(), String> {
    blocking!(app, {
        json(&app, "POST", &format!("/messages/{id}"), Some(serde_json::json!({ "text": text })))?;
        Ok(())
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
