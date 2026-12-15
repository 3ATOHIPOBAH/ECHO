use axum::{extract::{State, Request}, middleware::Next, response::Response, http::header};
use std::sync::Arc;
use crate::state::AppState;
use crate::auth::jwt::Claims;
use crate::error::AppError;

#[derive(Debug, Clone)]
pub struct AuthUser {
    pub sid: String,
    pub id: String,
    pub email: String,
}

#[axum::async_trait]
impl<S: Send + Sync> axum::extract::FromRequestParts<S> for AuthUser {
    type Rejection = AppError;

    async fn from_request_parts(
        parts: &mut axum::http::request::Parts,
        _state: &S,
    ) -> Result<Self, Self::Rejection> {
        parts.extensions.get::<Self>().cloned().ok_or(AppError::Unauthorized)
    }
}

pub async fn auth_middleware(
    State(state): State<Arc<AppState>>,
    mut request: Request,
    next: Next,
) -> Result<Response, AppError> {
    let auth_header = request.headers()
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
        .ok_or(AppError::Unauthorized)?;

    let token = auth_header.strip_prefix("Bearer ")
        .ok_or(AppError::InvalidTokenFormat)?;

    let claims = Claims::decode(token, state.config.jwt_secret.as_bytes())?;

    if claims.typ != "access" {
        return Err(AppError::Unauthorized);
    }

    let valid:bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM sessions WHERE id=? AND user_id=? AND revoked_at IS NULL AND datetime(expires_at)>CURRENT_TIMESTAMP)")
        .bind(&claims.sid).bind(&claims.sub).fetch_one(&state.db).await?;
    if !valid { return Err(AppError::Unauthorized); }
    // Проверяем что пользователь существует и активен
    let user = crate::repository::user_repo::get_by_id(&state.db, &claims.sub).await?
        .ok_or(AppError::UserNotFound)?;

    if !user.is_active {
        return Err(AppError::UserInactive);
    }
    if user.birth_date.is_none() && !matches!((request.method().as_str(), request.uri().path()),
        ("GET", "/api/v1/profile" | "/api/v1/profile/birth-date") |
        ("POST", "/api/v1/profile/birth-date" | "/api/v1/auth/logout")) {
        return Err(AppError::Validation("Укажите дату рождения, чтобы продолжить".into()));
    }

    request.extensions_mut().insert(AuthUser { sid: claims.sid, id: user.id, email: user.email });
    Ok(next.run(request).await)
}
