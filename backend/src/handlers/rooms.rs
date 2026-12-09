use axum::{extract::{State, Json, Path, Query}, http::StatusCode};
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
            description: room.description,
            avatar: room.avatar,
            background: room.background,
            code: room.code,
            owner_id: room.owner_id,
            max_participants: room.max_participants,
            participant_count: 1,
            is_public: room.is_public,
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
            description: r.description,
            avatar: r.avatar,
            background: r.background,
            code: r.code,
            owner_id: r.owner_id,
            max_participants: r.max_participants,
            participant_count: 0, // Будет заполнено отдельно
            is_public: r.is_public,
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
    auth_user: AuthUser,
    Path(room_id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    require_visibility(&state, &auth_user, &room_id).await?;
    let room = room_service::get_room(&state.db, &room_id).await?;
    let participant_count = crate::repository::room_repo::get_participant_count(&state.db, &room_id).await?;

    Ok(Json(json!({
        "status": "success",
        "room": RoomResponse {
            id: room.id,
            name: room.name,
            description: room.description,
            avatar: room.avatar,
            background: room.background,
            code: room.code,
            owner_id: room.owner_id,
            max_participants: room.max_participants,
            participant_count,
            is_public: room.is_public,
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

#[derive(serde::Deserialize)]
pub struct JoinOptions {
    #[serde(default)]
    chat_only: bool,
}

pub async fn join_by_code(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path(code): Path<String>,
    Query(options): Query<JoinOptions>,
) -> Result<Json<serde_json::Value>, AppError> {
    let code = code.trim().to_ascii_uppercase();
    if !code.is_ascii() || !crate::utils::room_code::validate_room_code(&code) {
        return Err(AppError::Validation("Неверный формат кода комнаты".into()));
    }
    let room = crate::repository::room_repo::get_by_code(&state.db, &code)
        .await?
        .ok_or(AppError::RoomNotFound)?;
    require_channel_entry(&state, &auth_user, &room.id).await?;
    join_allowed(&state, &auth_user, &room.id, options.chat_only).await
}

pub async fn join_room(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path(room_id): Path<String>,
    Query(options): Query<JoinOptions>,
) -> Result<Json<serde_json::Value>, AppError> {
    require_visibility(&state, &auth_user, &room_id).await?;
    require_channel_entry(&state, &auth_user, &room_id).await?;
    join_allowed(&state, &auth_user, &room_id, options.chat_only).await
}

async fn require_channel_entry(state: &AppState, user: &AuthUser, room: &str) -> Result<(), AppError> {
    let allowed: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM rooms r WHERE r.id = ?1 AND
         (r.code_enabled = 1 OR r.owner_id = ?2
          OR EXISTS(SELECT 1 FROM participants p WHERE p.room_id = r.id AND p.user_id = ?2 AND p.is_banned = 0)
          OR EXISTS(SELECT 1 FROM channel_invitations i WHERE i.room_id = r.id AND i.user_id = ?2)))"
    ).bind(room).bind(&user.id).fetch_one(&state.db).await?;
    if !allowed { return Err(AppError::Forbidden); }
    Ok(())
}

pub async fn join_by_link(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(token): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    if uuid::Uuid::parse_str(&token).is_err() { return Err(AppError::RoomNotFound); }
    let link: Option<(String, bool)> = sqlx::query_as(
        "SELECT l.room_id, l.approval_required FROM channel_links l JOIN rooms r ON r.id=l.room_id
         WHERE l.token=? AND l.expires_at>unixepoch() AND r.is_active=1"
    ).bind(&token).fetch_optional(&state.db).await?;
    let (room, approval) = link.ok_or(AppError::RoomNotFound)?;
    if crate::repository::moderation_repo::is_user_banned(&state.db, &room, &user.id).await? {
        return Err(AppError::UserBanned);
    }
    if approval {
        let known: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM participants WHERE room_id=?1 AND user_id=?2 AND is_banned=0
             UNION ALL SELECT 1 FROM channel_invitations WHERE room_id=?1 AND user_id=?2)"
        ).bind(&room).bind(&user.id).fetch_one(&state.db).await?;
        if !known {
            let result = sqlx::query(
                "INSERT INTO channel_join_requests (room_id,user_id,token)
                 SELECT room_id,?,token FROM channel_links WHERE token=? AND expires_at>unixepoch()
                 ON CONFLICT(room_id,user_id) DO UPDATE SET token=excluded.token"
            ).bind(&user.id).bind(&token).execute(&state.db).await?;
            if result.rows_affected() != 1 { return Err(AppError::RoomNotFound); }
            return Ok(Json(json!({"pending":true})));
        }
    }
    join_allowed(&state, &user, &room, true).await
}

pub(crate) async fn join_allowed(
    state: &AppState,
    auth_user: &AuthUser,
    room_id: &str,
    chat_only: bool,
) -> Result<Json<serde_json::Value>, AppError> {
    let livekit = if chat_only {
        None
    } else {
        Some(livekit_access(room_id, &auth_user.id)?)
    };
    let room = room_service::join_room(&state.db, room_id, &auth_user.id).await?;
    let participant_count = crate::repository::room_repo::get_participant_count(&state.db, room_id).await?;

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
            description: room.description,
            avatar: room.avatar,
            background: room.background,
            code: room.code,
            owner_id: room.owner_id,
            max_participants: room.max_participants,
            participant_count,
            is_public: room.is_public,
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
async fn require_visibility(state: &AppState, auth_user: &AuthUser, room_id: &str) -> Result<(), AppError> {
    let allowed: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM rooms r WHERE r.id = ?1 AND r.is_active = 1 AND (
          r.is_public = 1 OR r.owner_id = ?2 OR
          EXISTS(SELECT 1 FROM channel_invitations i WHERE i.room_id = r.id AND i.user_id = ?2) OR
          EXISTS(SELECT 1 FROM participants p WHERE p.room_id = r.id AND p.user_id = ?2 AND p.is_banned = 0)
        ))",
    ).bind(room_id).bind(&auth_user.id).fetch_one(&state.db).await?;
    if !allowed { return Err(AppError::Forbidden); }
    Ok(())
}
