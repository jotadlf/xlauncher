//! Biblioteca: livros ZIM (Kiwix) no PC.
//!
//! O leitor de ZIM é o kiwix-serve oficial (GPLv3), levado no pacote como
//! `estoa-kiwix` e rodando só em 127.0.0.1. Na frente dele fica um servidor
//! pequeno do Estoa que põe o mesmo script do celular em cada página
//! (título, voltar e links externos), com as URLs no formato do Android:
//! http://127.0.0.1:8387/<livro>/<caminho>.
//!
//! Mesma interface do plugin Android (src/native/library.ts).

use crate::settings::Settings;
use serde::{Deserialize, Serialize};
use std::{
    collections::HashMap,
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        Arc, Mutex,
    },
    thread,
    time::Duration,
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

const KIWIX_PORT: u16 = 8386;
const FRONT_PORT: u16 = 8387;
const CATALOG: &str = "https://library.kiwix.org/";

#[derive(Clone, Serialize)]
pub struct DownloadItem {
    id: u32,
    title: String,
    #[serde(rename = "fileName")]
    file_name: String,
    status: String, // pending | running | done | failed
    done: u64,
    total: u64,
}

#[derive(Default)]
pub struct LibState {
    server: Mutex<Option<(Child, Vec<PathBuf>)>>,
    front: AtomicBool,
    downloads: Mutex<Vec<DownloadItem>>,
    cancels: Mutex<HashMap<u32, Arc<AtomicBool>>>,
}

fn app_dir(app: &AppHandle) -> PathBuf {
    let d = app.path().app_data_dir().expect("pasta de dados").join("zim");
    let _ = fs::create_dir_all(&d);
    d
}

fn binary() -> Option<PathBuf> {
    let p = std::env::current_exe().ok()?.parent()?.join("estoa-kiwix");
    p.is_file().then_some(p)
}

fn is_zim(p: &Path) -> bool {
    p.extension().map(|e| e.eq_ignore_ascii_case("zim")).unwrap_or(false) && p.is_file()
}

fn scan(dir: &Path, depth: u32, out: &mut Vec<PathBuf>) {
    let Ok(rd) = fs::read_dir(dir) else { return };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() && depth > 0 {
            if !p.file_name().map(|n| n.to_string_lossy().starts_with('.')).unwrap_or(true) {
                scan(&p, depth - 1, out);
            }
        } else if is_zim(&p) {
            out.push(p);
        }
    }
}

/// Todos os ZIM: pasta do app + pastas e arquivos escolhidos.
fn all_files(app: &AppHandle) -> Vec<(PathBuf, &'static str, String)> {
    let mut out: Vec<(PathBuf, &'static str, String)> = Vec::new();
    let mut v = Vec::new();
    scan(&app_dir(app), 1, &mut v);
    out.extend(v.into_iter().map(|p| (p, "app", "Estoa".to_string())));
    for key in Settings::load(app).lib_sources {
        if let Some(dir) = key.strip_prefix("tree:") {
            let mut v = Vec::new();
            scan(Path::new(dir), 3, &mut v);
            let label = label(&key);
            out.extend(v.into_iter().map(|p| (p, "folder", label.clone())));
        } else if let Some(f) = key.strip_prefix("file:") {
            let p = PathBuf::from(f);
            if is_zim(&p) {
                out.push((p, "file", label(&key)));
            }
        }
    }
    let mut seen = std::collections::HashSet::new();
    out.retain(|(p, _, _)| seen.insert(fs::canonicalize(p).unwrap_or(p.clone())));
    out
}

fn label(key: &str) -> String {
    let p = key.split_once(':').map(|x| x.1).unwrap_or(key);
    Path::new(p).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_else(|| p.to_string())
}

fn agent() -> ureq::Agent {
    ureq::AgentBuilder::new().timeout(Duration::from_secs(20)).redirects(0).try_proxy_from_env(false).build()
}

fn kiwix(path: &str) -> Result<(u16, String, Option<String>), String> {
    match agent().get(&format!("http://127.0.0.1:{KIWIX_PORT}{path}")).call() {
        Ok(r) => {
            let loc = r.header("Location").map(String::from);
            Ok((r.status(), r.into_string().unwrap_or_default(), loc))
        }
        Err(ureq::Error::Status(c, r)) => Ok((c, r.into_string().unwrap_or_default(), None)),
        Err(e) => Err(format!("O leitor de livros não respondeu: {e}")),
    }
}

/// Garante o kiwix-serve com a lista de arquivos atual (reinicia se mudou).
fn ensure(app: &AppHandle) -> Result<Vec<(PathBuf, &'static str, String)>, String> {
    ensure_front(app);
    let files = all_files(app);
    let paths: Vec<PathBuf> = files.iter().map(|f| f.0.clone()).collect();
    let st = app.state::<LibState>();
    let mut g = st.server.lock().unwrap();
    let same = match g.as_mut() {
        Some((c, list)) => matches!(c.try_wait(), Ok(None)) && *list == paths,
        None => false,
    };
    if same {
        return Ok(files);
    }
    if let Some((mut c, _)) = g.take() {
        let _ = c.kill();
        let _ = c.wait();
    }
    if paths.is_empty() {
        return Ok(files);
    }
    let bin = binary().ok_or("Este pacote veio sem o leitor de livros. Instale a versão mais nova do Estoa.")?;
    let child = Command::new(bin)
        .arg("--address=127.0.0.1")
        .arg(format!("--port={KIWIX_PORT}"))
        .args(&paths)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("Não consegui abrir o leitor de livros: {e}"))?;
    *g = Some((child, paths));
    drop(g);
    for _ in 0..50 {
        if kiwix("/catalog/v2/root.xml").map(|r| r.0 == 200).unwrap_or(false) {
            break;
        }
        thread::sleep(Duration::from_millis(100));
    }
    Ok(files)
}

pub fn stop(app: &AppHandle) {
    if let Some((mut c, _)) = app.state::<LibState>().server.lock().unwrap().take() {
        let _ = c.kill();
        let _ = c.wait();
    }
}

// ---------- servidor da frente (mesmas URLs e script do celular) ----------

const HELPER: &str = "(function(){if(window.top===window)return;var P=window.parent;\
function send(o){o.estoa=1;try{P.postMessage(o,'*')}catch(e){}}\
send({type:'page',title:document.title,url:location.href});\
document.addEventListener('click',function(e){var t=e.target;var a=t&&t.closest?t.closest('a[href]'):null;if(!a)return;\
var u;try{u=new URL(a.getAttribute('href'),location.href)}catch(_){return}\
if(u.origin!==location.origin){if(/^(https?|mailto|tel|geo):$/.test(u.protocol)){e.preventDefault();send({type:'external',href:u.href})}}\
else if(a.target&&a.target!=='_self'){e.preventDefault();location.href=u.href}},true);\
window.addEventListener('message',function(e){if(e.source!==P)return;var d=e.data||{};\
if(d.estoaCmd==='back')history.back();if(d.estoaCmd==='forward')history.forward();\
if(d.estoaCmd==='find'&&window.find)window.find(d.text||'');});\
})();";

fn ensure_front(_app: &AppHandle) {
    let st = _app.state::<LibState>();
    if st.front.swap(true, Ordering::SeqCst) {
        return;
    }
    let Ok(server) = tiny_http::Server::http(("127.0.0.1", FRONT_PORT)) else {
        st.front.store(false, Ordering::SeqCst);
        return;
    };
    thread::spawn(move || {
        for req in server.incoming_requests() {
            thread::spawn(move || front(req));
        }
    });
}

fn header(name: &str, value: &str) -> tiny_http::Header {
    tiny_http::Header::from_bytes(name.as_bytes(), value.as_bytes()).unwrap()
}

fn front(req: tiny_http::Request) {
    let url = req.url().to_string();
    if url == "/_estoa/helper.js" {
        let r = tiny_http::Response::from_string(HELPER).with_header(header("Content-Type", "application/javascript; charset=utf-8"));
        let _ = req.respond(r);
        return;
    }
    if !url.starts_with('/') || url.contains("..") {
        let _ = req.respond(tiny_http::Response::empty(400));
        return;
    }
    let res = agent().get(&format!("http://127.0.0.1:{KIWIX_PORT}/content{url}")).call();
    let r = match res {
        Ok(r) => r,
        Err(ureq::Error::Status(_, r)) => r,
        Err(_) => {
            let _ = req.respond(page(502, "<h1>Leitor de livros fora do ar</h1><p>Volte para a Biblioteca e abra de novo.</p>"));
            return;
        }
    };
    let status = r.status();
    if let Some(loc) = r.header("Location") {
        let loc = loc.strip_prefix("/content").unwrap_or(loc).to_string();
        let _ = req.respond(tiny_http::Response::empty(status).with_header(header("Location", &loc)));
        return;
    }
    if status == 404 {
        let _ = req.respond(page(404, "<h1>Página não encontrada</h1>"));
        return;
    }
    let ctype = r.header("Content-Type").unwrap_or("application/octet-stream").to_string();
    if ctype.starts_with("text/html") {
        let body = r.into_string().unwrap_or_default();
        let tag = "<script src=\"/_estoa/helper.js\"></script>";
        let body = match body.to_lowercase().rfind("</body>") {
            Some(i) => format!("{}{}{}", &body[..i], tag, &body[i..]),
            None => body + tag,
        };
        let _ = req.respond(
            tiny_http::Response::from_string(body)
                .with_status_code(status)
                .with_header(header("Content-Type", &ctype)),
        );
        return;
    }
    let len = r.header("Content-Length").and_then(|v| v.parse::<usize>().ok());
    let resp = tiny_http::Response::new(
        tiny_http::StatusCode(status),
        vec![header("Content-Type", &ctype), header("Cache-Control", "max-age=3600")],
        r.into_reader(),
        len,
        None,
    );
    let _ = req.respond(resp);
}

fn page(code: u16, body: &str) -> tiny_http::Response<std::io::Cursor<Vec<u8>>> {
    let html = format!(
        "<!doctype html><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width\">\
<style>body{{font-family:system-ui,sans-serif;background:#0b0b0e;color:#f2f3f5;padding:32px;line-height:1.5}}h1{{font-size:20px}}</style>\
{body}<script src=\"/_estoa/helper.js\"></script>"
    );
    tiny_http::Response::from_string(html)
        .with_status_code(code)
        .with_header(header("Content-Type", "text/html; charset=utf-8"))
}

// ---------- comandos (mesma interface do plugin Android) ----------

fn child_text(n: roxmltree::Node, tag: &str) -> String {
    n.children()
        .find(|c| c.is_element() && c.tag_name().name() == tag)
        .and_then(|c| c.text())
        .unwrap_or("")
        .trim()
        .to_string()
}

fn nested_name(n: roxmltree::Node, tag: &str) -> String {
    n.children()
        .find(|c| c.is_element() && c.tag_name().name() == tag)
        .map(|c| child_text(c, "name"))
        .unwrap_or_default()
}

#[tauri::command]
pub async fn library_list(app: AppHandle) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let files = ensure(&app)?;
        let mut books = Vec::new();
        if !files.is_empty() {
            let (_, xml, _) = kiwix("/catalog/v2/entries?count=-1")?;
            let doc = roxmltree::Document::parse(&xml).map_err(|e| e.to_string())?;
            let by_stem: HashMap<String, &(PathBuf, &'static str, String)> = files
                .iter()
                .map(|f| (f.0.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default(), f))
                .collect();
            for e in doc.descendants().filter(|n| n.has_tag_name("entry")) {
                let mut id = String::new();
                let mut favicon = None;
                for l in e.children().filter(|c| c.has_tag_name("link")) {
                    let href = l.attribute("href").unwrap_or("");
                    if let Some(rest) = href.strip_prefix("/content/") {
                        id = rest.trim_end_matches('/').to_string();
                    } else if l.attribute("rel").unwrap_or("").contains("image/thumbnail") {
                        favicon = Some(format!("http://127.0.0.1:{KIWIX_PORT}{href}"));
                    }
                }
                if id.is_empty() {
                    continue;
                }
                let f = by_stem.get(&id);
                let tags = child_text(e, "tags");
                let title = child_text(e, "title");
                let file_name = f.map(|x| x.0.file_name().unwrap_or_default().to_string_lossy().to_string()).unwrap_or_else(|| format!("{id}.zim"));
                let size = f.and_then(|x| fs::metadata(&x.0).ok()).map(|m| m.len()).unwrap_or(0);
                books.push(serde_json::json!({
                    "id": id,
                    "title": if title.is_empty() { file_name.clone() } else { title },
                    "description": child_text(e, "summary"),
                    "language": child_text(e, "language"),
                    "name": child_text(e, "name"),
                    "flavour": child_text(e, "flavour"),
                    "category": child_text(e, "category"),
                    "tags": tags,
                    "creator": nested_name(e, "author"),
                    "publisher": nested_name(e, "publisher"),
                    "date": child_text(e, "issued").get(..10).unwrap_or("").to_string(),
                    "fileName": file_name,
                    "articles": child_text(e, "articleCount").parse::<u64>().unwrap_or(0),
                    "media": child_text(e, "mediaCount").parse::<u64>().unwrap_or(0),
                    "size": size,
                    "fulltext": tags.contains("_ftindex:yes"),
                    "favicon": favicon,
                    "source": f.map(|x| x.1).unwrap_or("file"),
                    "sourceLabel": f.map(|x| x.2.clone()).unwrap_or_default(),
                    "deletable": f.map(|x| x.1 == "app").unwrap_or(false),
                }));
            }
        }
        Ok(serde_json::json!({ "books": books, "origin": format!("http://127.0.0.1:{FRONT_PORT}") }))
    })
    .await
    .map_err(|e| e.to_string())?
}

fn free_space(p: &Path) -> u64 {
    use std::os::unix::ffi::OsStrExt;
    let c = std::ffi::CString::new(p.as_os_str().as_bytes()).unwrap_or_default();
    let mut s: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c.as_ptr(), &mut s) } == 0 {
        s.f_bavail as u64 * s.f_frsize as u64
    } else {
        0
    }
}

#[tauri::command]
pub fn library_sources(app: AppHandle) -> serde_json::Value {
    let dir = app_dir(&app);
    let sources: Vec<_> = Settings::load(&app)
        .lib_sources
        .iter()
        .map(|k| serde_json::json!({ "key": k, "type": if k.starts_with("tree:") { "folder" } else { "file" }, "label": label(k) }))
        .collect();
    serde_json::json!({ "sources": sources, "appDir": dir.display().to_string(), "free": free_space(&dir) })
}

fn add_source(app: &AppHandle, key: String) -> bool {
    let mut s = Settings::load(app);
    if s.lib_sources.contains(&key) {
        return false;
    }
    s.lib_sources.push(key);
    s.save(app);
    true
}

#[tauri::command]
pub async fn library_add_folder(app: AppHandle) -> serde_json::Value {
    let picked = app.dialog().file().set_title("Pasta com arquivos .zim").blocking_pick_folder();
    let added = picked.and_then(|p| p.into_path().ok()).map(|p| add_source(&app, format!("tree:{}", p.display()))).unwrap_or(false);
    serde_json::json!({ "added": added })
}

#[tauri::command]
pub async fn library_add_file(app: AppHandle) -> serde_json::Value {
    let picked = app.dialog().file().set_title("Arquivo .zim").add_filter("Livro ZIM", &["zim"]).blocking_pick_file();
    let added = picked.and_then(|p| p.into_path().ok()).map(|p| add_source(&app, format!("file:{}", p.display()))).unwrap_or(false);
    serde_json::json!({ "added": added })
}

#[tauri::command]
pub fn library_remove_source(app: AppHandle, key: String) {
    let mut s = Settings::load(&app);
    s.lib_sources.retain(|k| *k != key);
    s.save(&app);
}

#[tauri::command]
pub async fn library_delete_book(app: AppHandle, id: String) -> serde_json::Value {
    let f = app_dir(&app).join(format!("{id}.zim"));
    let ok = !id.contains('/') && f.is_file() && {
        stop(&app);
        fs::remove_file(&f).is_ok()
    };
    serde_json::json!({ "deleted": ok })
}

fn enc(s: &str) -> String {
    s.bytes()
        .map(|b| match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => (b as char).to_string(),
            _ => format!("%{b:02X}"),
        })
        .collect()
}

#[derive(Deserialize)]
struct Suggestion {
    value: String,
    kind: String,
    path: Option<String>,
}

#[tauri::command]
pub async fn library_suggest(app: AppHandle, id: String, text: String, limit: Option<u32>) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        ensure(&app)?;
        let (_, body, _) = kiwix(&format!("/suggest?content={}&term={}&count={}", enc(&id), enc(&text), limit.unwrap_or(10)))?;
        let list: Vec<Suggestion> = serde_json::from_str(&body).unwrap_or_default();
        let results: Vec<_> = list
            .into_iter()
            .filter(|s| s.kind == "path" && s.path.is_some())
            .map(|s| serde_json::json!({ "title": s.value, "path": s.path }))
            .collect();
        Ok(serde_json::json!({ "results": results }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn library_search(app: AppHandle, id: String, text: String, start: Option<u32>, count: Option<u32>) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        ensure(&app)?;
        let (code, xml, _) = kiwix(&format!(
            "/search?content={}&pattern={}&format=xml&start={}&pageLength={}",
            enc(&id),
            enc(&text),
            start.unwrap_or(0) + 1,
            count.unwrap_or(25)
        ))?;
        if code != 200 {
            return Ok(serde_json::json!({ "total": 0, "results": [] }));
        }
        let doc = roxmltree::Document::parse(&xml).map_err(|e| e.to_string())?;
        let total = doc
            .descendants()
            .find(|n| n.tag_name().name() == "totalResults")
            .and_then(|n| n.text())
            .and_then(|t| t.trim().parse::<u64>().ok())
            .unwrap_or(0);
        let prefix = format!("/content/{id}/");
        let results: Vec<_> = doc
            .descendants()
            .filter(|n| n.has_tag_name("item"))
            .map(|i| {
                let link = child_text(i, "link");
                serde_json::json!({
                    "title": child_text(i, "title"),
                    "path": link.strip_prefix(&prefix).unwrap_or(&link),
                    "snippet": child_text(i, "description"),
                })
            })
            .collect();
        Ok(serde_json::json!({ "total": total, "results": results }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn library_random(app: AppHandle, id: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        ensure(&app)?;
        let (_, _, loc) = kiwix(&format!("/random?content={}", enc(&id)))?;
        let prefix = format!("/content/{id}/");
        let path = loc.as_deref().and_then(|l| l.strip_prefix(&prefix)).unwrap_or("").to_string();
        Ok(serde_json::json!({ "path": path }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn library_catalog(query: String) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let r = ureq::AgentBuilder::new()
            .timeout(Duration::from_secs(60))
            .try_proxy_from_env(true)
            .build()
            .get(&format!("{CATALOG}catalog/v2/entries?{query}"))
            .call()
            .map_err(|e| format!("Sem acesso ao catálogo do Kiwix: {e}"))?;
        let xml = r.into_string().map_err(|e| e.to_string())?;
        Ok(serde_json::json!({ "xml": xml, "base": CATALOG }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn library_download(app: AppHandle, st: State<LibState>, url: String, title: String) -> Result<serde_json::Value, String> {
    if !url.starts_with("https://") {
        return Err("endereço inválido".into());
    }
    let file_name = url.rsplit('/').next().unwrap_or("livro.zim").to_string();
    if !file_name.ends_with(".zim") || file_name.contains("..") {
        return Err("arquivo inválido".into());
    }
    let id = {
        let mut d = st.downloads.lock().unwrap();
        let id = d.iter().map(|x| x.id).max().unwrap_or(0) + 1;
        d.push(DownloadItem { id, title, file_name: file_name.clone(), status: "pending".into(), done: 0, total: 0 });
        id
    };
    let cancel = Arc::new(AtomicBool::new(false));
    st.cancels.lock().unwrap().insert(id, cancel.clone());
    let app2 = app.clone();
    thread::spawn(move || {
        let st = app2.state::<LibState>();
        let set = |status: &str, done: u64, total: u64| {
            if let Some(x) = st.downloads.lock().unwrap().iter_mut().find(|x| x.id == id) {
                x.status = status.into();
                x.done = done;
                x.total = total;
            }
        };
        let dest = app_dir(&app2).join(&file_name);
        let part = dest.with_extension("zim.part");
        let res = (|| -> Result<(), String> {
            let r = ureq::AgentBuilder::new()
                .timeout_connect(Duration::from_secs(30))
                .try_proxy_from_env(true)
                .build()
                .get(&url)
                .call()
                .map_err(|e| e.to_string())?;
            let total: u64 = r.header("Content-Length").and_then(|v| v.parse().ok()).unwrap_or(0);
            let mut rd = r.into_reader();
            let mut out = fs::File::create(&part).map_err(|e| e.to_string())?;
            let mut buf = vec![0u8; 512 * 1024];
            let mut done = 0u64;
            let mut last = 0u64;
            set("running", 0, total);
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
                if done - last > 2_000_000 {
                    last = done;
                    set("running", done, total);
                }
            }
            out.sync_all().map_err(|e| e.to_string())?;
            if total > 0 && done != total {
                return Err("download incompleto".into());
            }
            fs::rename(&part, &dest).map_err(|e| e.to_string())?;
            set("done", done, done);
            Ok(())
        })();
        if let Err(e) = res {
            let _ = fs::remove_file(&part);
            if e == "cancelado" {
                st.downloads.lock().unwrap().retain(|x| x.id != id);
            } else {
                set("failed", 0, 0);
            }
        }
        st.cancels.lock().unwrap().remove(&id);
    });
    Ok(serde_json::json!({ "id": id }))
}

#[tauri::command]
pub fn library_downloads(st: State<LibState>) -> serde_json::Value {
    serde_json::json!({ "items": st.downloads.lock().unwrap().clone() })
}

#[tauri::command]
pub fn library_cancel_download(st: State<LibState>, id: u32) {
    if let Some(c) = st.cancels.lock().unwrap().get(&id) {
        c.store(true, Ordering::SeqCst);
    }
}
