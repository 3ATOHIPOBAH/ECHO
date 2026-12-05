use crate::error::AppError;
use crate::models::room::{Room, CreateRoomRequest};
use sqlx::SqlitePool;

pub async fn create(db: &SqlitePool, req: &CreateRoomRequest, owner_id: &str) -> Result<Room, AppError> {
    let id = uuid::Uuid::new_v4().to_string();
    let code = crate::utils::room_code::generate_room_code()?;
    let now = chrono::Utc::now().to_rfc3339();
    let max_participants = req.max_participants.unwrap_or(20);
    let is_public = req.is_public.unwrap_or(true);

    let room = sqlx::query_as!(
        Room,
        r#"INSERT INTO rooms (id, name, code, owner_id, max_participants, is_public, created_at, updated_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
           RETURNING *"#,
        id, req.name, code, owner_id, max_participants, is_public, now
    )
    .fetch_one(db)
    .await?;

    // Добавляем владельца как участника комнаты
    sqlx::query!(
        r#"INSERT INTO participants (room_id, user_id, role)
           VALUES (?1, ?2, 'owner')"#,
        room.id, owner_id
    )
    .execute(db)
    .await?;

    Ok(room)
}

pub async fn get_by_id(db: &SqlitePool, room_id: &str) -> Result<Option<Room>, AppError> {
    let room = sqlx::query_as!(
        Room,
        r#"SELECT * FROM rooms WHERE id = ?1 AND is_active = 1"#,
        room_id
    )
    .fetch_optional(db)
    .await?;

    Ok(room)
}

pub async fn get_by_code(db: &SqlitePool, code: &str) -> Result<Option<Room>, AppError> {
    let room = sqlx::query_as!(
        Room,
        r#"SELECT * FROM rooms WHERE code = ?1 AND is_active = 1"#,
        code
    )
    .fetch_optional(db)
    .await?;

    Ok(room)
}

pub async fn list_rooms(db: &SqlitePool) -> Result<Vec<Room>, AppError> {
    let rooms = sqlx::query_as!(
        Room,
        r#"SELECT * FROM rooms WHERE is_active = 1 ORDER BY created_at DESC"#
    )
    .fetch_all(db)
    .await?;

    Ok(rooms)
}

pub async fn delete(db: &SqlitePool, room_id: &str, owner_id: &str) -> Result<(), AppError> {
    // Проверяем что пользователь является владельцем
    let room = sqlx::query!(
        r#"SELECT owner_id FROM rooms WHERE id = ?1 AND is_active = 1"#,
        room_id
    )
    .fetch_optional(db)
    .await?
    .ok_or(AppError::RoomNotFound)?;

    if room.owner_id != owner_id {
        return Err(AppError::Forbidden);
    }

    // Помечаем комнату как неактивную (мягкое удаление)
    sqlx::query!(
        r#"UPDATE rooms SET is_active = 0, ended_at = datetime('now'), updated_at = datetime('now') WHERE id = ?1"#,
        room_id
    )
    .execute(db)
    .await?;

    Ok(())
}

pub async fn get_participant_count(db: &SqlitePool, room_id: &str) -> Result<i32, AppError> {
    let count: i32 = sqlx::query_scalar!(
        r#"SELECT COUNT(*) FROM participants WHERE room_id = ?1 AND left_at IS NULL"#,
        room_id
    )
    .fetch_one(db)
    .await?
    .unwrap_or(0);

    Ok(count)
}