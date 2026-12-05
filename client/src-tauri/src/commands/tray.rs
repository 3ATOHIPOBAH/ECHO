use tauri::{AppHandle, Manager};
use crate::error::Result;

#[tauri::command]
pub fn show(app: AppHandle) -> Result<()> {
    let window = app.get_webview_window("main")
        .ok_or_else(|| crate::error::AppError::NotFound("Window not found".to_string()))?;
    window.show()?;
    Ok(())
}

#[tauri::command]
pub fn hide(app: AppHandle) -> Result<()> {
    let window = app.get_webview_window("main")
        .ok_or_else(|| crate::error::AppError::NotFound("Window not found".to_string()))?;
    window.hide()?;
    Ok(())
}
