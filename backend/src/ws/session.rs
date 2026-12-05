use axum::extract::ws::{WebSocket, Message};
use futures_util::{SinkExt, StreamExt};
use std::sync::Arc;
use tokio::sync::mpsc;
use crate::state::AppState;
use crate::models::ws_message::WsSignal;
use tracing::{info, warn, instrument};

pub async fn handle_socket(
    mut socket: WebSocket,
    state: Arc<AppState>,
    room_id: String,
) {
    let (mut sender, mut receiver) = socket.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<WsSignal>();

    // Читаем входящие сообщения
    let read_task = tokio::spawn(async move {
        let mut current_user_id: Option<String> = None;

        while let Some(Ok(msg)) = receiver.next().await {
            match msg {
                Message::Text(text) => {
                    if let Ok(signal) = serde_json::from_str::<WsSignal>(&text) {
                        match signal {
                            WsSignal::Join { user_id, .. } => {
                                current_user_id = Some(user_id.clone());
                                state.ws_hub.write().await.join(room_id.clone(), user_id.clone()).await;
                                
                                // Уведомляем demás участников
                                let participants = state.ws_hub.read().await.get_room_participants(&room_id).await;
                                info!("User {} joined room {}, participants: {:?}", user_id, room_id, participants);
                                
                                // Рассылаем событие подключения
                                for pid in &participants {
                                    if pid != &user_id {
                                        state.ws_hub.read().await.send_to_user(
                                            &room_id,
                                            pid,
                                            WsSignal::ParticipantJoined { user_id: user_id.clone(), username: user_id.clone() },
                                        ).await;
                                    }
                                }
                            }
                            WsSignal::Offer { sdp, to } => {
                                state.ws_hub.read().await.send_to_user(&room_id, &to, WsSignal::Offer { sdp, to: room_id.clone() }).await;
                            }
                            WsSignal::Answer { sdp, to } => {
                                state.ws_hub.read().await.send_to_user(&room_id, &to, WsSignal::Answer { sdp, to: room_id.clone() }).await;
                            }
                            WsSignal::IceCandidate { candidate, to } => {
                                state.ws_hub.read().await.send_to_user(&room_id, &to, WsSignal::IceCandidate { candidate, to: room_id.clone() }).await;
                            }
                            WsSignal::Leave { user_id, .. } => {
                                state.ws_hub.read().await.leave(&room_id, &user_id).await;
                                break;
                            }
                            _ => {}
                        }
                    }
                }
                Message::Close(_) => {
                    break;
                }
                _ => {}
            }
        }

        // При отключении очищаем
        if let Some(user_id) = current_user_id {
            state.ws_hub.write().await.leave(&room_id, &user_id).await;
            info!("User {} left room {}", user_id, room_id);
        }
        drop(tx);
    });

    // Пишем исходящие сообщения
    let write_task = tokio::spawn(async move {
        while let Some(signal) = rx.recv().await {
            if let Ok(json) = serde_json::to_string(&signal) {
                if sender.send(Message::Text(json)).await.is_err() {
                    break;
                }
            }
        }
    });

    let _ = tokio::join!(read_task, write_task);
}