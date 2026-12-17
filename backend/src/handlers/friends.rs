use std::sync::Arc;
use axum::{extract::{Path, State}, Json};
use serde::{Deserialize, Serialize};
use crate::{error::AppError, middleware::AuthUser, state::AppState};

#[derive(Serialize, sqlx::FromRow)]
pub struct Friend {
    custom_status: String,
    id: String,
    username: String,
    nickname_color: Option<String>,
    tag_text: Option<String>,
    tag_color: Option<String>,
    discovery_badge: Option<String>,
    annual_badge: Option<String>,
    annual_badge_color: Option<String>,
    status: String,
    presence: String,
}

#[derive(Deserialize)]
pub struct FriendRequest {
    username: String,
}

pub async fn list(State(state): State<Arc<AppState>>, user: AuthUser) -> Result<Json<Vec<Friend>>, AppError> {
    let rows = sqlx::query_as::<_, Friend>(
        "SELECT u.id, u.username, u.nickname_color, u.tag_text, u.tag_color,
            (SELECT label FROM discovery_badges WHERE user_id = u.id) AS discovery_badge,
            (SELECT label FROM annual_badges WHERE user_id = u.id) AS annual_badge,
            (SELECT color FROM annual_badge_palette WHERE slot = 1) AS annual_badge_color,
            CASE WHEN f.accepted THEN u.custom_status ELSE '' END AS custom_status,
            CASE WHEN f.accepted AND u.heartbeat > unixepoch()-45 AND u.presence!='invisible' THEN u.presence ELSE 'offline' END AS presence,
            CASE WHEN f.accepted THEN 'friend'
                 WHEN f.requested_by = ?1 THEN 'outgoing' ELSE 'incoming' END AS status
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.user_low = ?1 THEN f.user_high ELSE f.user_low END
         WHERE (f.user_low = ?1 OR f.user_high = ?1) AND u.is_active = 1
         ORDER BY u.username",
    ).bind(&user.id).fetch_all(&state.db).await?;
    Ok(Json(rows))
}

pub async fn request(
    State(state): State<Arc<AppState>>, user: AuthUser, Json(input): Json<FriendRequest>,
) -> Result<axum::http::StatusCode, AppError> {
    let name = input.username.trim();
    if name.is_empty() || name.len() > 100 {
        return Err(AppError::Validation("Укажите ник пользователя".into()));
    }
    let id: String = sqlx::query_scalar("SELECT id FROM users WHERE username = ? AND is_active = 1")
        .bind(name).fetch_optional(&state.db).await?.ok_or(AppError::NotFound)?;
    if id == user.id {
        return Err(AppError::Validation("Нельзя добавить себя в друзья".into()));
    }
    super::safety::allowed(&state.db,&user.id,&id).await?;
    let (low, high) = pair(&user.id, &id);
    sqlx::query("INSERT INTO friendships (user_low, user_high, requested_by) SELECT ?1,?2,?3 WHERE NOT EXISTS(SELECT 1 FROM blocks WHERE min(owner,target)=?1 AND max(owner,target)=?2)
                 ON CONFLICT (user_low, user_high) DO NOTHING")
        .bind(low).bind(high).bind(&user.id).execute(&state.db).await?;
    Ok(axum::http::StatusCode::NO_CONTENT)
}

pub async fn accept(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(id): Path<String>,
) -> Result<axum::http::StatusCode, AppError> {
    let (low, high) = pair(&user.id, &id);
    let result = sqlx::query("UPDATE friendships SET accepted = 1
         WHERE user_low = ? AND user_high = ? AND requested_by = ?")
        .bind(low).bind(high).bind(&id).execute(&state.db).await?;
    if result.rows_affected() == 0 { return Err(AppError::NotFound); }
    Ok(axum::http::StatusCode::NO_CONTENT)
}

pub async fn remove(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(id): Path<String>,
) -> Result<axum::http::StatusCode, AppError> {
    let (low, high) = pair(&user.id, &id);
    sqlx::query("DELETE FROM friendships WHERE user_low = ? AND user_high = ?")
        .bind(low).bind(high).execute(&state.db).await?;
    Ok(axum::http::StatusCode::NO_CONTENT)
}

fn pair<'a>(a: &'a str, b: &'a str) -> (&'a str, &'a str) {
    if a < b { (a, b) } else { (b, a) }
}