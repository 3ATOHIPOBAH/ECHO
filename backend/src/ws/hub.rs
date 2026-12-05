use tokio::sync::mpsc;
use dashmap::DashMap;
use std::sync::Arc;
use crate::models::ws_message::WsSignal;

pub struct RoomHub {
    rooms: DashMap<String, RoomState>,
}

struct RoomState {
    clients: DashMap<String, mpsc::UnboundedSender<WsSignal>>,
}

impl RoomHub {
    pub fn new() -> Self {
        Self { rooms: DashMap::new() }
    }

    pub async fn join(&self, room_id: String, user_id: String) -> mpsc::UnboundedReceiver<WsSignal> {
        let room = self.rooms.entry(room_id.clone()).or_insert_with(|| {
            RoomState {
                clients: DashMap::new(),
            }
        });

        let (tx, rx) = mpsc::unbounded_channel();
        room.clients.insert(user_id, tx);
        rx
    }

    pub async fn leave(&self, room_id: &str, user_id: &str) {
        if let Some(mut room) = self.rooms.get_mut(room_id) {
            room.clients.remove(user_id);
            if room.clients.is_empty() {
                self.rooms.remove(room_id);
            }
        }
    }

    pub async fn send_to_user(&self, room_id: &str, user_id: &str, message: WsSignal) {
        if let Some(room) = self.rooms.get(room_id) {
            if let Some(tx) = room.clients.get(user_id) {
                let _ = tx.send(message);
            }
        }
    }

    pub async fn broadcast_to_room(&self, room_id: &str, message: WsSignal, exclude_user: Option<&str>) {
        if let Some(room) = self.rooms.get(room_id) {
            for entry in room.clients.iter() {
                let user_id = entry.key();
                if let Some(exclude) = exclude_user {
                    if user_id == exclude {
                        continue;
                    }
                }
                let tx = entry.value();
                let _ = tx.send(message.clone());
            }
        }
    }

    pub async fn get_room_participants(&self, room_id: &str) -> Vec<String> {
        if let Some(room) = self.rooms.get(room_id) {
            room.clients.iter().map(|e| e.key().clone()).collect()
        } else {
            Vec::new()
        }
    }
}