use crate::error::AppError;
use crate::models::moderation::ModerationAction;
use sqlx::SqlitePool;

pub async fn create_action(
    db: &SqlitePool,
    room_id: &str,
    actor_id: &str,
    target_user_id: &str,
    action_type: &str,
    reason: Option<&str>,
) -> Result<ModerationAction, AppError> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    let action = sqlx::query_as::<_, ModerationAction>(r#"INSERT INTO moderation_actions (id, room_id, actor_id, target_user_id, action_type, reason, created_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
           RETURNING *"#)
    .bind(id)
    .bind(room_id)
    .bind(actor_id)
    .bind(target_user_id)
    .bind(action_type)
    .bind(reason)
    .bind(now)
    .fetch_one(db)
    .await?;

    Ok(action)
}

pub async fn get_actions_by_room(db: &SqlitePool, room_id: &str) -> Result<Vec<ModerationAction>, AppError> {
    let actions = sqlx::query_as::<_, ModerationAction>(r#"SELECT * FROM moderation_actions WHERE room_id = ?1 ORDER BY created_at DESC"#)
    .bind(room_id)
    .fetch_all(db)
    .await?;

    Ok(actions)
}

pub async fn set_user_muted(db: &SqlitePool, room_id: &str, user_id: &str, muted: bool) -> Result<(), AppError> {
    sqlx::query(r#"UPDATE participants SET is_muted = ?1 WHERE room_id = ?2 AND user_id = ?3 AND left_at IS NULL"#)
    .bind(muted)
    .bind(room_id)
    .bind(user_id)
    .execute(db)
    .await?;

    Ok(())
}

pub async fn set_user_banned(db: &SqlitePool, room_id: &str, user_id: &str, banned: bool) -> Result<(), AppError> {
    sqlx::query(r#"UPDATE participants SET is_banned = ?1 WHERE room_id = ?2 AND user_id = ?3 AND left_at IS NULL"#)
    .bind(banned)
    .bind(room_id)
    .bind(user_id)
    .execute(db)
    .await?;

    Ok(())
}

pub async fn is_user_banned(db: &SqlitePool, room_id: &str, user_id: &str) -> Result<bool, AppError> {
    let banned: Option<bool> = sqlx::query_scalar(r#"SELECT is_banned FROM participants WHERE room_id = ?1 AND user_id = ?2"#)
    .bind(room_id)
    .bind(user_id)
    .fetch_optional(db)
    .await?;

    Ok(banned.unwrap_or(false))
}