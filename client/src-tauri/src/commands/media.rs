use serde::{Serialize, Deserialize};
use tauri::State;
use crate::state::AppState;
use crate::error::Result;

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
pub struct CallState {
    pub room_id: Option<String>,
    pub is_connected: bool,
    pub is_microphone_muted: bool,
    pub is_camera_muted: bool,
    pub is_screen_sharing: bool,
    pub participant_count: i32,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CallConfig {
    pub room_url: String,
    pub token: String,
    pub user_id: String,
    pub user_name: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RoomState {
    pub room_id: String,
    pub participant_count: i32,
}

#[tauri::command]
pub async fn init_call(
    state: State<'_, AppState>,
    config: CallConfig,
) -> Result<RoomState> {
    let mut call_state = state.call_state.write().await;
    call_state.room_id = Some(config.room_url.clone());
    call_state.is_connected = true;

    Ok(RoomState {
        room_id: config.room_url,
        participant_count: 1,
    })
}

#[tauri::command]
pub async fn join_room(
    _state: State<'_, AppState>,
    room_url: String,
    token: String,
) -> Result<RoomState> {
    // Интеграция с LiveKit будет через JavaScript SDK на фронтенде
    // Эта команда только инициализирует состояние
    Ok(RoomState {
        room_id: room_url,
        participant_count: 1,
    })
}

#[tauri::command]
pub async fn leave_room(
    state: State<'_, AppState>,
    room_id: String,
) -> Result<()> {
    let mut call_state = state.call_state.write().await;
    call_state.is_connected = false;
    call_state.room_id = None;
    call_state.participant_count = 0;
    Ok(())
}

#[tauri::command]
pub async fn toggle_microphone(
    state: State<'_, AppState>,
    muted: bool,
) -> Result<()> {
    let mut call_state = state.call_state.write().await;
    call_state.is_microphone_muted = muted;
    Ok(())
}

#[tauri::command]
pub async fn toggle_camera(
    state: State<'_, AppState>,
    muted: bool,
) -> Result<()> {
    let mut call_state = state.call_state.write().await;
    call_state.is_camera_muted = muted;
    Ok(())
}

#[tauri::command]
pub async fn share_screen(
    _state: State<'_, AppState>,
) -> Result<String> {
    // Экранное деление через WebView2 getDisplayMedia на фронтенде
    Ok("screen-share-1".to_string())
}