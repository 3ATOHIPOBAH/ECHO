#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{Manager, AppHandle, Emitter};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

mod commands;
mod events;
mod state;
mod error;
mod capabilities;

use commands::{app, storage, media, updater, tray, notifications};
use state::AppState;

fn main() {
    // Инициализация логирования
    tracing_subscriber::registry()
        .with(tracing_subscriber::EnvFilter::from_default_env())
        .with(tracing_subscriber::fmt::layer())
        .init();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_path::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_tray::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_window::init())
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            // Инициализация состояния приложения
            let app_handle = app.app_handle();
            let state = AppState::new(app_handle.clone());
            app.manage(state);

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app::get_version,
            app::minimize_window,
            app::maximize_window,
            app::close_window,
            app::toggle_always_on_top,
            storage::get_settings,
            storage::save_settings,
            storage::get_logs,
            media::init_call,
            media::join_room,
            media::leave_room,
            media::toggle_microphone,
            media::toggle_camera,
            media::share_screen,
            updater::check_for_updates,
            updater::download_update,
            updater::install_update,
            tray::show,
            tray::hide,
            notifications::show,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}