use crate::models::ws_message::WsSignal;
use crate::state::AppState;
use std::sync::Arc;

pub async fn route_signal(
    state: Arc<AppState>,
    room_id: &str,
    signal: WsSignal,
    from_user: &str,
) {
    match signal {
        WsSignal::Offer { to, .. } => {
            state.ws_hub.read().await.send_to_user(room_id, &to, WsSignal::Offer { sdp: String::new(), to: room_id.to_string() }).await;
        }
        WsSignal::Answer { to, .. } => {
            state.ws_hub.read().await.send_to_user(room_id, &to, WsSignal::Answer { sdp: String::new(), to: room_id.to_string() }).await;
        }
        WsSignal::IceCandidate { to, .. } => {
            state.ws_hub.read().await.send_to_user(room_id, &to, WsSignal::IceCandidate { candidate: String::new(), to: room_id.to_string() }).await;
        }
        _ => {}
    }
}