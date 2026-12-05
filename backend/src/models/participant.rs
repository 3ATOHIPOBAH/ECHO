use serde::{Serialize, Deserialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Participant {
    pub id: String,
    pub room_id: String,
    pub user_id: String,
    pub role: String,
    pub joined_at: String,
    pub left_at: Option<String>,
    pub is_muted: bool,
    pub is_banned: bool,
}

#[derive(Debug, Serialize)]
pub struct ParticipantResponse {
    pub id: String,
    pub user_id: String,
    pub username: String,
    pub role: String,
    pub joined_at: String,
    pub is_muted: bool,
    pub is_banned: bool,
}