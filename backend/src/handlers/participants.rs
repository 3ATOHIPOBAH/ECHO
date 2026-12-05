use axum::{extract::{State, Path}, http::StatusCode};
use serde_json::json;
use std::sync::Arc;
use crate::state::AppState;
use crate::middleware::auth_middleware::AuthUser;
use crate::error::AppError;
use crate::repository::{participant_repo, user_repo};
use crate::models::participant::ParticipantResponse;

pub async fn list(
    State(state): State<Arc<AppState>>,
    Path(room_id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let participants = participant_repo::get_participants_by_room(&state.db, &room_id).await?;

    let mut responses = Vec::new();
    for p in participants {
        let user = user_repo::get_by_id(&state.db, &p.user_id).await?
            .unwrap_or_else(|| panic!("User not found"));
        responses.push(ParticipantResponse {
            id: p.id,
            user_id: p.user_id,
            username: user.username,
            role: p.role,
            joined_at: p.joined_at,
            is_muted: p.is_muted,
            is_banned: p.is_banned,
        });
    }

    Ok(Json(json!({
        "status": "success",
        "participants": responses
    })))
}

pub async fn kick(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path((room_id, user_id)): Path<(String, String)>,
) -> Result<Json<serde_json::Value>, AppError> {
    use crate::services::moderation_service;
    use crate::models::moderation::ModerationRequest;

    moderation_service::kick_participant(
        &state.db,
        &room_id,
        &auth_user.id,
        &ModerationRequest {
            target_user_id: user_id.clone(),
            reason: None,
        },
    ).await?;

    Ok(Json(json!({
        "status": "success",
        "message": "Participant kicked"
    })))
}