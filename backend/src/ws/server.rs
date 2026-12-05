use axum::{
    extract::{ws::{WebSocket, WebSocketUpgrade}, State, Path},
    response::Response,
};
use std::sync::Arc;
use crate::state::AppState;
use crate::ws::session::handle_socket;

pub async fn signal_handler(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
    Path(room_id): Path<String>,
) -> Response {
    ws.on_upgrade(move |socket| handle_socket(socket, state, room_id))
}