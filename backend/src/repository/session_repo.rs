use crate::error::AppError;
use crate::models::session::Session;
use sqlx::SqlitePool;

pub async fn create(
    db: &SqlitePool,
    user_id: &str,
    token_hash: &str,
    expires_at: &str,
    user_agent: Option<&str>,
    ip_address: Option<&str>,
) -> Result<Session, AppError> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    let session = sqlx::query_as::<_, Session>(r#"INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, user_agent, ip_address)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
           RETURNING *"#)
    .bind(id)
    .bind(user_id)
    .bind(token_hash)
    .bind(expires_at)
    .bind(now)
    .bind(user_agent)
    .bind(ip_address)
    .fetch_one(db)
    .await?;

    Ok(session)
}

pub async fn revoke(db: &SqlitePool, session_id: &str) -> Result<(), AppError> {
    sqlx::query(r#"UPDATE sessions SET revoked_at = datetime('now') WHERE id = ?1"#)
    .bind(session_id)
    .execute(db)
    .await?;

    Ok(())
}

pub async fn get_by_token_hash(
    db: &SqlitePool,
    token_hash: &str,
) -> Result<Option<Session>, AppError> {
    let session = sqlx::query_as::<_, Session>(r#"SELECT * FROM sessions WHERE token_hash = ?1 AND revoked_at IS NULL AND expires_at > datetime('now')"#)
    .bind(token_hash)
    .fetch_optional(db)
    .await?;

    Ok(session)
}

pub async fn revoke_all_for_user(db: &SqlitePool, user_id: &str) -> Result<(), AppError> {
    sqlx::query(r#"UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ?1 AND revoked_at IS NULL"#)
    .bind(user_id)
    .execute(db)
    .await?;

    Ok(())
}