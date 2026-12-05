use std::sync::Arc;
use axum::{extract::{Path, State}, Json};
use serde::{Deserialize, Serialize};
use crate::{error::AppError, middleware::AuthUser, repository::participant_repo, state::AppState};

#[derive(Serialize, sqlx::FromRow)]
pub struct Profile {
    id: String,
    username: String,
    avatar: Option<String>,
}

#[derive(Deserialize)]
pub struct ProfileUpdate {
    username: String,
    avatar: Option<String>,
}

#[derive(Serialize)]
pub struct Me {
    user: Profile,
    email: String,
}

pub async fn me(State(state): State<Arc<AppState>>, user: AuthUser) -> Result<Json<Me>, AppError> {
    let profile = sqlx::query_as::<_, Profile>("SELECT id, username, avatar FROM users WHERE id = ?")
        .bind(&user.id).fetch_one(&state.db).await?;
    Ok(Json(Me { user: profile, email: user.email }))
}

pub async fn update(
    State(state): State<Arc<AppState>>, user: AuthUser, Json(input): Json<ProfileUpdate>,
) -> Result<Json<Me>, AppError> {
    let name = input.username.trim();
    if !(3..=32).contains(&name.chars().count()) || name.chars().any(char::is_control) {
        return Err(AppError::Validation("Ник должен содержать от 3 до 32 символов".into()));
    }
    if let Some(avatar) = &input.avatar {
        let valid = avatar.len() <= 180_000 && avatar.strip_prefix("data:image/png;base64,")
            .is_some_and(|body| body.starts_with("iVBORw0KGgo") && body.bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'/' | b'=')));
        if !valid {
            return Err(AppError::Validation("Аватар должен быть компактным изображением PNG".into()));
        }
    }
    let result = sqlx::query_as::<_, Profile>(
        "UPDATE users SET username = ?, avatar = ?, updated_at = datetime('now') WHERE id = ?
         RETURNING id, username, avatar",
    ).bind(name).bind(&input.avatar).bind(&user.id).fetch_one(&state.db).await;
    let profile = match result {
        Err(sqlx::Error::Database(error)) if error.is_unique_violation() => {
            return Err(AppError::Validation("Такой ник уже занят".into()));
        }
        other => other?,
    };
    Ok(Json(Me { user: profile, email: user.email }))
}

pub async fn participants(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room_id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    if !participant_repo::is_user_in_room(&state.db, &room_id, &user.id).await? {
        return Err(AppError::Forbidden);
    }
    let users = sqlx::query_as::<_, Profile>(
        "SELECT u.id, u.username, u.avatar FROM participants p
         JOIN users u ON u.id = p.user_id
         JOIN rooms r ON r.id = p.room_id
         WHERE p.room_id = ? AND p.left_at IS NULL AND r.is_active = 1",
    ).bind(room_id).fetch_all(&state.db).await?;
    Ok(Json(serde_json::json!({ "participants": users })))
}