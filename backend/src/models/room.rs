use serde::{Serialize, Deserialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct Room {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub avatar: Option<String>,
    pub background: Option<String>,
    pub code: String,
    pub owner_id: String,
    pub max_participants: i32,
    pub is_public: bool,
    pub is_permanent: bool,
    pub is_active: bool,
    pub created_at: String,
    pub updated_at: String,
    pub ended_at: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct CreateRoomRequest {
    pub name: String,
    pub max_participants: Option<i32>,
    pub is_public: Option<bool>,
    pub is_permanent: Option<bool>,
}

#[derive(Debug, Serialize)]
pub struct RoomResponse {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub avatar: Option<String>,
    pub background: Option<String>,
    pub code: String,
    pub owner_id: String,
    pub max_participants: i32,
    pub participant_count: i32,
    pub is_public: bool,
    pub is_permanent: bool,
    pub is_active: bool,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct JoinRoomRequest {
    pub code: String,
    pub user_id: String,
}
