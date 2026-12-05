use serde::{Serialize, Deserialize};
use tauri::State;
use crate::state::AppState;
use crate::error::Result;

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct UpdateInfo {
    pub version: String,
    pub date: Option<String>,
    pub body: Option<String>,
    pub url: Option<String>,
}

#[tauri::command]
pub async fn check_for_updates(
    app: tauri::AppHandle,
) -> Result<Option<UpdateInfo>> {
    let _ = app;
    Err(crate::error::AppError::Updater("Updates are not configured".into()))
}

#[tauri::command]
pub async fn download_update(
    app: tauri::AppHandle,
    url: String,
) -> Result<()> {
    // Tauri Updater сам управляет скачиванием
    let _ = app;
    let _ = url;
    Err(crate::error::AppError::Updater("Updates are not configured".into()))
}

#[tauri::command]
pub async fn install_update(
    _app: tauri::AppHandle,
    _path: String,
) -> Result<()> {
    Err(crate::error::AppError::Updater("Updates are not configured".into()))
}