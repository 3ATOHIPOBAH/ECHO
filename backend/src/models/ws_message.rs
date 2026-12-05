use serde::{Serialize, Deserialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "type", content = "data")]
pub enum WsSignal {
    #[serde(rename = "join")]
    Join { room_id: String, user_id: String },

    #[serde(rename = "leave")]
    Leave { room_id: String, user_id: String },

    #[serde(rename = "offer")]
    Offer { sdp: String, to: String },

    #[serde(rename = "answer")]
    Answer { sdp: String, to: String },

    #[serde(rename = "ice-candidate")]
    IceCandidate { candidate: String, to: String },

    #[serde(rename = "error")]
    Error { code: String, message: String },

    #[serde(rename = "participant_joined")]
    ParticipantJoined { user_id: String, username: String },

    #[serde(rename = "participant_left")]
    ParticipantLeft { user_id: String },

    #[serde(rename = "participant_muted")]
    ParticipantMuted { user_id: String, muted: bool },

    #[serde(rename = "participant_kicked")]
    ParticipantKicked { user_id: String },

    #[serde(rename = "room_deleted")]
    RoomDeleted,
}