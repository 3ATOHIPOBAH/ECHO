use tauri::{AppHandle, Manager};
use crate::error::Result;

#[tauri::command]
pub fn show(
    app: AppHandle,
    title: String,
    body: String,
) -> Result<()> {
    app.notification().builder()
        .title(&title)
        .body(&body)
        .show()?;
    Ok(())
}