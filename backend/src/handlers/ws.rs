use axum::extract::{State, Path};
use std::sync::Arc;
use crate::state::AppState;
use crate::ws::server::signal_handler;

pub async fn signal_handler(
    ws: axum::extract::ws::WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
    Path(room_id): Path<String>,
) -> axum::response::Response {
    signal_handler(ws, State(state), Path(room_id)).await
}