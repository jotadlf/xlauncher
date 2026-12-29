//! Estoa para PC.
//!
//! A interface (React) é a mesma do APK. Aqui ficam as pontes que no celular
//! são plugins Java: Arquivos (motor de sincronização embutido) e Mapas.
//! Tudo fica neste computador, em ~/.local/share/com.atx.estoa.

mod maps;
mod settings;
mod sync;

use settings::Settings;
use tauri::{Manager, RunEvent};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(sync::Engine::default())
        .manage(maps::MapsState::default())
        .setup(|app| {
            if let Some(w) = app.get_webview_window("main") {
                if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../icons/128x128@2x.png")) {
                    let _ = w.set_icon(icon);
                }
            }
            let h = app.handle().clone();
            if Settings::load(&h).sync_enabled {
                std::thread::spawn(move || {
                    let _ = sync::start(&h);
                });
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            sync::sync_info,
            sync::sync_set_enabled,
            sync::sync_api,
            sync::sync_qr,
            sync::sync_log,
            sync::sync_export,
            maps::maps_info,
            maps::maps_remove,
            maps::maps_download,
            maps::maps_cancel,
            maps::maps_pick_file,
            maps::maps_read,
        ])
        .build(tauri::generate_context!())
        .expect("erro ao abrir o Estoa");

    app.run(|h, ev| {
        if let RunEvent::Exit = ev {
            sync::stop(h);
        }
    });
}
