use serde::{Serialize, Deserialize};
use sqlx::FromRow;

#[derive(Debug, Serialize, Deserialize, FromRow, Clone)]
pub struct ModerationAction {
    pub id: String,
    pub room_id: String,
    pub actor_id: String,
    pub target_user_id: String,
    pub action_type: String,
    pub reason: Option<String>,
    pub created_at: String,
}

#[derive(Debug, Deserialize)]
pub struct ModerationRequest {
    pub target_user_id: String,
    pub reason: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ModerationActionType {
    Kick,
    Ban,
    Mute,
    Unmute,
    Promote,
    Demote,
}