use axum::{extract::{State, Json, Path}, http::StatusCode};
use serde_json::json;
use std::sync::Arc;
use crate::state::AppState;
use crate::models::room::{CreateRoomRequest, JoinRoomRequest, RoomResponse};
use crate::services::room_service;
use crate::middleware::auth_middleware::AuthUser;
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
            is_active: room.is_active,
            created_at: room.created_at,
        }
    })))
}

pub async fn list_rooms(
    State(state): State<Arc<AppState>>,
) -> Result<Json<serde_json::Value>, AppError> {
    let rooms = room_service::list_rooms(&state.db).await?;

    let room_responses: Vec<RoomResponse> = rooms.into_iter().map(|r| {
        RoomResponse {
            id: r.id,
            name: r.name,
            code: r.code,
            owner_id: r.owner_id,
            max_participants: r.max_participants,
            participant_count: 0, // Будет заполнено отдельно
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

pub async fn join_room(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path(room_id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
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
        "room": RoomResponse {
            id: room.id,
            name: room.name,
            code: room.code,
            owner_id: room.owner_id,
            max_participants: room.max_participants,
            participant_count,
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