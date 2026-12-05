use tauri::{AppHandle, SystemTray, SystemTrayEvent};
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

pub fn handle_tray_event(app: &AppHandle, event: SystemTrayEvent) {
    match event {
        SystemTrayEvent::IconClick {
            ..
        } => {
            if let Some(window) = app.get_webview_window("main") {
                if window.is_visible().unwrap_or(false) {
                    let _ = window.hide();
                } else {
                    let _ = window.show();
                }
            }
        }
        SystemTrayEvent::MenuItemClick { id, .. } => {
            match id.as_str() {
                "quit" => {
                    std::process::exit(0);
                }
                "show" => {
                    if let Some(window) = app.get_webview_window("main") {
                        let _ = window.show();
                    }
                }
                _ => {}
            }
        }
        _ => {}
    }
}