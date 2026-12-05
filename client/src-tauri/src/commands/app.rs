use tauri::{AppHandle, WebviewWindow, State};
use crate::state::AppState;
use crate::error::Result;

#[tauri::command]
pub fn get_version() -> Result<String> {
    Ok(env!("CARGO_PKG_VERSION").to_string())
}

#[tauri::command]
pub fn minimize_window(app: AppHandle) -> Result<()> {
    let window = app.get_webview_window("main")
        .ok_or_else(|| crate::error::AppError::NotFound("Window not found".to_string()))?;
    window.minimize()?;
    Ok(())
}

#[tauri::command]
pub fn maximize_window(app: AppHandle) -> Result<()> {
    let window = app.get_webview_window("main")
        .ok_or_else(|| crate::error::AppError::NotFound("Window not found".to_string()))?;
    if window.is_maximized().unwrap_or(false) {
        window.unmaximize()?;
    } else {
        window.maximize()?;
    }
    Ok(())
}

#[tauri::command]
pub fn close_window(app: AppHandle) -> Result<()> {
    let window = app.get_webview_window("main")
        .ok_or_else(|| crate::error::AppError::NotFound("Window not found".to_string()))?;
    window.close()?;
    Ok(())
}

#[tauri::command]
pub fn toggle_always_on_top(app: AppHandle, always_on_top: bool) -> Result<()> {
    let window = app.get_webview_window("main")
        .ok_or_else(|| crate::error::AppError::NotFound("Window not found".to_string()))?;
    window.set_always_on_top(always_on_top)?;
    Ok(())
}