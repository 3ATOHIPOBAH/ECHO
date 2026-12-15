use crate::error::AppError;
use crate::auth::jwt::Claims;
use crate::services::user_service::authenticate_user;
use crate::repository::session_repo;
use sqlx::SqlitePool;

pub async fn login(
    db: &SqlitePool,
    email: &str,
    password: &str,
    jwt_secret: &[u8],
    access_ttl_minutes: i64,
    refresh_ttl_days: i64,
) -> Result<(Claims, Claims), AppError> {
    let user = authenticate_user(db, email, password).await?;

    let access_claims = Claims::new(
        &user.id,
        &user.email,
        "access",
        chrono::Duration::minutes(access_ttl_minutes),
    );

    let mut refresh_claims = Claims::new(
        &user.id,
        &user.email,
        "refresh",
        chrono::Duration::days(refresh_ttl_days),
    );

    refresh_claims.sid = access_claims.sid.clone();
    Ok((access_claims, refresh_claims))
}

pub async fn refresh_access_token(
    db: &SqlitePool,
    refresh_token: &str,
    jwt_secret: &[u8],
    access_ttl_minutes: i64,
) -> Result<Claims, AppError> {
    let claims = Claims::decode(refresh_token, jwt_secret)?;

    if claims.typ != "refresh" {
        return Err(AppError::InvalidTokenFormat);
    }

    // Проверяем сессию в БД
    let session = session_repo::get_by_token_hash(db, refresh_token).await?
        .ok_or(AppError::TokenExpired)?;

    let mut new_access_claims = Claims::new(
        &session.user_id,
        &claims.email,
        "access",
        chrono::Duration::minutes(access_ttl_minutes),
    );

    new_access_claims.sid = session.id;
    Ok(new_access_claims)
}