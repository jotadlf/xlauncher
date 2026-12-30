//! Mensagens: núcleo do Briar no PC (briar-headless, GPLv3), com Tor.
//!
//! O pacote leva `estoa-briar-pc.tar.gz` (o núcleo e um Java mínimo).
//! Na primeira vez ele é extraído em ~/.local/share/com.atx.estoa/briar-runtime.
//! A conta, as chaves e as conversas ficam em ~/.local/share/com.atx.estoa/briar,
//! criptografadas pela senha. A API do núcleo escuta só em 127.0.0.1:7010.
//!
//! Mesma interface do plugin Android (src/native/messages.ts). As conversas,
//! grupos, foto de perfil, apagar/editar e a localização recebida rodam dentro
//! do núcleo (pc/briar-estoa/EstoaEngine.java, a mesma lógica do Android), pela
//! rota /v1/estoa/call. Aqui fica o que é do PC: ligar o núcleo, a senha do
//! Estoa (regra, tentativas limitadas, trava a cada 24 h) e o pânico.
//!
//! Nada das conversas vai para o disco fora do banco cifrado: o registro do
//! núcleo só guarda avisos e é apagado ao trancar e no pânico.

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
    /// Quando a senha foi aceita (relógio que não volta para trás)
    unlocked: Mutex<Option<std::time::Instant>>,
}

/// Pedido dele: a senha é pedida de novo a cada 24 h (e sempre que o Estoa reabre).
const RELOCK: Duration = Duration::from_secs(24 * 3600);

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

/// O Java mínimo e o núcleo (extraídos do pacote na primeira vez). Também usado pelas rotas.
pub fn runtime(app: &AppHandle) -> Result<(PathBuf, PathBuf), String> {
    ensure_runtime(app)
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

fn ready(app: &AppHandle) -> bool {
    call(app, "GET", "/contacts/add/link", None).map(|r| r.0 == 200).unwrap_or(false)
}

// ---------- TPM (chave das Mensagens presa a este PC) ----------

/// Pasta onde o núcleo guarda a chave HMAC presa ao TPM (só serve neste TPM).
fn tpm_dir(app: &AppHandle) -> PathBuf {
    data_dir(app).join("key").join("tpm")
}

fn tpm_tools() -> bool {
    ["/usr/bin/tpm2_hmac", "/usr/local/bin/tpm2_hmac", "/bin/tpm2_hmac"].iter().any(|p| std::path::Path::new(p).exists())
}

/// "on" (conta presa ao TPM), "available", "no_tools", "no_access" ou "absent".
fn tpm_state(app: &AppHandle) -> &'static str {
    if tpm_dir(app).join("k.pub").exists() {
        return "on";
    }
    tpm_hw()
}

fn tpm_hw() -> &'static str {
    // Teste com TPM simulado (só na versão de desenvolvimento)
    #[cfg(debug_assertions)]
    if std::env::var_os("TPM2TOOLS_TCTI").is_some() {
        return if tpm_tools() { "available" } else { "no_tools" };
    }
    let dev = std::path::Path::new("/dev/tpmrm0");
    if !dev.exists() {
        return "absent";
    }
    if !tpm_tools() {
        return "no_tools";
    }
    if fs::OpenOptions::new().read(true).write(true).open(dev).is_err() {
        return "no_access";
    }
    "available"
}

const TPM_DOWN: &str = "As Mensagens estão presas ao TPM deste PC e ele não respondeu. Confira se o TPM continua ligado na BIOS e se o tpm2-tools está instalado.";

/// Liga o núcleo e responde às perguntas dele (apelido e senha) pela entrada padrão.
fn spawn(app: &AppHandle, answers: String) -> Result<(), String> {
    let st = app.state::<MsgState>();
    if alive(&st) {
        return Ok(());
    }
    let (java, jar) = ensure_runtime(app)?;
    let dir = data_dir(app);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    // Versões 0.5 guardavam a última posição recebida fora do banco: agora fica dentro
    let _ = fs::remove_file(base(app).join("localizacoes.json"));
    let mut cfg = Settings::load(app);
    if cfg.msg_name.is_some() {
        cfg.msg_name = None; // o apelido não fica mais fora do banco
        cfg.save(app);
    }
    let log = log_file(app);
    // Registro novo a cada abertura, só com avisos (sem -v): nada das conversas
    let out = fs::OpenOptions::new().create(true).write(true).truncate(true).open(&log).map_err(|e| e.to_string())?;
    let err = out.try_clone().map_err(|e| e.to_string())?;
    // Chave presa ao TPM: só quando ele pediu e o TPM responde (conta já presa liga sozinha)
    let tpm = Settings::load(app).msg_tpm && tpm_hw() == "available";
    let mut child = Command::new(java)
        .env("ESTOA_TPM", if tpm { "1" } else { "0" })
        .arg("-Xmx512m")
        .arg("-jar")
        .arg(jar)
        .arg(format!("--port={PORT}"))
        .arg(format!("--data-dir={}", dir.display()))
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
            let e = if tail.contains("TPM indispon") {
                TPM_DOWN.to_string()
            } else if tail.contains("Password invalid") {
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
    let st = app.state::<MsgState>();
    if let Some(mut c) = st.child.lock().unwrap().take() {
        // Pede para o núcleo fechar direito (grava e fecha o banco); se não fechar, mata
        let _ = c.kill();
        let _ = c.wait();
    }
    *st.unlocked.lock().unwrap() = None;
    // O registro só serve enquanto está aberto
    let _ = fs::remove_file(log_file(app));
}

fn log_tail(app: &AppHandle, n: u64) -> String {
    let Ok(mut f) = fs::File::open(log_file(app)) else { return String::new() };
    let len = f.metadata().map(|m| m.len()).unwrap_or(0);
    let _ = f.seek(SeekFrom::Start(len.saturating_sub(n)));
    let mut s = String::new();
    let _ = f.read_to_string(&mut s);
    s
}

// ---------- senha do Estoa ----------

/// Regra dele (igual ao Android, EstoaRules.passwordProblem): 6 ou mais, com
/// 2 números, 2 letras e 2 caracteres especiais.
fn password_problem(pw: &str) -> Option<&'static str> {
    if pw.chars().count() < 6 {
        return Some("A senha precisa de 6 caracteres ou mais");
    }
    let (mut d, mut l, mut x) = (0, 0, 0);
    for c in pw.chars() {
        if c.is_numeric() {
            d += 1;
        } else if c.is_alphabetic() {
            l += 1;
        } else if !c.is_whitespace() && !c.is_control() {
            x += 1;
        }
    }
    if d < 2 || l < 2 || x < 2 {
        return Some("A senha precisa de pelo menos 2 números, 2 letras e 2 caracteres especiais (como ! @ # $)");
    }
    None
}

/// Nome sem caracteres de controle e de direção, até 50 bytes (como o Briar).
fn clean_name(s: &str) -> String {
    let mut out = String::new();
    for c in s.chars() {
        let bad = c.is_control() || matches!(c as u32, 0x200B..=0x200F | 0x202A..=0x202E | 0x2066..=0x2069 | 0xFEFF);
        let add = if bad { ' ' } else { c };
        if out.len() + add.len_utf8() > 50 {
            break;
        }
        out.push(add);
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Espera depois de errar a senha (igual ao Android): 3 erros livres, depois 30 s dobrando até 1 h.
fn lockout_ms(fails: u32) -> u64 {
    if fails < 3 {
        return 0;
    }
    (30_000u64 << (fails - 3).min(7)).min(3_600_000)
}

fn lock_file(app: &AppHandle) -> PathBuf {
    base(app).join("bloqueio.json")
}

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

fn lock_state(app: &AppHandle) -> (u32, u64) {
    let v: serde_json::Value = fs::read_to_string(lock_file(app)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
    (v["fails"].as_u64().unwrap_or(0) as u32, v["at"].as_u64().unwrap_or(0))
}

/// Quanto falta (ms) para poder tentar a senha de novo.
fn wait_ms(app: &AppHandle) -> u64 {
    let (fails, at) = lock_state(app);
    let need = lockout_ms(fails);
    let now = now_ms();
    // Relógio voltado para trás não encurta a espera
    if now < at {
        return need;
    }
    (at + need).saturating_sub(now)
}

fn wait_text(ms: u64) -> String {
    let s = ms.div_ceil(1000);
    if s < 60 {
        return format!("{s} s");
    }
    let m = s.div_ceil(60);
    if m < 60 { format!("{m} min") } else { "1 h".into() }
}

fn relock_if_due(app: &AppHandle) {
    let st = app.state::<MsgState>();
    let due = st.unlocked.lock().unwrap().map(|t| t.elapsed() >= RELOCK).unwrap_or(false);
    if due {
        stop(app);
    }
}

// ---------- comandos ----------

macro_rules! blocking {
    ($app:ident, $body:block) => {
        tauri::async_runtime::spawn_blocking(move || $body).await.map_err(|e| e.to_string())?
    };
}

/// Chamada às Mensagens do Estoa dentro do núcleo.
fn engine(app: &AppHandle, m: &str, a: serde_json::Value) -> Result<serde_json::Value, String> {
    let (code, text) = call(app, "POST", "/estoa/call", Some(serde_json::json!({ "m": m, "a": a })))?;
    if code == 400 {
        let t = text.trim();
        return Err(if t.is_empty() || t.len() > 200 { "Não deu certo agora. Tente de novo.".into() } else { t.to_string() });
    }
    if code >= 400 {
        return Err(format!("Erro {code}"));
    }
    Ok(serde_json::from_str(&text).unwrap_or(serde_json::Value::Null))
}

#[tauri::command]
pub async fn msg_call(app: AppHandle, method: String, args: Option<serde_json::Value>) -> Result<serde_json::Value, String> {
    blocking!(app, { engine(&app, &method, args.unwrap_or_else(|| serde_json::json!({}))) })
}

#[tauri::command]
pub async fn msg_status(app: AppHandle) -> Result<serde_json::Value, String> {
    blocking!(app, {
        relock_if_due(&app);
        let st = app.state::<MsgState>();
        let mut o = serde_json::json!({});
        let w = wait_ms(&app);
        if w > 0 {
            o["waitMs"] = w.into();
        }
        o["tpm"] = tpm_state(&app).into();
        o["tpmWanted"] = Settings::load(&app).msg_tpm.into();
        if !alive(&st) {
            o["state"] = if account_exists(&app) { "locked" } else { "no_account" }.into();
            if let Some(e) = st.error.lock().unwrap().clone() {
                o["error"] = e.into();
            }
            return Ok(o);
        }
        if !ready(&app) {
            o["state"] = "starting".into();
            return Ok(o);
        }
        let net = engine(&app, "net", serde_json::json!({})).unwrap_or_default();
        o["state"] = "running".into();
        o["tor"] = net["tor"].clone();
        o["wifi"] = net["wifi"].clone();
        Ok(o)
    })
}

#[tauri::command]
pub async fn msg_create_account(app: AppHandle, name: String, password: String) -> Result<(), String> {
    blocking!(app, {
        if account_exists(&app) {
            return Err("Perfil já existe.".into());
        }
        if let Some(p) = password_problem(&password) {
            return Err(p.into());
        }
        let name = clean_name(&name);
        if name.is_empty() {
            return Err("Escreva um nome.".into());
        }
        if password.contains('\n') || password.contains('\r') {
            return Err("Senha inválida.".into());
        }
        spawn(&app, format!("{name}\n{password}\n{password}\n"))?;
        wait_start(&app)?;
        *app.state::<MsgState>().unlocked.lock().unwrap() = Some(std::time::Instant::now());
        Ok(())
    })
}

#[tauri::command]
pub async fn msg_sign_in(app: AppHandle, password: String) -> Result<(), String> {
    blocking!(app, {
        let w = wait_ms(&app);
        if w > 0 {
            return Err(format!("Muitas tentativas. Espere {} e tente de novo.", wait_text(w)));
        }
        if password.contains('\n') || password.contains('\r') {
            return Err("Senha errada.".into());
        }
        // Conta presa ao TPM e o TPM sumiu: não é senha errada, não conta tentativa
        if tpm_state(&app) == "on" && tpm_hw() != "available" {
            return Err(TPM_DOWN.into());
        }
        spawn(&app, format!("{password}\n"))?;
        match wait_start(&app) {
            Ok(()) => {
                let _ = fs::remove_file(lock_file(&app));
                *app.state::<MsgState>().unlocked.lock().unwrap() = Some(std::time::Instant::now());
                Ok(())
            }
            Err(e) if e == "Senha errada." => {
                let (fails, _) = lock_state(&app);
                let fails = fails + 1;
                let _ = fs::write(lock_file(&app), serde_json::json!({ "fails": fails, "at": now_ms() }).to_string());
                *app.state::<MsgState>().error.lock().unwrap() = None;
                let next = lockout_ms(fails);
                Err(if next > 0 { format!("Senha errada. Próxima tentativa em {}.", wait_text(next)) } else { e })
            }
            Err(e) => Err(e),
        }
    })
}

/// Liga a chave presa ao TPM. Sem volta: vale na próxima vez que a senha for digitada,
/// por isso tranca agora (quem já tem conta digita a senha e a chave passa para o TPM).
#[tauri::command]
pub async fn msg_tpm_enable(app: AppHandle) -> Result<(), String> {
    blocking!(app, {
        match tpm_state(&app) {
            "on" => return Ok(()),
            "available" => {}
            "no_tools" => return Err("Falta o tpm2-tools. No terminal: sudo apt install tpm2-tools".into()),
            "no_access" => return Err("Seu usuário não tem acesso ao TPM. No terminal: sudo usermod -aG tss $USER e depois saia e entre de novo no Linux.".into()),
            _ => return Err("Este PC não mostra um TPM ligado. Na BIOS, procure Intel PTT (ou fTPM na AMD) e ligue.".into()),
        }
        let mut cfg = Settings::load(&app);
        cfg.msg_tpm = true;
        cfg.save(&app);
        if account_exists(&app) {
            stop(&app);
        }
        Ok(())
    })
}

#[tauri::command]
pub async fn msg_shutdown(app: AppHandle) -> Result<(), String> {
    blocking!(app, {
        stop(&app);
        Ok(())
    })
}

/// Sobrescreve com zeros e apaga (o que ainda estiver no disco fica ilegível sem a chave).
fn shred(p: &std::path::Path) {
    if let Ok(m) = fs::metadata(p) {
        if m.is_file() {
            if let Ok(mut f) = fs::OpenOptions::new().write(true).open(p) {
                let zeros = vec![0u8; 64 * 1024];
                let mut left = m.len();
                while left > 0 {
                    let n = left.min(zeros.len() as u64) as usize;
                    if f.write_all(&zeros[..n]).is_err() {
                        break;
                    }
                    left -= n as u64;
                }
                let _ = f.sync_all();
            }
            let _ = fs::remove_file(p);
        } else if m.is_dir() {
            if let Ok(rd) = fs::read_dir(p) {
                for e in rd.flatten() {
                    shred(&e.path());
                }
            }
            let _ = fs::remove_dir(p);
        }
    }
}

/// Pânico no PC: apaga só as Mensagens (decisão dele). Primeiro a chave do banco
/// (sem ela o banco não abre nem com a senha), depois o banco e o resto.
/// Arquivos, Biblioteca, Mapas e Estoque continuam.
#[tauri::command]
pub async fn msg_panic(app: AppHandle, confirm: String) -> Result<(), String> {
    if confirm.trim() != "APAGAR" {
        return Err("Escreva APAGAR para confirmar".into());
    }
    blocking!(app, {
        stop(&app);
        let dir = data_dir(&app);
        shred(&dir.join("key"));
        shred(&dir);
        for f in ["briar.log", "localizacoes.json", "bloqueio.json"] {
            shred(&base(&app).join(f));
        }
        let mut s = Settings::load(&app);
        s.msg_name = None;
        s.save(&app);
        Ok(())
    })
}

/// Limite do Briar por imagem (MediaConstants.MAX_IMAGE_SIZE).
const MAX_IMAGE: usize = 32 * 1024 - 100;

/// Reduz como o Android: começa em 1000 px e baixa qualidade e tamanho até
/// caber em ~32 KB. Gravar de novo em JPEG tira os metadados (GPS, aparelho, data).
/// square: recorta o centro em quadrado e começa em 512 px (foto de perfil, igual ao Android).
fn compress(path: &std::path::Path, square: bool) -> Result<Vec<u8>, String> {
    use image::ImageReader;
    let meta = fs::metadata(path).map_err(|e| e.to_string())?;
    if meta.len() > 60 * 1024 * 1024 {
        return Err("Imagem grande demais.".into());
    }
    let reader = ImageReader::open(path).and_then(|r| r.with_guessed_format()).map_err(|_| "Não deu para abrir a imagem".to_string())?;
    compress_reader(reader, square)
}

/// Mesmo que compress, para a foto da webcam (fica só na memória, nunca no disco).
fn compress_bytes(bytes: &[u8], square: bool) -> Result<Vec<u8>, String> {
    use image::ImageReader;
    if bytes.len() > 20 * 1024 * 1024 {
        return Err("Imagem grande demais.".into());
    }
    let reader = ImageReader::new(std::io::Cursor::new(bytes)).with_guessed_format().map_err(|_| "Não deu para abrir a imagem".to_string())?;
    compress_reader(reader, square)
}

fn compress_reader<R: std::io::BufRead + std::io::Seek>(reader: image::ImageReader<R>, square: bool) -> Result<Vec<u8>, String> {
    use image::{DynamicImage, ImageDecoder};
    let mut dec = reader.into_decoder().map_err(|_| "Não é uma imagem".to_string())?;
    let orient = dec.orientation().ok();
    let mut img = DynamicImage::from_decoder(dec).map_err(|_| "Não deu para abrir a imagem".to_string())?;
    if let Some(o) = orient {
        img.apply_orientation(o);
    }
    let mut img = DynamicImage::ImageRgb8(img.to_rgb8());
    if square {
        let side = img.width().min(img.height());
        img = img.crop_imm((img.width() - side) / 2, (img.height() - side) / 2, side, side);
    }
    let dims: &[u32] = if square { &[512, 400, 320, 256, 192, 128] } else { &[1000, 800, 640, 480, 360, 240] };
    for &dim in dims {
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

/// Abre o seletor de imagem do PC.
fn pick_image(app: &AppHandle, title: &str) -> Result<Option<std::path::PathBuf>, String> {
    use tauri_plugin_dialog::DialogExt;
    let picked = app
        .dialog()
        .file()
        .set_title(title)
        .add_filter("Imagem", &["jpg", "jpeg", "png", "webp", "gif", "bmp"])
        .blocking_pick_file();
    match picked {
        None => Ok(None),
        Some(fp) => fp.into_path().map(Some).map_err(|e| e.to_string()),
    }
}

/// PC: escolhe a imagem num arquivo (no celular é a galeria). Com avatar, vira a foto de perfil.
#[tauri::command]
pub async fn msg_send_image(app: AppHandle, id: i64, text: Option<String>, avatar: Option<bool>) -> Result<serde_json::Value, String> {
    use base64::Engine;
    let avatar = avatar.unwrap_or(false);
    let Some(path) = pick_image(&app, if avatar { "Foto de perfil" } else { "Imagem para enviar" })? else {
        return Ok(serde_json::json!({ "cancelled": true }));
    };
    blocking!(app, {
        let jpeg = compress(&path, avatar)?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(&jpeg);
        if avatar {
            return engine(&app, "setAvatar", serde_json::json!({ "jpeg": b64 }));
        }
        let t = text.map(|t| t.trim().to_string()).filter(|t| !t.is_empty());
        engine(&app, "sendImage", serde_json::json!({ "id": id, "text": t, "jpeg": b64 }))?;
        Ok(serde_json::json!({}))
    })
}

/// PC: foto tirada na webcam (JPEG em base64). Com avatar, vira a foto de perfil.
#[tauri::command]
pub async fn msg_send_photo(app: AppHandle, id: i64, text: Option<String>, avatar: Option<bool>, jpeg: String) -> Result<serde_json::Value, String> {
    use base64::Engine;
    let avatar = avatar.unwrap_or(false);
    blocking!(app, {
        let raw = base64::engine::general_purpose::STANDARD.decode(jpeg).map_err(|_| "Foto inválida".to_string())?;
        let small = compress_bytes(&raw, avatar)?;
        let b64 = base64::engine::general_purpose::STANDARD.encode(&small);
        if avatar {
            return engine(&app, "setAvatar", serde_json::json!({ "jpeg": b64 }));
        }
        let t = text.map(|t| t.trim().to_string()).filter(|t| !t.is_empty());
        engine(&app, "sendImage", serde_json::json!({ "id": id, "text": t, "jpeg": b64 }))?;
        Ok(serde_json::json!({}))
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
        let jpeg = super::compress(&f, false).unwrap();
        let sq = super::compress(&f, true).unwrap();
        let sqi = image::load_from_memory(&sq).unwrap();
        assert_eq!(sqi.width(), sqi.height());
        assert!(jpeg.len() <= super::MAX_IMAGE, "{} bytes", jpeg.len());
        let back = image::load_from_memory(&jpeg).unwrap();
        assert!(back.width().max(back.height()) <= 1000);
    }
}
