use axum::Json;
use axum::{extract::{State, Path}, http::StatusCode};
use serde_json::json;
use std::sync::Arc;
use crate::state::AppState;
use crate::middleware::AuthUser;
use crate::error::AppError;
use crate::repository::session_repo;

pub async fn list(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
) -> Result<Json<serde_json::Value>, AppError> {
    // Заглушка - в реальности нужна функция list_by_user в session_repo
    Ok(Json(json!({
        "status": "success",
        "sessions": []
    })))
}

pub async fn revoke(
    State(state): State<Arc<AppState>>,
    auth_user: AuthUser,
    Path(session_id): Path<String>,
) -> Result<Json<serde_json::Value>, AppError> {
    session_repo::revoke(&state.db, &session_id).await?;

    Ok(Json(json!({
        "status": "success",
        "message": "Session revoked"
    })))
}
