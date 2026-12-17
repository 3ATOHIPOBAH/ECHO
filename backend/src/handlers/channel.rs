use std::sync::Arc;
use axum::{extract::{Path, Query, State}, http::StatusCode, Json};
use serde::{Deserialize, Serialize};
use base64::{engine::general_purpose::STANDARD, Engine as _};
use sqlx::SqlitePool;
use crate::{error::AppError, middleware::AuthUser, state::AppState};

#[derive(Deserialize)]
pub struct History {
    pinned: Option<bool>,
    before: Option<i64>,
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Message {
    pinned: bool,
    can_pin: bool,
    deleted: bool,
    edited: bool,
    reactions: String,
    poll: Option<String>,
    votes: String,
    choice: Option<i64>,
    id: i64,
    user_id: String,
    username: String,
    nickname_color: Option<String>,
    tag_text: Option<String>,
    tag_color: Option<String>,
    discovery_badge: Option<String>,
    annual_badge: Option<String>,
    annual_badge_color: Option<String>,
    body: String,
    created_at: String,
    attachment_name: Option<String>,
    attachment_size: Option<i64>,
    ai_reply: Option<String>,
    reply_to: Option<i64>,
    reply_username: Option<String>,
    reply_color: Option<String>,
    reply_body: Option<String>,
    reply_attachment_name: Option<String>,
}

#[derive(Deserialize)]
pub struct AttachmentInput {
    name: String,
    base64: String,
}

#[derive(Deserialize)]
pub struct MessageInput {
    body: String,
    attachment: Option<AttachmentInput>,
    poll: Option<Vec<String>>,
    reply_to: Option<i64>,
}

pub(super) async fn require_member(db: &SqlitePool, room: &str, user: &str) -> Result<(), AppError> {
    let found: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM participants p JOIN rooms r ON r.id = p.room_id
         WHERE r.id = ? AND r.is_active = 1 AND p.user_id = ? AND p.left_at IS NULL AND p.is_banned = 0)",
    ).bind(room).bind(user).fetch_one(db).await?;
    if found { Ok(()) } else { Err(AppError::Forbidden) }
}

pub async fn history(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
    Query(query): Query<History>,
) -> Result<Json<Vec<Message>>, AppError> {
    let room = super::social::scope(&state.db, &room, &user.id).await?;
    let (messages_table,files_table) = super::social::tables(&room);
    let can_pin = room.starts_with("dm:") || super::social::admin(&user.id) ||
        sqlx::query_scalar::<_,bool>("SELECT EXISTS(SELECT 1 FROM rooms WHERE id=? AND owner_id=?)")
            .bind(&room).bind(&user.id).fetch_one(&state.db).await?;
    let query_sql = "SELECT m.pinned,?4 AS can_pin,m.deleted,m.edited,m.poll,
                (SELECT json_group_array(choice) FROM poll_votes WHERE scope=m.room_id AND message_id=m.id) AS votes,
                (SELECT choice FROM poll_votes WHERE scope=m.room_id AND message_id=m.id AND voter=?3) AS choice,
                (SELECT json_group_array(json_array(emoji,user_id)) FROM chat_reactions c
                 WHERE c.scope=m.room_id AND c.message_id=m.id) AS reactions,
                m.id, m.user_id, u.username, u.nickname_color, u.tag_text, u.tag_color,
                (SELECT label FROM discovery_badges WHERE user_id = u.id) AS discovery_badge,
                (SELECT label FROM annual_badges WHERE user_id = u.id) AS annual_badge,
                (SELECT color FROM annual_badge_palette WHERE slot = 1) AS annual_badge_color,
                CASE WHEN a.message_id IS NOT NULL AND m.body = char(32) THEN '' ELSE m.body END AS body,
                m.created_at AS created_at, a.name AS attachment_name, length(a.data) AS attachment_size, m.ai_reply,
                original.id AS reply_to, author.username AS reply_username, author.nickname_color AS reply_color,
                substr(NULLIF(trim(original.body), ''), 1, 180) AS reply_body, file.name AS reply_attachment_name
         FROM room_messages m JOIN users u ON u.id = m.user_id
         LEFT JOIN room_attachments a ON a.message_id = m.id
         LEFT JOIN room_messages original ON original.id = m.reply_to AND original.room_id = m.room_id AND original.deleted=0 AND NOT EXISTS(SELECT 1 FROM blocks WHERE owner=?3 AND target=original.user_id)
         LEFT JOIN users author ON author.id = original.user_id
         LEFT JOIN room_attachments file ON file.message_id = original.id
         WHERE m.room_id = ?1 AND m.id < ?2 /*pins*/ AND NOT EXISTS(SELECT 1 FROM blocks WHERE owner=?3 AND target=m.user_id)
         ORDER BY m.id DESC LIMIT 50"
        .replace("/*pins*/", if query.pinned.unwrap_or(false) {"AND m.pinned=1 AND m.deleted=0"} else {""})
        .replace("room_messages", messages_table).replace("room_attachments",files_table);
    let mut messages = sqlx::query_as::<_, Message>(&query_sql).bind(room).bind(query.before.unwrap_or(i64::MAX)).bind(&user.id).bind(can_pin).fetch_all(&state.db).await?;
    messages.reverse();
    Ok(Json(messages))
}

pub async fn send(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
    Json(input): Json<MessageInput>,
) -> Result<StatusCode, AppError> {
    const FILE_LIMIT: usize = 5 * 1024 * 1024;
    let body = input.body.trim();
    if body.chars().count() > 2000 || (body.is_empty() && input.attachment.is_none()) {
        return Err(AppError::Validation("Введите сообщение до 2000 символов или выберите файл".into()));
    }
    let key = super::social::scope(&state.db, &room, &user.id).await?;
    let poll = if let Some(options) = input.poll {
        let options:Vec<_> = options.iter().map(|s|s.trim()).collect();
        let unique:std::collections::HashSet<_> = options.iter().map(|s|s.to_lowercase()).collect();
        if !(2..=8).contains(&options.len()) || unique.len()!=options.len()
            || options.iter().any(|s|s.is_empty() || s.chars().count()>80)
            || body.is_empty() || body.chars().count()>200 || ai_prompt(body).is_some() || input.attachment.is_some() {
            return Err(AppError::Validation("Нужны вопрос и от 2 до 8 разных вариантов".into()));
        }
        Some(serde_json::to_string(&options)?)
    } else {None};
    let attachment = input.attachment.map(|file| {
        let name = file.name.trim();
        if name.is_empty() || name.chars().count() > 140 || matches!(name, "." | "..")
            || name.chars().any(|c| c.is_control() || c as u32 == 92
                || matches!(c, '/' | ':' | '<' | '>' | '"' | '|' | '?' | '*' | '\u{202e}' | '\u{202d}'))
            || file.base64.len() > FILE_LIMIT.div_ceil(3) * 4
        {
            return Err(AppError::Validation("Неверное имя или размер файла".into()));
        }
        let bytes = STANDARD.decode(file.base64)
            .ok().filter(|bytes| !bytes.is_empty() && bytes.len() <= FILE_LIMIT)
            .ok_or_else(|| AppError::Validation("Размер файла должен быть от 1 байта до 5 МБ".into()))?;
        Ok((name.to_owned(), bytes))
    }).transpose()?;

    if let Some(peer) = room.strip_prefix("dm:") {
        let mut tx=state.db.begin().await?;
        let mid:i64=sqlx::query_scalar("INSERT INTO direct_messages(room_id,user_id,recipient,body,created_at,reply_to)
            SELECT ?1,?2,?3,?4,?5,?6 WHERE (?6 IS NULL OR EXISTS (SELECT 1 FROM direct_messages WHERE room_id=?1 AND id=?6 AND deleted=0))
            AND EXISTS (SELECT 1 FROM friendships WHERE user_low=min(?2,?3) AND user_high=max(?2,?3) AND accepted=1) RETURNING id")
            .bind(&key).bind(&user.id).bind(peer).bind(body).bind(chrono::Utc::now().to_rfc3339()).bind(input.reply_to)
            .fetch_optional(&mut *tx).await?.ok_or(AppError::Forbidden)?;
        if let Some(options)=poll {
            sqlx::query("UPDATE direct_messages SET poll=? WHERE id=?").bind(options).bind(mid).execute(&mut *tx).await?;
        }
        if let Some((name,data))=attachment {
            sqlx::query("INSERT INTO direct_attachments VALUES (?,?,?)").bind(mid).bind(name).bind(data).execute(&mut *tx).await?;
        }
        sqlx::query("DELETE FROM chat_typing WHERE scope=? AND user_id=?").bind(&key).bind(&user.id).execute(&mut *tx).await?;
        tx.commit().await?;
        return Ok(StatusCode::CREATED);
    }
    if let Some(reply_to) = input.reply_to {
        let exists: bool = sqlx::query_scalar(
            "SELECT EXISTS(SELECT 1 FROM room_messages WHERE deleted=0 AND id = ? AND room_id = ?)",
        ).bind(reply_to).bind(&room).fetch_one(&state.db).await?;
        if !exists {
            return Err(AppError::Validation("Сообщение для ответа недоступно".into()));
        }
    }
    let prompt = ai_prompt(body);
    let price_requested = attachment.is_none() && crate::services::price_quote::requested(prompt);
    let fixed = attachment.is_none().then(|| configured_reply(prompt)).flatten();
    let annual_badge = fixed.and_then(|_| annual_badge_for(prompt));
    let ai_reply = if price_requested {
        Some(crate::services::price_quote::reply().await)
    } else if let Some(reply) = fixed {
        Some(reply.clone())
    } else if let Some(prompt) = prompt {
        if prompt.is_empty() || attachment.is_some() {
            return Err(AppError::Validation("Напиши /ai и вопрос без вложения".into()));
        }
        let ai = state.ai.as_ref().ok_or(AppError::AiDisabled)?;
        let _slot = ai.acquire()?;
        let reserved = sqlx::query(
            "UPDATE rooms SET ai_last_request_at = unixepoch()
             WHERE id = ? AND is_active = 1
               AND (ai_last_request_at IS NULL OR ai_last_request_at <= unixepoch() - 12)",
        ).bind(&room).execute(&state.db).await?;
        if reserved.rows_affected() != 1 {
            return Err(AppError::AiBusy);
        }
        Some(ai.reply(prompt).await?)
    } else {
        None
    };
    let mut transaction = state.db.begin().await?;
    let message: Option<i64> = sqlx::query_scalar(
        "INSERT INTO room_messages (room_id, user_id, body, created_at, ai_reply, reply_to)
         SELECT r.id, p.user_id, ?1, ?2, ?3, ?4 FROM rooms r JOIN participants p ON p.room_id = r.id
         WHERE r.id = ?5 AND r.is_active = 1 AND p.user_id = ?6 AND p.left_at IS NULL AND p.is_banned = 0
           AND (?4 IS NULL OR EXISTS (SELECT 1 FROM room_messages WHERE id = ?4 AND room_id = r.id))
         RETURNING id",
    ).bind(if body.is_empty() { " " } else { body })
        .bind(chrono::Utc::now().to_rfc3339()).bind(ai_reply).bind(input.reply_to)
        .bind(&room).bind(&user.id).fetch_optional(&mut *transaction).await?;
    let id = message.ok_or(AppError::Forbidden)?;
    if let Some(options)=poll {
        sqlx::query("UPDATE room_messages SET poll=? WHERE id=?").bind(options).bind(id).execute(&mut *transaction).await?;
    }
    if let Some(label) = annual_badge {
        sqlx::query("INSERT INTO annual_badges (user_id,label) VALUES (?,?) ON CONFLICT(user_id) DO NOTHING")
            .bind(&user.id).bind(label).execute(&mut *transaction).await?;
    }
    if price_requested {
        if let Some(label) = crate::services::price_quote::badge_label() {
            let award = sqlx::query("INSERT INTO discovery_badges (slot, user_id, label) VALUES (1, ?, ?) ON CONFLICT(slot) DO NOTHING")
                .bind(&user.id).bind(&label).execute(&mut *transaction).await?;
            if award.rows_affected() == 1 {
                sqlx::query("UPDATE room_messages SET ai_reply = ai_reply || ? WHERE id = ?")
                    .bind(format!("\nПервый нашедший получает знак {label}.")).bind(id).execute(&mut *transaction).await?;
            }
        }
    }
    if let Some((name, bytes)) = attachment {
        sqlx::query("INSERT INTO room_attachments (message_id, name, data) VALUES (?, ?, ?)")
            .bind(id).bind(name).bind(bytes).execute(&mut *transaction).await?;
    }
    if body.contains('@') && ai_prompt(body).is_none() {
        let members: Vec<(String, String)> = sqlx::query_as(
            "SELECT u.id, u.username FROM participants p JOIN users u ON u.id = p.user_id
             JOIN rooms r ON r.id = p.room_id
             WHERE p.room_id = ? AND r.is_permanent = 1 AND p.is_banned = 0 AND u.is_active = 1 AND u.id != ?"
        ).bind(&room).bind(&user.id).fetch_all(&mut *transaction).await?;
        for (mentioned, username) in members {
            if mentions(body, &username) {
                sqlx::query("INSERT INTO channel_mentions (message_id, user_id) VALUES (?, ?)")
                    .bind(id).bind(mentioned).execute(&mut *transaction).await?;
            }
        }
    }
    if let Some(reply_to) = input.reply_to {
        sqlx::query(
            "INSERT INTO channel_mentions (message_id, user_id)
             SELECT ?, original.user_id FROM room_messages original JOIN rooms r ON r.id = original.room_id
             WHERE original.id = ? AND r.is_permanent = 1 AND original.user_id != ?
             ON CONFLICT(message_id, user_id) DO NOTHING"
        ).bind(id).bind(reply_to).bind(&user.id).execute(&mut *transaction).await?;
    }
    sqlx::query("DELETE FROM chat_typing WHERE scope=? AND user_id=?").bind(&room).bind(&user.id).execute(&mut *transaction).await?;
    transaction.commit().await?;
    Ok(StatusCode::CREATED)
}

fn configured_reply(prompt: Option<&str>) -> Option<&'static String> {
    use std::{collections::HashMap, sync::OnceLock};
    static REPLIES: OnceLock<HashMap<String, String>> = OnceLock::new();
    let key = command_key(prompt?);
    REPLIES.get_or_init(|| {
        std::env::var("ECHO_AI_FIXED_REPLIES").ok().and_then(|value| serde_json::from_str(&value).ok())
            .unwrap_or_default()
    }).get(&key)
}

fn command_key(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

pub(super) async fn discovery_count(db: &SqlitePool, user_id: &str) -> Result<usize, AppError> {
    Ok(collection(db,user_id).await?.len())
}
pub(super) async fn collection(db:&SqlitePool,user_id:&str)->Result<Vec<String>, AppError>{
    let replies = sqlx::query_as::<_, (String, String)>(
        "SELECT body, ai_reply FROM room_messages WHERE user_id = ? AND ai_reply IS NOT NULL",
    ).bind(user_id).fetch_all(db).await?;
    let mut found = std::collections::HashSet::new();
    for (body, reply) in replies {
        let Some(prompt) = ai_prompt(&body) else { continue; };
        if crate::services::price_quote::requested(Some(prompt)) &&
            (reply.contains(" USD · CoinPaprika, ") || reply.starts_with("Котировка временно недоступна.")) {
            found.insert(command_key(prompt));
        } else if configured_reply(Some(prompt)).is_some_and(|expected| expected == &reply) {
            found.insert(command_key(prompt));
        }
    }
    use sha2::{Digest,Sha256};
    let mut ids:Vec<_>=found.into_iter().map(|key|format!("{:x}",Sha256::digest(key.as_bytes()))[..8].to_owned()).collect();
    ids.sort();
    Ok(ids)
}

fn annual_badge_for(prompt: Option<&str>) -> Option<String> {
    let trigger = std::env::var("ECHO_ANNUAL_TRIGGER").ok()?;
    if trigger.trim().is_empty() || command_key(prompt?) != command_key(&trigger) { return None; }
    let label = std::env::var("ECHO_ANNUAL_BADGE").ok()?;
    (!label.trim().is_empty() && label.chars().count() <= 20 && !label.chars().any(char::is_control))
        .then_some(label)
}

fn ai_prompt(body: &str) -> Option<&str> {
    let end = body.find(char::is_whitespace).unwrap_or(body.len());
    (&body[..end] == "/ai").then(|| body[end..].trim_start())
}

pub async fn download(
    State(state): State<Arc<AppState>>, user: AuthUser, Path((room, id)): Path<(String, i64)>,
) -> Result<impl axum::response::IntoResponse, AppError> {
    let room = super::social::scope(&state.db,&room,&user.id).await?;
    let (m,f)=super::social::tables(&room);
    let bytes: Vec<u8> = sqlx::query_scalar(
        &format!("SELECT a.data FROM {f} a JOIN {m} m ON m.id = a.message_id
         WHERE m.room_id = ? AND m.id = ? AND m.deleted=0 AND NOT EXISTS(SELECT 1 FROM blocks WHERE owner=? AND target=m.user_id)"),
    ).bind(room).bind(id).bind(&user.id).fetch_optional(&state.db).await?.ok_or(AppError::NotFound)?;
    Ok(([
        ("content-type", "application/octet-stream"),
        ("content-disposition", "attachment"),
        ("cache-control", "no-store"),
        ("x-content-type-options", "nosniff"),
    ], bytes))
}
pub async fn wallpaper(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
) -> Result<impl axum::response::IntoResponse, AppError> {
    require_member(&state.db, &room, &user.id).await?;
    let image: Vec<u8> = sqlx::query_scalar("SELECT image FROM channel_wallpapers WHERE room_id = ?")
        .bind(room).fetch_optional(&state.db).await?.ok_or(AppError::NotFound)?;
    Ok(([
        ("content-type", "image/jpeg"),
        ("cache-control", "private, no-store"),
        ("x-content-type-options", "nosniff"),
    ], image))
}

#[cfg(test)]
#[test]
fn rejects_invalid_channel_wallpapers() {
    assert!(decode_wallpaper("https://example.com/image.jpg").is_none());
    assert!(decode_wallpaper("data:image/jpeg;base64,/9j/2Q==").is_none());
    assert!(decode_wallpaper(&format!("data:image/jpeg;base64,{}", "A".repeat(614_401))).is_none());
}

fn decode_wallpaper(value: &str) -> Option<Vec<u8>> {
    let encoded = value.strip_prefix("data:image/jpeg;base64,")?;
    if encoded.len() > 614_400 { return None; }
    let bytes = STANDARD.decode(encoded).ok()?;
    if !bytes.starts_with(&[0xff, 0xd8]) || !bytes.ends_with(&[0xff, 0xd9]) { return None; }
    let mut decoder = jpeg_decoder::Decoder::new(bytes.as_slice());
    decoder.set_max_decoding_buffer_size(1920 * 1920 * 3);
    decoder.read_info().ok()?;
    let info = decoder.info()?;
    if info.width > 1920 || info.height > 1920 { return None; }
    decoder.decode().ok()?;
    Some(bytes)
}

#[derive(Deserialize, Serialize)]
pub struct Settings {
    name: String,
    is_public: bool,
    description: Option<String>,
    avatar: Option<String>,
    background: Option<String>,
}

pub async fn settings(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
    Json(input): Json<Settings>,
) -> Result<Json<Settings>, AppError> {
    let name = input.name.trim();
    if !(1..=100).contains(&name.chars().count()) || name.chars().any(char::is_control) {
        return Err(AppError::Validation("Укажите название канала до 100 символов".into()));
    }
    let description = input.description.as_deref().map(str::trim);
    if description.is_some_and(|text| text.chars().count() > 160 ||
        text.chars().any(|ch| ch.is_control() && ch != '\n' && ch != '\r')) {
        return Err(AppError::Validation("Укажите описание до 160 символов".into()));
    }
    if input.avatar.as_deref().is_some_and(|avatar|
        !avatar.is_empty() && !crate::handlers::profile::valid_avatar(avatar)) {
        return Err(AppError::Validation("Аватар должен быть компактным изображением PNG".into()));
    }
    require_owner(&state.db, &room, &user.id).await?;
    let mut choice = input.background;
    let mut upload = None;
    if let Some(value) = choice.take() {
        if matches!(value.as_str(), "" | "aurora" | "dusk") {
            choice = Some(value);
        } else if value.starts_with("custom:") {
            // Existing clients can echo the current reference when editing other fields.
            let current: Option<String> = sqlx::query_scalar("SELECT background FROM rooms WHERE id = ?")
                .bind(&room).fetch_one(&state.db).await?;
            if current.as_deref() != Some(value.as_str()) {
                return Err(AppError::Validation("Обновите настройки канала".into()));
            }
        } else {
            let bytes = tokio::task::spawn_blocking(move || decode_wallpaper(&value)).await
                .ok().flatten().ok_or_else(|| AppError::Validation("Некорректное изображение фона".into()))?;
            upload = Some(bytes);
            choice = Some(format!("custom:{}", uuid::Uuid::new_v4()));
        }
    }
    let mut tx = state.db.begin().await?;
    let (description, avatar, background) = sqlx::query_as::<_, (Option<String>, Option<String>, Option<String>)>(
        "UPDATE rooms SET name = ?, is_public = ?, description = NULLIF(COALESCE(?, description), ''),
         avatar = NULLIF(COALESCE(?, avatar), ''), background = NULLIF(COALESCE(?, background), ''),
         updated_at = datetime('now')
         WHERE id = ? AND owner_id = ? AND is_active = 1 AND is_permanent = 1
         RETURNING description, avatar, background",
    ).bind(name).bind(input.is_public).bind(description).bind(&input.avatar).bind(&choice)
        .bind(&room).bind(user.id).fetch_optional(&mut *tx).await?.ok_or(AppError::Forbidden)?;
    if let Some(bytes) = upload {
        sqlx::query("INSERT INTO channel_wallpapers(room_id, image) VALUES (?, ?)
                     ON CONFLICT(room_id) DO UPDATE SET image = excluded.image")
            .bind(&room).bind(bytes).execute(&mut *tx).await?;
    } else if choice.is_some() {
        sqlx::query("DELETE FROM channel_wallpapers WHERE room_id = ?")
            .bind(&room).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(Json(Settings {name: name.into(), is_public: input.is_public, description, avatar, background}))
}

#[derive(Deserialize)]
pub struct InviteInput {
    username: String,
}

pub async fn invite(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
    Json(input): Json<InviteInput>,
) -> Result<StatusCode, AppError> {
    let owner: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM rooms WHERE id = ? AND owner_id = ? AND is_active = 1 AND is_permanent = 1)",
    ).bind(&room).bind(&user.id).fetch_one(&state.db).await?;
    if !owner { return Err(AppError::Forbidden); }
    let target: String = sqlx::query_scalar("SELECT id FROM users WHERE username = ? AND is_active = 1")
        .bind(input.username.trim()).fetch_optional(&state.db).await?.ok_or(AppError::UserNotFound)?;
    super::safety::allowed(&state.db,&user.id,&target).await?;
    if target == user.id { return Err(AppError::Validation("Вы уже владелец канала".into())); }
    sqlx::query("INSERT INTO channel_invitations(room_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING")
        .bind(room).bind(target).execute(&state.db).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize, sqlx::FromRow)]
pub struct Invitation {
    id: String,
    name: String,
    inviter: String,
    inviter_color: Option<String>,
}

pub async fn invitations(
    State(state): State<Arc<AppState>>, user: AuthUser,
) -> Result<Json<Vec<Invitation>>, AppError> {
    let invitations = sqlx::query_as::<_, Invitation>(
        "SELECT r.id, r.name, u.username AS inviter, u.nickname_color AS inviter_color FROM channel_invitations i
         JOIN rooms r ON r.id = i.room_id JOIN users u ON u.id = r.owner_id
         WHERE i.user_id = ? AND r.is_active = 1 AND r.is_permanent = 1 AND NOT EXISTS (SELECT 1 FROM participants p WHERE p.room_id = i.room_id AND p.user_id = i.user_id) ORDER BY r.name",
    ).bind(user.id).fetch_all(&state.db).await?;
    Ok(Json(invitations))
}

pub async fn dismiss(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
) -> Result<StatusCode, AppError> {
    sqlx::query("DELETE FROM channel_invitations WHERE room_id = ? AND user_id = ?")
        .bind(room).bind(user.id).execute(&state.db).await?;
    Ok(StatusCode::NO_CONTENT)
}
pub(super) fn mentions(body: &str, username: &str) -> bool {
    let body = body.to_lowercase();
    let name = username.to_lowercase();
    let mention = format!("@{name}");
    let nick_char = |c: char| c.is_alphanumeric() || matches!(c, '_' | '-');
    body.match_indices(&mention).any(|(start, _)| {
        !body[..start].chars().next_back().is_some_and(|c| nick_char(c) || c == '@')
            && !body[start + mention.len()..].chars().next().is_some_and(nick_char)
    })
}

#[derive(Serialize, sqlx::FromRow)]
pub struct ChannelUnread {
    id: String,
    name: String,
    unread: i64,
    mentions: i64,
    notifications: i64,
    notification_message_id: Option<i64>,
}

pub async fn unread(
    State(state): State<Arc<AppState>>, user: AuthUser,
) -> Result<Json<Vec<ChannelUnread>>, AppError> {
    let channels = sqlx::query_as::<_, ChannelUnread>(
        "SELECT r.id, r.name, count(m.id) AS unread, count(cm.message_id) AS mentions,
         CASE n.mode WHEN 'off' THEN 0 WHEN 'all' THEN count(m.id) ELSE count(cm.message_id) END AS notifications,
         CASE n.mode WHEN 'off' THEN NULL WHEN 'all' THEN max(m.id) ELSE max(cm.message_id) END AS notification_message_id
         FROM participants p JOIN rooms r ON r.id = p.room_id
         LEFT JOIN channel_reads cr ON cr.room_id = r.id AND cr.user_id = p.user_id
         JOIN room_messages m ON m.room_id = r.id AND m.id > coalesce(cr.last_message_id, 0) AND NOT EXISTS(SELECT 1 FROM blocks WHERE owner=p.user_id AND target=m.user_id)
           AND m.deleted=0 AND m.user_id != p.user_id
         LEFT JOIN channel_notification_settings n ON n.room_id=r.id AND n.user_id=p.user_id
         LEFT JOIN channel_mentions cm ON cm.message_id = m.id AND cm.user_id = p.user_id
         WHERE p.user_id = ? AND p.is_banned = 0 AND r.is_active = 1 AND r.is_permanent = 1
         GROUP BY r.id, r.name, n.mode ORDER BY max(m.id) DESC"
    ).bind(user.id).fetch_all(&state.db).await?;
    Ok(Json(channels))
}

#[derive(Deserialize)]
pub struct ReadChannel {
    message_id: i64,
}

pub async fn mark_read(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
    Json(input): Json<ReadChannel>,
) -> Result<StatusCode, AppError> {
    let result = sqlx::query(
        "INSERT INTO channel_reads (room_id, user_id, last_message_id)
         SELECT r.id, p.user_id, m.id
         FROM rooms r JOIN participants p ON p.room_id = r.id
         JOIN room_messages m ON m.room_id = r.id AND m.id = ?
         WHERE r.id = ? AND p.user_id = ? AND p.left_at IS NULL AND p.is_banned = 0
           AND r.is_active = 1 AND r.is_permanent = 1
         ON CONFLICT(room_id, user_id) DO UPDATE SET last_message_id =
           max(channel_reads.last_message_id, excluded.last_message_id)"
    ).bind(input.message_id).bind(room).bind(user.id).execute(&state.db).await?;
    if result.rows_affected() != 1 { return Err(AppError::Forbidden); }
    Ok(StatusCode::NO_CONTENT)
}

#[cfg(test)]
mod mention_tests {
    use super::mentions;

    #[test]
    fn recognizes_nicknames_without_matching_email_or_prefix() {
        assert!(mentions("Привет, @ТЕСТ!", "тест"));
        assert!(mentions("Привет, @Два слова!", "Два слова"));
        assert!(!mentions("mail@тест.example @тест2 @тест-other", "тест"));
    }
}

async fn require_owner(db: &SqlitePool, room: &str, user: &str) -> Result<(), AppError> {
    let owner: bool = sqlx::query_scalar(
        "SELECT EXISTS(SELECT 1 FROM rooms WHERE id=? AND owner_id=? AND is_active=1 AND is_permanent=1)"
    ).bind(room).bind(user).fetch_one(db).await?;
    if !owner { return Err(AppError::Forbidden); }
    Ok(())
}

#[derive(Serialize, sqlx::FromRow)]
struct ChannelLink { token: String, expires_at: i64, approval_required: bool }

#[derive(Serialize, sqlx::FromRow)]
struct JoinRequest { user_id: String, username: String }

pub async fn access(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    require_owner(&state.db, &room, &user.id).await?;
    let code_enabled: bool = sqlx::query_scalar("SELECT code_enabled FROM rooms WHERE id=?")
        .bind(&room).fetch_one(&state.db).await?;
    let link: Option<ChannelLink> = sqlx::query_as(
        "SELECT token, expires_at, approval_required FROM channel_links WHERE room_id=? AND expires_at>unixepoch()"
    ).bind(&room).fetch_optional(&state.db).await?;
    let requests: Vec<JoinRequest> = sqlx::query_as(
        "SELECT q.user_id,u.username FROM channel_join_requests q JOIN users u ON u.id=q.user_id
         JOIN channel_links l ON l.room_id=q.room_id AND l.token=q.token
         WHERE q.room_id=? AND l.expires_at>unixepoch() ORDER BY u.username"
    ).bind(&room).fetch_all(&state.db).await?;
    Ok(Json(serde_json::json!({ "code_enabled": code_enabled, "link": link, "requests": requests })))
}

#[derive(Deserialize)]
pub struct AccessInput { code_enabled: bool }
pub async fn set_access(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
    Json(input): Json<AccessInput>,
) -> Result<StatusCode, AppError> {
    require_owner(&state.db, &room, &user.id).await?;
    sqlx::query("UPDATE rooms SET code_enabled=? WHERE id=? AND owner_id=?")
        .bind(input.code_enabled).bind(room).bind(user.id).execute(&state.db).await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub struct LinkInput { hours: i64, approval_required: bool }
pub async fn create_link(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
    Json(input): Json<LinkInput>,
) -> Result<StatusCode, AppError> {
    require_owner(&state.db, &room, &user.id).await?;
    if !(1..=168).contains(&input.hours) { return Err(AppError::Validation("Срок ссылки от 1 часа до 7 дней".into())); }
    let mut tx = state.db.begin().await?;
    sqlx::query("DELETE FROM channel_join_requests WHERE room_id=?").bind(&room).execute(&mut *tx).await?;
    sqlx::query(
        "INSERT INTO channel_links (room_id,token,expires_at,approval_required) VALUES (?,?,unixepoch()+?,?)
         ON CONFLICT(room_id) DO UPDATE SET token=excluded.token,expires_at=excluded.expires_at,
             approval_required=excluded.approval_required"
    ).bind(room).bind(uuid::Uuid::new_v4().to_string()).bind(input.hours*3600)
        .bind(input.approval_required).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn revoke_link(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
) -> Result<StatusCode, AppError> {
    require_owner(&state.db, &room, &user.id).await?;
    let mut tx = state.db.begin().await?;
    sqlx::query("DELETE FROM channel_join_requests WHERE room_id=?").bind(&room).execute(&mut *tx).await?;
    sqlx::query("DELETE FROM channel_links WHERE room_id=?").bind(room).execute(&mut *tx).await?;
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize)]
pub struct RequestDecision { approved: bool }
pub async fn respond_request(
    State(state): State<Arc<AppState>>, owner: AuthUser, Path((room,user)): Path<(String,String)>,
    Json(input): Json<RequestDecision>,
) -> Result<StatusCode, AppError> {
    require_owner(&state.db, &room, &owner.id).await?;
    let mut tx = state.db.begin().await?;
    let result = sqlx::query(
        "DELETE FROM channel_join_requests WHERE room_id=?1 AND user_id=?2 AND EXISTS(
         SELECT 1 FROM channel_links l WHERE l.room_id=?1 AND l.token=channel_join_requests.token AND l.expires_at>unixepoch())"
    ).bind(&room).bind(&user).execute(&mut *tx).await?;
    if result.rows_affected() != 1 { return Err(AppError::RoomNotFound); }
    if input.approved {
        sqlx::query("INSERT INTO channel_invitations (room_id,user_id) VALUES (?,?) ON CONFLICT DO NOTHING")
            .bind(room).bind(user).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(StatusCode::NO_CONTENT)
}

#[derive(Serialize, Deserialize)]
pub struct NotificationSetting { mode: String }

pub async fn notification_setting(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
) -> Result<Json<NotificationSetting>, AppError> {
    require_member(&state.db, &room, &user.id).await?;
    let mode = sqlx::query_scalar("SELECT mode FROM channel_notification_settings WHERE room_id=? AND user_id=?")
        .bind(room).bind(user.id).fetch_optional(&state.db).await?.unwrap_or_else(|| "mentions".to_owned());
    Ok(Json(NotificationSetting { mode }))
}

pub async fn set_notification_setting(
    State(state): State<Arc<AppState>>, user: AuthUser, Path(room): Path<String>,
    Json(input): Json<NotificationSetting>,
) -> Result<StatusCode, AppError> {
    require_member(&state.db, &room, &user.id).await?;
    if !matches!(input.mode.as_str(), "all" | "mentions" | "off") {
        return Err(AppError::Validation("Неверный режим уведомлений".into()));
    }
    sqlx::query(
        "INSERT INTO channel_notification_settings (room_id,user_id,mode) VALUES (?,?,?)
         ON CONFLICT(room_id,user_id) DO UPDATE SET mode=excluded.mode"
    ).bind(room).bind(user.id).bind(input.mode).execute(&state.db).await?;
    Ok(StatusCode::NO_CONTENT)
}
