use crate::error::{AppError, Result};
use tauri_plugin_updater::{Update, UpdaterExt};

#[derive(Default)]
pub struct Pending(pub tokio::sync::Mutex<Option<(Update, Vec<u8>)>>);

fn failure(e: tauri_plugin_updater::Error) -> AppError {
    AppError::Updater(e.to_string())
}

// The webview never supplies a URL, a file name or executable bytes.
#[tauri::command]
pub async fn check_for_updates(
    app: tauri::AppHandle,
    pending: tauri::State<'_, Pending>,
) -> Result<Option<String>> {
    let mut slot = pending.0.lock().await;
    if let Some((update, _)) = slot.as_ref() {
        return Ok(Some(update.version.clone()));
    }
    let updater = app
        .updater_builder()
        .timeout(std::time::Duration::from_secs(60))
        .build()
        .map_err(failure)?;
    let Some(update) = updater.check().await.map_err(failure)? else {
        return Ok(None);
    };
    let bytes = update.download(|_, _| {}, || {}).await.map_err(failure)?;
    let version = update.version.clone();
    *slot = Some((update, bytes));
    Ok(Some(version))
}

#[tauri::command]
pub async fn install_update(pending: tauri::State<'_, Pending>) -> Result<()> {
    let mut slot = pending.0.lock().await;
    let (update, bytes) = slot
        .take()
        .ok_or_else(|| AppError::Updater("Нет подписанного обновления".into()))?;
    update.install(bytes).map_err(failure)
}
