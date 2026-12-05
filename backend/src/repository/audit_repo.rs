use crate::error::AppError;
use crate::models::audit_log::AuditLog;
use sqlx::SqlitePool;

pub async fn create(
    db: &SqlitePool,
    user_id: Option<&str>,
    action: &str,
    resource_type: &str,
    resource_id: Option<&str>,
    metadata: Option<&str>,
    ip_address: Option<&str>,
) -> Result<AuditLog, AppError> {
    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    let log = sqlx::query_as::<_, AuditLog>(r#"INSERT INTO audit_logs (id, user_id, action, resource_type, resource_id, metadata, ip_address, created_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
           RETURNING *"#)
    .bind(id)
    .bind(user_id)
    .bind(action)
    .bind(resource_type)
    .bind(resource_id)
    .bind(metadata)
    .bind(ip_address)
    .bind(now)
    .fetch_one(db)
    .await?;

    Ok(log)
}

pub async fn get_by_room(db: &SqlitePool, room_id: &str) -> Result<Vec<AuditLog>, AppError> {
    let logs = sqlx::query_as::<_, AuditLog>(r#"SELECT * FROM audit_logs WHERE resource_type = 'room' AND resource_id = ?1 ORDER BY created_at DESC"#)
    .bind(room_id)
    .fetch_all(db)
    .await?;

    Ok(logs)
}