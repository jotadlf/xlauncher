//! Estoque: cada aparelho grava estoque-<aparelho>.json numa pasta do Estoa,
//! que o motor de sincronização compartilha (igual ao Android, StockPlugin.java).
//! Pasta: ~/.local/share/com.atx.estoa/estoque

use std::{fs, path::PathBuf};
use tauri::{AppHandle, Manager};

const MAX: u64 = 4 * 1024 * 1024;

fn dir(app: &AppHandle) -> PathBuf {
    let d = app.path().app_data_dir().expect("pasta de dados").join("estoque");
    let _ = fs::create_dir_all(&d);
    d
}

fn valid_name(n: &str) -> bool {
    let Some(mid) = n.strip_prefix("estoque-").and_then(|r| r.strip_suffix(".json")) else { return false };
    (6..=16).contains(&mid.len()) && mid.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
}

#[tauri::command]
pub fn stock_dir(app: AppHandle) -> serde_json::Value {
    serde_json::json!({ "path": dir(&app).display().to_string() })
}

#[tauri::command]
pub async fn stock_read_all(app: AppHandle) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut files = Vec::new();
        let rd = fs::read_dir(dir(&app)).map_err(|e| format!("Não consegui ler a pasta do Estoque: {e}"))?;
        for e in rd.flatten() {
            let n = e.file_name().to_string_lossy().to_string();
            // inclui cópias de conflito do motor (estoque-x.sync-conflict-....json)
            let Ok(m) = e.metadata() else { continue };
            if !m.is_file() || !n.starts_with("estoque-") || !n.ends_with(".json") || m.len() > MAX {
                continue;
            }
            if let Ok(text) = fs::read_to_string(e.path()) {
                files.push(serde_json::json!({ "name": n, "text": text }));
            }
        }
        Ok(serde_json::json!({ "files": files }))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn stock_write(app: AppHandle, name: String, text: String) -> Result<(), String> {
    if !valid_name(&name) {
        return Err("Nome de arquivo inválido".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let d = dir(&app);
        // prefixo e sufixo que o motor ignora enquanto o arquivo é escrito
        let tmp = d.join(format!(".syncthing.{name}.tmp"));
        let dst = d.join(&name);
        {
            use std::io::Write;
            let mut f = fs::File::create(&tmp).map_err(|e| format!("Não consegui salvar o Estoque: {e}"))?;
            f.write_all(text.as_bytes()).and_then(|_| f.sync_all()).map_err(|e| {
                let _ = fs::remove_file(&tmp);
                format!("Não consegui salvar o Estoque: {e}")
            })?;
        }
        fs::rename(&tmp, &dst).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            format!("Não consegui salvar o Estoque: {e}")
        })
    })
    .await
    .map_err(|e| e.to_string())?
}
