use crate::error::AppError;
use crate::models::room::{Room, CreateRoomRequest};
use sqlx::SqlitePool;

pub async fn create(db: &SqlitePool, req: &CreateRoomRequest, owner_id: &str) -> Result<Room, AppError> {
    let id = uuid::Uuid::new_v4().to_string();
    let code = crate::utils::room_code::generate_room_code()?;
    let now = chrono::Utc::now().to_rfc3339();
    let max_participants = req.max_participants.unwrap_or(20);
    let is_public = req.is_public.unwrap_or(true);

    let room = sqlx::query_as::<_, Room>(r#"INSERT INTO rooms (id, name, code, owner_id, max_participants, is_public, is_permanent, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)
           RETURNING *"#)
    .bind(id)
    .bind(&req.name)
    .bind(code)
    .bind(owner_id)
    .bind(max_participants)
    .bind(is_public)
    .bind(req.is_permanent.unwrap_or(false))
    .bind(now)
    .fetch_one(db)
    .await?;

    // Добавляем владельца как участника комнаты
    sqlx::query(r#"INSERT INTO participants (room_id, user_id, role)
           VALUES (?1, ?2, 'owner')"#)
    .bind(&room.id)
    .bind(owner_id)
    .execute(db)
    .await?;

    Ok(room)
}

pub async fn get_by_id(db: &SqlitePool, room_id: &str) -> Result<Option<Room>, AppError> {
    let room = sqlx::query_as::<_, Room>(r#"SELECT * FROM rooms WHERE id = ?1 AND is_active = 1"#)
    .bind(room_id)
    .fetch_optional(db)
    .await?;

    Ok(room)
}

pub async fn get_by_code(db: &SqlitePool, code: &str) -> Result<Option<Room>, AppError> {
    let room = sqlx::query_as::<_, Room>(r#"SELECT * FROM rooms WHERE code = ?1 AND is_active = 1"#)
    .bind(code)
    .fetch_optional(db)
    .await?;

    Ok(room)
}

pub async fn list_rooms(db: &SqlitePool, viewer: &str) -> Result<Vec<Room>, AppError> {
    let rooms = sqlx::query_as::<_, Room>(r#"SELECT * FROM rooms WHERE is_active = 1 AND (is_public = 1 OR owner_id = ?1 OR EXISTS(SELECT 1 FROM participants p WHERE p.room_id = rooms.id AND p.user_id = ?1 AND p.is_banned = 0)) ORDER BY created_at DESC"#)
    .bind(viewer)
    .fetch_all(db)
    .await?;

    Ok(rooms)
}

pub async fn delete(db: &SqlitePool, room_id: &str, owner_id: &str) -> Result<(), AppError> {
    // Проверяем что пользователь является владельцем
    let room_owner_id: String = sqlx::query_scalar(r#"SELECT owner_id FROM rooms WHERE id = ?1 AND is_active = 1"#)
    .bind(room_id)
    .fetch_optional(db)
    .await?
    .ok_or(AppError::RoomNotFound)?;

    if room_owner_id != owner_id {
        return Err(AppError::Forbidden);
    }

    // Помечаем комнату как неактивную (мягкое удаление)
    sqlx::query(r#"UPDATE rooms SET is_active = 0, ended_at = datetime('now'), updated_at = datetime('now') WHERE id = ?1"#)
    .bind(room_id)
    .execute(db)
    .await?;

    Ok(())
}

pub async fn get_participant_count(db: &SqlitePool, room_id: &str) -> Result<i32, AppError> {
    let count: i64 = sqlx::query_scalar(r#"SELECT COUNT(*) FROM participants WHERE room_id = ?1 AND left_at IS NULL"#)
    .bind(room_id)
    .fetch_one(db)
    .await?;

    Ok(i32::try_from(count).map_err(|_| AppError::Internal("Participant count exceeds i32".into()))?)
}