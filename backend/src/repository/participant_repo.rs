use crate::error::AppError;
use crate::models::participant::Participant;
use sqlx::SqlitePool;

pub async fn add_participant(
    db: &SqlitePool,
    room_id: &str,
    user_id: &str,
    role: &str,
) -> Result<Participant, AppError> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    let participant = sqlx::query_as::<_, Participant>(r#"INSERT INTO participants (id, room_id, user_id, role, joined_at)
           VALUES (?1, ?2, ?3, ?4, ?5)
           ON CONFLICT(room_id, user_id) DO UPDATE SET joined_at = excluded.joined_at, left_at = NULL
           RETURNING *"#)
    .bind(id)
    .bind(room_id)
    .bind(user_id)
    .bind(role)
    .bind(now)
    .fetch_one(db)
    .await?;

    Ok(participant)
}

pub async fn get_participants_by_room(db: &SqlitePool, room_id: &str) -> Result<Vec<Participant>, AppError> {
    let participants = sqlx::query_as::<_, Participant>(r#"SELECT * FROM participants WHERE room_id = ?1 AND left_at IS NULL"#)
    .bind(room_id)
    .fetch_all(db)
    .await?;

    Ok(participants)
}

pub async fn remove_participant(db: &SqlitePool, room_id: &str, user_id: &str) -> Result<(), AppError> {
    sqlx::query(r#"UPDATE participants SET left_at = datetime('now') WHERE room_id = ?1 AND user_id = ?2 AND left_at IS NULL"#)
    .bind(room_id)
    .bind(user_id)
    .execute(db)
    .await?;

    Ok(())
}

pub async fn is_user_in_room(db: &SqlitePool, room_id: &str, user_id: &str) -> Result<bool, AppError> {
    let count: i64 = sqlx::query_scalar(r#"SELECT COUNT(*) FROM participants WHERE room_id = ?1 AND user_id = ?2 AND left_at IS NULL"#)
    .bind(room_id)
    .bind(user_id)
    .fetch_one(db)
    .await?;

    Ok(count > 0)
}

pub async fn get_user_role(db: &SqlitePool, room_id: &str, user_id: &str) -> Result<Option<String>, AppError> {
    let role: Option<String> = sqlx::query_scalar(r#"SELECT role FROM participants WHERE room_id = ?1 AND user_id = ?2 AND left_at IS NULL"#)
    .bind(room_id)
    .bind(user_id)
    .fetch_optional(db)
    .await?;

    Ok(role)
}