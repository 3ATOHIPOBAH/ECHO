use serde::{Serialize, Deserialize};
use tauri::State;
use crate::state::AppState;
use crate::error::Result;

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
pub struct Settings {
    pub microphone_device: Option<String>,
    pub speaker_device: Option<String>,
    pub camera_device: Option<String>,
    pub push_to_talk_key: Option<String>,
    pub theme: String,
    pub notifications_enabled: bool,
    pub auto_start: bool,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            microphone_device: None,
            speaker_device: None,
            camera_device: None,
            push_to_talk_key: Some("X".to_string()),
            theme: "dark".to_string(),
            notifications_enabled: true,
            auto_start: false,
        }
    }
}

#[tauri::command]
pub async fn get_settings(state: State<'_, AppState>) -> Result<Settings> {
    let settings = state.settings.read().await;
    Ok(settings.clone())
}

#[tauri::command]
pub async fn save_settings(
    state: State<'_, AppState>,
    settings: Settings,
) -> Result<()> {
    let mut settings_write = state.settings.write().await;
    *settings_write = settings;
    Ok(())
}

#[tauri::command]
pub async fn get_logs(
    _state: State<'_, AppState>,
    limit: Option<usize>,
) -> Result<Vec<crate::commands::storage::LogEntry>> {
    // Заглушка - в реальности читать из файла логов
    let limit = limit.unwrap_or(100);
    Ok(vec![])
}

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct LogEntry {
    pub id: usize,
    pub level: String,
    pub message: String,
    pub module: Option<String>,
    pub timestamp: String,
}