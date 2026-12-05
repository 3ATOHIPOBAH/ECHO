use std::sync::Arc;
use tokio::sync::RwLock;
use tauri::AppHandle;

pub struct AppState {
    pub app_handle: AppHandle,
    pub settings: RwLock<crate::commands::storage::Settings>,
    pub call_state: RwLock<crate::commands::media::CallState>,
}

impl AppState {
    pub fn new(app_handle: AppHandle) -> Self {
        Self {
            app_handle,
            settings: RwLock::new(crate::commands::storage::Settings::default()),
            call_state: RwLock::new(crate::commands::media::CallState::default()),
        }
    }
}