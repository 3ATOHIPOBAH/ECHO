use axum::{extract::{State, Json}, http::StatusCode};
use serde_json::json;
use std::sync::Arc;
use crate::state::AppState;
use crate::models::user::{CreateUserRequest, LoginRequest, UserResponse};
use crate::services::user_service;
use crate::services::auth_service;
use crate::auth::jwt::Claims;
use crate::repository::session_repo;
use crate::error::AppError;
use chrono::{Utc, Duration};

pub async fn register(
    State(state): State<Arc<AppState>>,
    Json(req): Json<CreateUserRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    super::profile::validate_birth_date(&req.birth_date)?;
    let user = user_service::register_user(&state.db, &req).await?;

    Ok(Json(json!({
        "status": "success",
        "user": UserResponse {
            id: user.id,
            email: user.email,
            username: user.username,
            is_active: user.is_active,
            created_at: user.created_at,
        }
    })))
}

pub async fn login(
    State(state): State<Arc<AppState>>,
    headers: axum::http::HeaderMap,
    Json(req): Json<LoginRequest>,
) -> Result<Json<serde_json::Value>, AppError> {
    let (access_claims, refresh_claims) = auth_service::login(
        &state.db,
        &req.email,
        &req.password,
        state.config.jwt_secret.as_bytes(),
        state.config.jwt_access_ttl_minutes,
        state.config.jwt_refresh_ttl_days,
    ).await?;

    let access_token = access_claims.encode(state.config.jwt_secret.as_bytes())?;
    let refresh_token = refresh_claims.encode(state.config.jwt_secret.as_bytes())?;

    // Сохраняем refresh токен в сессии
    let expires_at = (Utc::now() + Duration::days(state.config.jwt_refresh_ttl_days)).to_rfc3339();
    session_repo::create(
        &access_claims.sid,
        &state.db,
        &access_claims.sub,
        &refresh_token,
        &expires_at,
        headers.get("user-agent").and_then(|v|v.to_str().ok()).filter(|v|v.len()<=512),
        None,
    ).await?;

    let device = req.device_id.as_deref().and_then(|id| uuid::Uuid::parse_str(id).ok())
        .map(|id| id.to_string()).unwrap_or_else(|| headers.get("user-agent")
            .and_then(|v| v.to_str().ok()).unwrap_or("unknown").to_string());
    super::mail::login_notice(state.clone(), access_claims.sub.clone(), device);
    Ok(Json(json!({
        "status": "success",
        "access_token": access_token,
        "refresh_token": refresh_token,
        "expires_in": state.config.jwt_access_ttl_minutes * 60,
    })))
}

pub async fn refresh(
    State(state): State<Arc<AppState>>,
    Json(req): Json<serde_json::Value>,
) -> Result<Json<serde_json::Value>, AppError> {
    let refresh_token = req.get("refresh_token")
        .and_then(|v| v.as_str())
        .ok_or(AppError::InvalidTokenFormat)?;

    let access_claims = auth_service::refresh_access_token(
        &state.db,
        refresh_token,
        state.config.jwt_secret.as_bytes(),
        state.config.jwt_access_ttl_minutes,
    ).await?;

    let access_token = access_claims.encode(state.config.jwt_secret.as_bytes())?;

    Ok(Json(json!({
        "status": "success",
        "access_token": access_token,
    })))
}

pub async fn logout(
    State(state): State<Arc<AppState>>,
    auth_user: crate::middleware::AuthUser,
) -> Result<Json<serde_json::Value>, AppError> {
    session_repo::revoke(&state.db, &auth_user.sid).await?;

    Ok(Json(json!({
        "status": "success",
        "message": "Logged out"
    })))
}

pub async fn me(
    auth_user: crate::middleware::AuthUser,
) -> Result<Json<serde_json::Value>, AppError> {
    Ok(Json(json!({
        "status": "success",
        "user": {
            "id": auth_user.id,
            "email": auth_user.email,
        }
    })))
}
