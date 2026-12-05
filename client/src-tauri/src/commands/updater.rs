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
    let updater = app.updater_builder().build()?;
    let update_info = updater.check().await.map_err(|e| crate::error::AppError::Updater(e.to_string()))?;
    
    Ok(update_info.map(|info| UpdateInfo {
        version: info.version.to_string(),
        date: info.date.map(|d| d.to_rfc3339()),
        body: info.body,
        url: info.url,
    }))
}

#[tauri::command]
pub async fn download_update(
    app: tauri::AppHandle,
    url: String,
) -> Result<()> {
    // Tauri Updater сам управляет скачиванием
    let _ = app;
    let _ = url;
    Ok(())
}

#[tauri::command]
pub async fn install_update(
    _app: tauri::AppHandle,
    _path: String,
) -> Result<()> {
    Ok(())
}