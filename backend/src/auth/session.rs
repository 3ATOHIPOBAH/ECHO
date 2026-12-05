use crate::error::AppError;
use crate::models::session::Session;
use sqlx::SqlitePool;

pub async fn create_session(
    db: &SqlitePool,
    user_id: &str,
    token_hash: &str,
    expires_at: &str,
    user_agent: Option<&str>,
    ip_address: Option<&str>,
) -> Result<Session, AppError> {
    let session = sqlx::query_as!(
        Session,
        r#"INSERT INTO sessions (user_id, token_hash, expires_at, user_agent, ip_address)
           VALUES (?1, ?2, ?3, ?4, ?5)
           RETURNING *"#,
        user_id, token_hash, expires_at, user_agent, ip_address
    )
    .fetch_one(db)
    .await?;

    Ok(session)
}

pub async fn revoke_session(db: &SqlitePool, session_id: &str) -> Result<(), AppError> {
    sqlx::query!(
        r#"UPDATE sessions SET revoked_at = datetime('now') WHERE id = ?1"#,
        session_id
    )
    .execute(db)
    .await?;

    Ok(())
}

pub async fn get_session_by_token_hash(
    db: &SqlitePool,
    token_hash: &str,
) -> Result<Option<Session>, AppError> {
    let session = sqlx::query_as!(
        Session,
        r#"SELECT * FROM sessions WHERE token_hash = ?1 AND revoked_at IS NULL AND expires_at > datetime('now')"#,
        token_hash
    )
    .fetch_optional(db)
    .await?;

    Ok(session)
}