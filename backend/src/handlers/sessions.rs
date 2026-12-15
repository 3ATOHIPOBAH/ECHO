use crate::{error::AppError, middleware::AuthUser, state::AppState};
use axum::{
    extract::{Path, State},
    Json,
};
use serde_json::{json, Value};
use std::sync::Arc;

pub async fn list(State(s): State<Arc<AppState>>, u: AuthUser) -> Result<Json<Value>, AppError> {
    let rows:Vec<(String,Option<String>,String,i64,bool)>=sqlx::query_as("SELECT id,user_agent,created_at,coalesce(last_active,unixepoch(created_at)),id=? FROM sessions WHERE user_id=? AND revoked_at IS NULL AND datetime(expires_at)>CURRENT_TIMESTAMP ORDER BY 5 DESC,4 DESC").bind(u.sid).bind(u.id).fetch_all(&s.db).await?;
    Ok(Json(json!({"sessions":rows})))
}
pub async fn revoke(
    State(s): State<Arc<AppState>>,
    u: AuthUser,
    Path(id): Path<String>,
) -> Result<Json<Value>, AppError> {
    let result=sqlx::query("UPDATE sessions SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=? AND revoked_at IS NULL AND ((?='others' AND id<>?) OR id=?)").bind(u.id).bind(&id).bind(u.sid).bind(&id).execute(&s.db).await?;
    if id != "others" && result.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(Json(json!({"status":"success"})))
}
