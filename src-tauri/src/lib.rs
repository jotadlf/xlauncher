//! Estoa para PC.
//!
//! A interface (React) é a mesma do APK. Aqui ficam as pontes que no celular
//! são plugins Java: Arquivos (motor de sincronização embutido), Mapas, Biblioteca e Mensagens.
//! Tudo fica neste computador, em ~/.local/share/com.atx.estoa.

mod library;
mod maps;
mod messages;
mod routes;
mod settings;
mod stock;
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
        .manage(library::LibState::default())
        .manage(messages::MsgState::default())
        .manage(routes::RoutesState::default())
        // Webcam só para foto e QR: câmera sim, microfone e o resto não
        .on_permission_request(|_, kind| match kind {
            tauri::webview::PermissionKind::Camera => tauri::webview::PermissionResponse::Allow,
            _ => tauri::webview::PermissionResponse::Deny,
        })
        .setup(|app| {
            if let Some(w) = app.get_webview_window("main") {
                #[cfg(target_os = "linux")]
                let _ = w.with_webview(|wv| {
                    use webkit2gtk::{SettingsExt, WebViewExt};
                    if let Some(s) = wv.inner().settings() {
                        s.set_enable_media_stream(true);
                        // Teste sem webcam (só na versão de desenvolvimento)
                        #[cfg(debug_assertions)]
                        if std::env::var_os("ESTOA_MOCK_CAMERA").is_some() {
                            s.set_enable_mock_capture_devices(true);
                        }
                    }
                });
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
            sync::qr_scan_image,
            sync::qr_decode_frame,
            sync::sync_space,
            maps::maps_info,
            maps::maps_remove,
            maps::maps_download,
            maps::maps_cancel,
            maps::maps_pick_file,
            maps::maps_download_many,
            maps::maps_cancel_many,
            maps::maps_pick_folder,
            maps::maps_read,
            library::library_list,
            library::library_sources,
            library::library_add_folder,
            library::library_add_file,
            library::library_remove_source,
            library::library_delete_book,
            library::library_suggest,
            library::library_search,
            library::library_random,
            library::library_catalog,
            library::library_download,
            library::library_downloads,
            library::library_cancel_download,
            routes::routes_info,
            routes::routes_download,
            routes::routes_cancel,
            routes::routes_remove,
            routes::routes_route,
            messages::msg_status,
            messages::msg_create_account,
            messages::msg_sign_in,
            messages::msg_shutdown,
            messages::msg_call,
            messages::msg_send_image,
            messages::msg_send_photo,
            messages::msg_tpm_enable,
            messages::msg_panic,
            messages::msg_events,
            messages::msg_debug_log,
            stock::stock_dir,
            stock::stock_read_all,
            stock::stock_write,
        ])
        .build(tauri::generate_context!())
        .expect("erro ao abrir o Estoa");

    app.run(|h, ev| {
        if let RunEvent::Exit = ev {
            sync::stop(h);
            library::stop(h);
            messages::stop(h);
        }
    });
}
