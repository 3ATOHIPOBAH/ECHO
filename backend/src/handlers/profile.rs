use std::sync::{Arc, OnceLock};
use axum::{extract::{Path, State}, Json};
use serde::{Deserialize, Serialize};
use chrono::{Datelike, NaiveDate};
use crate::{error::AppError, middleware::AuthUser, repository::participant_repo, state::AppState};

fn today() -> NaiveDate {
    (chrono::Utc::now() + chrono::Duration::hours(3)).date_naive()
}

pub(super) fn validate_birth_date(value: &str) -> Result<(), AppError> {
    validate_birth_date_on(value, today())
}

fn validate_birth_date_on(value: &str, today: NaiveDate) -> Result<(), AppError> {
    let date = NaiveDate::parse_from_str(value, "%Y-%m-%d").ok().filter(|date|
        date.format("%Y-%m-%d").to_string() == value && *date <= today && date.year() >= 1900)
        .ok_or_else(|| AppError::Validation("Укажите корректную дату рождения".into()))?;
    let years = 16_u32.saturating_sub(today.years_since(date).unwrap_or(0));
    if years > 0 {
        let word = match years { 1 => "год", 2..=4 => "года", _ => "лет" };
        return Err(AppError::Validation(format!("Подождите ещё {years} {word} для пользования сервисом.")));
    }
    Ok(())
}

#[cfg(test)]
mod birth_date_tests {
    use super::*;

    #[test]
    fn admits_users_on_their_sixteenth_birthday() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 11).unwrap();
        assert!(validate_birth_date_on("2010-12-11", today).is_ok());
        assert!(validate_birth_date_on("2006-12-11", today).is_ok());
        assert!(matches!(validate_birth_date_on("2010-12-12", today),
            Err(AppError::Validation(message)) if message.contains("1 год")));
        assert!(matches!(validate_birth_date_on("2012-12-11", today),
            Err(AppError::Validation(message)) if message.contains("2 года")));
    }

    #[test]
    fn rejects_invalid_and_future_dates() {
        let today = NaiveDate::from_ymd_opt(2026, 12, 11).unwrap();
        for date in ["2027-01-01", "2005-02-29", "2008-2-9", ""] {
            assert!(validate_birth_date_on(date, today).is_err());
        }
    }
}

#[derive(Serialize)]
pub struct Birthday {
    has_birth_date: bool,
    is_birthday: bool,
    username: String,
}

pub async fn birthday(State(state): State<Arc<AppState>>, user: AuthUser) -> Result<Json<Birthday>, AppError> {
    let (birth_date, username): (Option<String>, String) =
        sqlx::query_as("SELECT birth_date, username FROM users WHERE id = ?")
            .bind(user.id).fetch_one(&state.db).await?;
    let today = today();
    let is_birthday = birth_date.as_deref().and_then(|date| NaiveDate::parse_from_str(date, "%Y-%m-%d").ok())
        .is_some_and(|date| date.month() == today.month() && date.day() == today.day()
            || date.month() == 2 && date.day() == 29 && today.month() == 2 && today.day() == 28
                && NaiveDate::from_ymd_opt(today.year(), 2, 29).is_none());
    Ok(Json(Birthday { has_birth_date: birth_date.is_some(), is_birthday, username }))
}

#[derive(Deserialize)]
pub struct BirthDateInput { birth_date: String }

pub async fn set_birth_date(
    State(state): State<Arc<AppState>>, user: AuthUser, Json(input): Json<BirthDateInput>,
) -> Result<Json<Birthday>, AppError> {
    validate_birth_date(&input.birth_date)?;
    let changed = sqlx::query("UPDATE users SET birth_date = ? WHERE id = ? AND birth_date IS NULL")
        .bind(input.birth_date).bind(&user.id).execute(&state.db).await?.rows_affected();
    if changed == 0 { return Err(AppError::Validation("Дата рождения уже указана".into())); }
    birthday(State(state), user).await
}

pub(super) fn valid_avatar(avatar: &str) -> bool {
    if let Some(data)=avatar.strip_prefix("data:image/gif;base64,") {
        use base64::{Engine,engine::general_purpose::STANDARD};
        return data.len()<=350_000 && STANDARD.decode(data).is_ok_and(|bytes|{
            bytes.len()>13 && matches!(&bytes[..6],b"GIF87a"|b"GIF89a")
            && (1..=512).contains(&u16::from_le_bytes([bytes[6],bytes[7]]))
            && (1..=512).contains(&u16::from_le_bytes([bytes[8],bytes[9]]))
            && bytes.last()==Some(&0x3b)
        });
    }
    avatar.len() <= 180_000 && avatar.strip_prefix("data:image/png;base64,")
        .is_some_and(|body| body.starts_with("iVBORw0KGgo") && body.bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'+' | b'/' | b'=')))
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Profile {
    #[sqlx(default)]
    custom_status: String,
    #[sqlx(default)]
    presence: Option<String>,
    id: String,
    username: String,
    frame:String,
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
    let profile = sqlx::query_as::<_, Profile>("SELECT id, username, avatar, frame, nickname_color, tag_text, tag_color, (SELECT label FROM discovery_badges WHERE user_id = users.id) AS discovery_badge,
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
         RETURNING id, username, avatar, frame, nickname_color, tag_text, tag_color,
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
        "SELECT u.id, u.username, u.avatar, u.frame, u.nickname_color, u.tag_text, u.tag_color,
                u.custom_status, CASE WHEN u.heartbeat > unixepoch()-45 AND u.presence!='invisible' THEN u.presence ELSE 'offline' END AS presence,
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

#[derive(Deserialize)]
pub struct Appearance {
    bio:String,
    banner:Option<String>,
    frame:String,
}

pub async fn customize(State(state):State<Arc<AppState>>, user:AuthUser, Json(input):Json<Appearance>)
    ->Result<axum::http::StatusCode,AppError>{
    use base64::{Engine,engine::general_purpose::STANDARD};
    if input.bio.chars().count()>300 || !matches!(input.frame.as_str(),"none"|"aurora"|"gold"|"ice") {
        return Err(AppError::Validation("Проверьте описание и рамку".into()));
    }
    if let Some(banner)=input.banner.as_deref() {
        let valid=banner.len()<450_000 && banner.strip_prefix("data:image/jpeg;base64,")
            .and_then(|s|STANDARD.decode(s).ok()).is_some_and(|b|b.starts_with(&[255,216,255]));
        if !valid {return Err(AppError::Validation("Неверный формат баннера".into()))}
    }
    sqlx::query("UPDATE users SET bio=?,banner=?,frame=? WHERE id=?")
        .bind(input.bio.trim()).bind(input.banner).bind(input.frame).bind(user.id).execute(&state.db).await?;
    Ok(axum::http::StatusCode::NO_CONTENT)
}

pub async fn card(State(state):State<Arc<AppState>>, user:AuthUser, Path(id):Path<String>)
    ->Result<Json<serde_json::Value>,AppError>{
    let (custom_status,name,avatar,bio,banner,frame,early,color):(String,String,Option<String>,String,Option<String>,String,bool,Option<String>)=
        sqlx::query_as("SELECT custom_status,username,avatar,bio,banner,frame,early,nickname_color FROM users WHERE id=? AND is_active=1")
            .bind(&id).fetch_optional(&state.db).await?.ok_or(AppError::NotFound)?;
    let mut badges=Vec::new();
    if super::social::admin(&id){badges.push("Администратор");}
    if std::env::var("ECHO_DEVELOPER_IDS").unwrap_or_default().split(',').any(|v|v.trim()==id){badges.push("Разработчик");}
    if early {badges.push("Ранний пользователь");}
    let (friends,messages,channels):(i64,i64,i64)=sqlx::query_as("SELECT
        (SELECT count(*) FROM friendships WHERE accepted=1 AND ?1 IN (user_low,user_high)),
        (SELECT count(*) FROM room_messages WHERE user_id=?1 AND deleted=0),
        (SELECT count(*) FROM rooms WHERE owner_id=?1 AND is_permanent=1 AND is_active=1)")
        .bind(&id).fetch_one(&state.db).await?;
    let mut achievements=Vec::new();
    if friends>0 {achievements.push("Первый друг");}
    if messages>0 {achievements.push("Первое сообщение");}
    if messages>=100 {achievements.push("100 сообщений");}
    if channels>0 {achievements.push("Создатель канала");}
    let collection=if user.id==id {super::channel::collection(&state.db,&id).await?} else {Vec::new()};
    Ok(Json(serde_json::json!({ "custom_status":custom_status,"name":name,"color":color,"avatar":avatar,"bio":bio,"banner":banner,
        "frame":frame,"badges":badges,"achievements":achievements,"collection":collection })))
}
