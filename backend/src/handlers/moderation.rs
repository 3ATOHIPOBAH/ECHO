use axum::Json;
use axum::{extract::{State, Path}, http::StatusCode};
use serde_json::json;
use std::sync::Arc;
use crate::state::AppState;
use crate::middleware::AuthUser;
use crate::error::AppError;
use crate::services::moderation_service;
use crate::models::moderation::ModerationRequest;

pub async fn kick(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path(room_id): Path<String>,
    Json(req): Json<ModerationRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    moderation_service::kick_participant(
        &state.db,
        &room_id,
        &auth_user.id,
        &req,
    ).await?;

    Ok(Json(json!({
        "status": "success",
        "message": "Participant kicked"
    })))
}

pub async fn mute(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path(room_id): Path<String>,
    Json(req): Json<ModerationRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    moderation_service::mute_participant(
        &state.db,
        &room_id,
        &auth_user.id,
        &req.target_user_id,
        true,
    ).await?;

    Ok(Json(json!({
        "status": "success",
        "message": "Participant muted"
    })))
}

pub async fn ban(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path(room_id): Path<String>,
    Json(req): Json<ModerationRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    moderation_service::ban_participant(
        &state.db,
        &room_id,
        &auth_user.id,
        &req,
    ).await?;

    Ok(Json(json!({
        "status": "success",
        "message": "Participant banned"
    })))
}
