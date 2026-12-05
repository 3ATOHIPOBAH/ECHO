use axum::{extract::{State, Json, Path}, http::StatusCode};
use serde_json::json;
use std::sync::Arc;
use crate::state::AppState;
use crate::models::room::{CreateRoomRequest, RoomResponse};
use crate::services::room_service;
use crate::middleware::AuthUser;
use crate::error::AppError;
use crate::repository::audit_repo;

pub async fn create_room(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Json(req): Json<CreateRoomRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let room = room_service::create_room(&state.db, &req, &auth_user.id).await?;

    // Аудит лог
    audit_repo::create(
        &state.db,
        Some(&auth_user.id),
        "create",
        "room",
        Some(&room.id),
        Some(&format!("room_name: {}", room.name)),
        None,
    ).await?;

    Ok(Json(json!({
        "status": "success",
        "room": RoomResponse {
            id: room.id,
            name: room.name,
            code: room.code,
            owner_id: room.owner_id,
            max_participants: room.max_participants,
            participant_count: 1,
            is_permanent: room.is_permanent,
            is_active: room.is_active,
            created_at: room.created_at,
        }
    })))
}

pub async fn list_rooms(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
) -> Result<Json<serde_json::Value>, AppError> {
    let rooms = room_service::list_rooms(&state.db, &auth_user.id).await?;

    let room_responses: Vec<RoomResponse> = rooms.into_iter().map(|r| {
        RoomResponse {
            id: r.id,
            name: r.name,
            code: r.code,
            owner_id: r.owner_id,
            max_participants: r.max_participants,
            participant_count: 0, // Будет заполнено отдельно
            is_permanent: r.is_permanent,
            is_active: r.is_active,
            created_at: r.created_at,
        }
    }).collect();

    Ok(Json(json!({
        "status": "success",
        "rooms": room_responses
    })))
}

pub async fn get_room(
    State(state): State<Arc<AppState>>,
    Path(room_id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let room = room_service::get_room(&state.db, &room_id).await?;
    let participant_count = crate::repository::room_repo::get_participant_count(&state.db, &room_id).await?;

    Ok(Json(json!({
        "status": "success",
        "room": RoomResponse {
            id: room.id,
            name: room.name,
            code: room.code,
            owner_id: room.owner_id,
            max_participants: room.max_participants,
            participant_count,
            is_permanent: room.is_permanent,
            is_active: room.is_active,
            created_at: room.created_at,
        }
    })))
}

pub async fn delete_room(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path(room_id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    room_service::delete_room(&state.db, &room_id, &auth_user.id).await?;

    // Аудит лог
    audit_repo::create(
        &state.db,
        Some(&auth_user.id),
        "delete",
        "room",
        Some(&room_id),
        None,
        None,
    ).await?;

    Ok(Json(json!({
        "status": "success",
        "message": "Room deleted"
    })))
}

pub async fn join_by_code(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path(code): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let code = code.trim().to_ascii_uppercase();
    if !code.is_ascii() || !crate::utils::room_code::validate_room_code(&code) {
        return Err(AppError::Validation("Неверный формат кода комнаты".into()));
    }
    let room = crate::repository::room_repo::get_by_code(&state.db, &code)
        .await?
        .ok_or(AppError::RoomNotFound)?;
    join_room(State(state), auth_user, Path(room.id)).await
}

pub async fn join_room(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path(room_id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    let livekit = livekit_access(&room_id, &auth_user.id)?;
    let room = room_service::join_room(&state.db, &room_id, &auth_user.id).await?;
    let participant_count = crate::repository::room_repo::get_participant_count(&state.db, &room_id).await?;

    // Аудит лог
    audit_repo::create(
        &state.db,
        Some(&auth_user.id),
        "join",
        "room",
        Some(&room_id),
        None,
        None,
    ).await?;

    Ok(Json(json!({
        "status": "success",
        "livekit": livekit,
        "room": RoomResponse {
            id: room.id,
            name: room.name,
            code: room.code,
            owner_id: room.owner_id,
            max_participants: room.max_participants,
            participant_count,
            is_permanent: room.is_permanent,
            is_active: room.is_active,
            created_at: room.created_at,
        }
    })))
}

pub async fn leave_room(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path(room_id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    room_service::leave_room(&state.db, &room_id, &auth_user.id).await?;

    // Аудит лог
    audit_repo::create(
        &state.db,
        Some(&auth_user.id),
        "leave",
        "room",
        Some(&room_id),
        None,
        None,
    ).await?;

    Ok(Json(json!({
        "status": "success",
        "message": "Left room"
    })))
}

fn livekit_access(room_id: &str, user_id: &str) -> Result<serde_json::Value, AppError> {
    let required = |key| std::env::var(key).ok()
        .filter(|value| !value.trim().is_empty())
        .ok_or(AppError::MediaUnavailable);
    let url = required("ECHO_LIVEKIT_PUBLIC_URL").or_else(|_| required("LIVEKIT_URL"))?;
    if !url.starts_with("ws://") && !url.starts_with("wss://") {
        return Err(AppError::MediaUnavailable);
    }
    let key = required("LIVEKIT_API_KEY")?;
    let secret = required("LIVEKIT_API_SECRET")?;
    let now = chrono::Utc::now().timestamp();
    let claims = json!({
        "iss": key,
        "sub": user_id,
        "nbf": now,
        "exp": now + 300,
        "video": {
            "room": room_id, "roomJoin": true,
            "canPublish": true, "canSubscribe": true, "canPublishData": false
        }
    });
    let token = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(),
        &claims,
        &jsonwebtoken::EncodingKey::from_secret(secret.as_bytes()),
    )?;
    Ok(json!({ "url": url, "token": token }))
}