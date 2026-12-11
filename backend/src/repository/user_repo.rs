use crate::error::AppError;
use crate::models::user::{User, CreateUserRequest};
use sqlx::SqlitePool;

pub async fn create(db: &SqlitePool, user: &CreateUserRequest, password_hash: &str) -> Result<User, AppError> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    let user = sqlx::query_as::<_, User>(r#"INSERT INTO users (id, email, username, password_hash, created_at, updated_at, birth_date)
           VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6)
           RETURNING *"#)
    .bind(id)
    .bind(&user.email)
    .bind(&user.username)
    .bind(password_hash)
    .bind(now)
    .bind(&user.birth_date)
    .fetch_one(db)
    .await?;

    Ok(user)
}

pub async fn get_by_email(db: &SqlitePool, email: &str) -> Result<Option<User>, AppError> {
    let user = sqlx::query_as::<_, User>(r#"SELECT * FROM users WHERE email = ?1"#)
    .bind(email)
    .fetch_optional(db)
    .await?;

    Ok(user)
}

pub async fn get_by_username(db: &SqlitePool, username: &str) -> Result<Option<User>, AppError> {
    let user = sqlx::query_as::<_, User>(r#"SELECT * FROM users WHERE username = ?1"#)
    .bind(username)
    .fetch_optional(db)
    .await?;

    Ok(user)
}

pub async fn get_by_id(db: &SqlitePool, user_id: &str) -> Result<Option<User>, AppError> {
    let user = sqlx::query_as::<_, User>(r#"SELECT * FROM users WHERE id = ?1"#)
    .bind(user_id)
    .fetch_optional(db)
    .await?;

    Ok(user)
}

pub async fn update_last_seen(db: &SqlitePool, user_id: &str) -> Result<(), AppError> {
    sqlx::query(r#"UPDATE users SET last_seen_at = datetime('now'), updated_at = datetime('now') WHERE id = ?1"#)
    .bind(user_id)
    .execute(db)
    .await?;

    Ok(())
}
