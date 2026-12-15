use crate::error::AppError;
use crate::models::session::Session;
use sqlx::SqlitePool;

fn digest(token:&str)->String {
    use sha2::{Digest,Sha256};
    format!("{:x}",Sha256::digest(token.as_bytes()))
}

pub async fn create(
    id: &str,
    db: &SqlitePool,
    user_id: &str,
    token_hash: &str,
    expires_at: &str,
    user_agent: Option<&str>,
    ip_address: Option<&str>,
) -> Result<Session, AppError> {

    let now = chrono::Utc::now().to_rfc3339();

    let session = sqlx::query_as::<_, Session>(r#"INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at, user_agent, ip_address)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
           RETURNING *"#)
    .bind(id)
    .bind(user_id)
    .bind(digest(token_hash))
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
    let session = sqlx::query_as::<_, Session>(r#"SELECT * FROM sessions WHERE token_hash IN (?1,?2) AND revoked_at IS NULL AND datetime(expires_at) > datetime('now')"#)
    .bind(digest(token_hash)).bind(token_hash)
    .fetch_optional(db)
    .await?;

    if let Some(row) = &session {
        if row.token_hash == token_hash {
            sqlx::query("UPDATE sessions SET token_hash=? WHERE id=? AND token_hash=?")
                .bind(digest(token_hash)).bind(&row.id).bind(token_hash).execute(db).await?;
        }
    }
    Ok(session)
}

pub async fn revoke_all_for_user(db: &SqlitePool, user_id: &str) -> Result<(), AppError> {
    sqlx::query(r#"UPDATE sessions SET revoked_at = datetime('now') WHERE user_id = ?1 AND revoked_at IS NULL"#)
    .bind(user_id)
    .execute(db)
    .await?;

    Ok(())
}