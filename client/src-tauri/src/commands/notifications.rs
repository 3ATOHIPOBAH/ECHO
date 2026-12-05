use tauri::AppHandle;
use tauri_plugin_notification::NotificationExt;
use crate::error::Result;

#[tauri::command]
pub fn show_notification(
    app: AppHandle,
    title: String,
    body: String,
) -> Result<()> {
    app.notification().builder()
        .title(&title)
        .body(&body)
        .show().map_err(|error| crate::error::AppError::Internal(error.to_string()))?;
    Ok(())
}