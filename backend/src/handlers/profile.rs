use std::sync::{Arc, OnceLock};
use axum::{extract::{Path, State}, Json};
use serde::{Deserialize, Serialize};
use crate::{error::AppError, middleware::AuthUser, repository::participant_repo, state::AppState};

pub(super) fn valid_avatar(avatar: &str) -> bool {
    avatar.len() <= 180_000 && avatar.strip_prefix("data:image/png;base64,")
        .is_some_and(|body| body.starts_with("iVBORw0KGgo") && body.bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'/' | b'=')))
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Profile {
    id: String,
    username: String,
    avatar: Option<String>,
    nickname_color: Option<String>,
    tag_text: Option<String>,
    tag_color: Option<String>,
    discovery_badge: Option<String>,
    annual_badge: Option<String>,
    annual_badge_color: Option<String>,
}

#[derive(Deserialize)]
pub struct ProfileUpdate {
    username: String,
    avatar: Option<String>,
    nickname_color: Option<String>,
    tag_text: Option<String>,
    tag_color: Option<String>,
}

#[derive(Serialize)]
pub struct Me {
    user: Profile,
    email: String,
    discoveries: usize,
}

pub async fn me(State(state): State<Arc<AppState>>, user: AuthUser) -> Result<Json<Me>, AppError> {
    let profile = sqlx::query_as::<_, Profile>("SELECT id, username, avatar, nickname_color, tag_text, tag_color, (SELECT label FROM discovery_badges WHERE user_id = users.id) AS discovery_badge,
        (SELECT label FROM annual_badges WHERE user_id = users.id) AS annual_badge,
        (SELECT color FROM annual_badge_palette WHERE slot = 1) AS annual_badge_color FROM users WHERE id = ?")
        .bind(&user.id).fetch_one(&state.db).await?;
    let discoveries = super::channel::discovery_count(&state.db, &user.id).await?;
    Ok(Json(Me { user: profile, email: user.email, discoveries }))
}

pub async fn update(
    State(state): State<Arc<AppState>>, user: AuthUser, Json(input): Json<ProfileUpdate>,
) -> Result<Json<Me>, AppError> {
    let name = input.username.trim();
    if !(3..=32).contains(&name.chars().count()) || name.chars().any(char::is_control) {
        return Err(AppError::Validation("Ник должен содержать от 3 до 32 символов".into()));
    }
    if let Some(avatar) = &input.avatar {
        if !valid_avatar(avatar) {
            return Err(AppError::Validation("Аватар должен быть компактным изображением PNG".into()));
        }
    }
    let color = input.nickname_color.as_deref().map(str::trim);
    if color.is_some_and(|value| !value.is_empty() &&
        !(value.len() == 7 && value.starts_with('#') && value.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)))
    {
        return Err(AppError::Validation("Укажите цвет в формате #RRGGBB".into()));
    }
    let color = color.map(str::to_ascii_uppercase);
    let tag = input.tag_text.as_deref().map(str::trim);
    if tag.is_some_and(|text| text.chars().count() > 20 || text.chars().any(|c|
        c.is_control() || matches!(c, '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}')))
    {
        return Err(AppError::Validation("Тег может содержать до 20 видимых символов".into()));
    }
    if tag.zip(crate::services::price_quote::badge_label()).is_some_and(|(tag, badge)| tag.eq_ignore_ascii_case(&badge)) {
        return Err(AppError::Validation("Этот текст тега зарезервирован".into()));
    }
    let tag_color = input.tag_color.as_deref().map(str::trim);
    if tag_color.is_some_and(|value| !(value.len() == 7 && value.starts_with('#') &&
        value.as_bytes()[1..].iter().all(u8::is_ascii_hexdigit)))
    {
        return Err(AppError::Validation("Укажите цвет тега в формате #RRGGBB".into()));
    }
    let tag_color = tag_color.map(str::to_ascii_uppercase);
    let result = sqlx::query_as::<_, Profile>(
        "UPDATE users
         SET username = ?1, avatar = ?2, updated_at = datetime('now'),
             nickname_color = CASE WHEN ?3 IS NULL THEN nickname_color ELSE NULLIF(?3, '') END,
             tag_text = CASE WHEN ?4 IS NULL THEN tag_text ELSE NULLIF(?4, '') END,
             tag_color = CASE WHEN ?4 IS NULL THEN tag_color WHEN ?4 = '' THEN NULL ELSE coalesce(?5, tag_color, '#B9A6FF') END
         WHERE id = ?6
         RETURNING id, username, avatar, nickname_color, tag_text, tag_color,
             (SELECT label FROM discovery_badges WHERE user_id = users.id) AS discovery_badge,
        (SELECT label FROM annual_badges WHERE user_id = users.id) AS annual_badge,
        (SELECT color FROM annual_badge_palette WHERE slot = 1) AS annual_badge_color",
    ).bind(name).bind(&input.avatar).bind(color).bind(tag).bind(tag_color)
        .bind(&user.id).fetch_one(&state.db).await;
    let profile = match result {
        Err(sqlx::Error::Database(error)) if error.is_unique_violation() => {
            return Err(AppError::Validation("Такой ник уже занят".into()));
        }
        other => other?,
    };
    let discoveries = super::channel::discovery_count(&state.db, &user.id).await?;
    Ok(Json(Me { user: profile, email: user.email, discoveries }))
}

pub async fn participants(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room_id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    if !participant_repo::is_user_in_room(&state.db, &room_id, &user.id).await? {
        return Err(AppError::Forbidden);
    }
    let users = sqlx::query_as::<_, Profile>(
        "SELECT u.id, u.username, u.avatar, u.nickname_color, u.tag_text, u.tag_color,
                (SELECT label FROM discovery_badges WHERE user_id = u.id) AS discovery_badge,
                (SELECT label FROM annual_badges WHERE user_id = u.id) AS annual_badge,
                (SELECT color FROM annual_badge_palette WHERE slot = 1) AS annual_badge_color FROM participants p
         JOIN users u ON u.id = p.user_id
         JOIN rooms r ON r.id = p.room_id
         WHERE p.room_id = ? AND p.is_banned = 0 AND u.is_active = 1 AND r.is_active = 1
           AND (r.is_permanent = 1 OR p.left_at IS NULL)
         ORDER BY u.username COLLATE NOCASE, u.id",
    ).bind(&room_id).fetch_all(&state.db).await?;
    let voice = voice_members(&room_id).await;
    Ok(Json(serde_json::json!({ "participants": users, "voice": voice })))
}
#[derive(Deserialize)]
struct VoiceMembers {
    #[serde(default)]
    participants: Vec<VoiceMember>,
}

#[derive(Deserialize)]
struct VoiceMember {
    identity: String,
    state: String,
}

async fn voice_members(room_id: &str) -> Option<Vec<String>> {
    static HTTP: OnceLock<reqwest::Client> = OnceLock::new();
    let url = std::env::var("ECHO_LIVEKIT_PUBLIC_URL")
        .or_else(|_| std::env::var("LIVEKIT_URL")).ok()?;
    let base = if let Some(host) = url.strip_prefix("wss://") {
        format!("https://{host}")
    } else {
        format!("http://{}", url.strip_prefix("ws://")?)
    };
    let key = std::env::var("LIVEKIT_API_KEY").ok()?;
    let secret = std::env::var("LIVEKIT_API_SECRET").ok()?;
    let now = chrono::Utc::now().timestamp();
    let claims = serde_json::json!({
        "iss": key, "nbf": now, "exp": now + 30,
        "video": { "room": room_id, "roomAdmin": true }
    });
    let token = jsonwebtoken::encode(
        &jsonwebtoken::Header::default(), &claims,
        &jsonwebtoken::EncodingKey::from_secret(secret.as_bytes()),
    ).ok()?;
    let response = HTTP.get_or_init(reqwest::Client::new)
        .post(format!("{}/twirp/livekit.RoomService/ListParticipants", base.trim_end_matches('/')))
        .timeout(std::time::Duration::from_secs(2))
        .bearer_auth(token)
        .json(&serde_json::json!({ "room": room_id }))
        .send().await.ok()?;
    if response.status() == reqwest::StatusCode::NOT_FOUND {
        return Some(Vec::new());
    }
    let members = response.error_for_status().ok()?.json::<VoiceMembers>().await.ok()?;
    Some(members.participants.into_iter()
        .filter(|member| member.state == "ACTIVE")
        .map(|member| member.identity)
        .collect())
}
