//! Preferências do Estoa no PC, num JSON na pasta de dados do app.

use serde::{Deserialize, Serialize};
use std::{fs, io::Read, path::PathBuf};
use tauri::{AppHandle, Manager};

#[derive(Default, Serialize, Deserialize, Clone)]
#[serde(default)]
pub struct Settings {
    pub sync_enabled: bool,
    pub sync_configured: bool,
    pub api_key: Option<String>,
    /// Biblioteca: pastas (tree:/caminho) e arquivos (file:/caminho) com ZIM.
    pub lib_sources: Vec<String>,
    /// Mensagens: apelido escolhido ao criar a conta (o núcleo do PC não informa).
    pub msg_name: Option<String>,
    /// Mapas e rotas: pasta escolhida para os novos downloads (o "cartão" do PC).
    #[serde(default)]
    pub maps_dir: Option<String>,
    /// Mensagens: ele pediu a chave presa ao TPM deste PC (vale na próxima senha).
    #[serde(default)]
    pub msg_tpm: bool,
}

fn path(app: &AppHandle) -> PathBuf {
    let d = app.path().app_data_dir().expect("pasta de dados");
    let _ = fs::create_dir_all(&d);
    d.join("estoa.json")
}

impl Settings {
    pub fn load(app: &AppHandle) -> Self {
        fs::read_to_string(path(app)).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default()
    }

    pub fn save(&self, app: &AppHandle) {
        let p = path(app);
        let tmp = p.with_extension("tmp");
        if fs::write(&tmp, serde_json::to_string_pretty(self).unwrap_or_default()).is_ok() {
            let _ = fs::rename(tmp, p);
        }
    }

    /// Chave da API local: criada uma vez, fica só neste PC.
    pub fn api_key(&mut self, app: &AppHandle) -> String {
        if let Some(k) = &self.api_key {
            return k.clone();
        }
        let abc = b"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
        let mut raw = [0u8; 40];
        if let Ok(mut f) = fs::File::open("/dev/urandom") {
            let _ = f.read_exact(&mut raw);
        }
        let k: String = raw.iter().map(|b| abc[*b as usize % abc.len()] as char).collect();
        self.api_key = Some(k.clone());
        self.save(app);
        k
    }
}
