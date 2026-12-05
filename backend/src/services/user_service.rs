use crate::error::AppError;
use crate::models::user::{User, CreateUserRequest};
use crate::repository::user_repo;
use crate::auth::password;
use sqlx::SqlitePool;

pub async fn register_user(
    db: &SqlitePool,
    req: &CreateUserRequest,
) -> Result<User, AppError> {
    // Валидация
    if !crate::utils::validation::validate_email(&req.email) {
        return Err(AppError::Validation("Invalid email format".to_string()));
    }

    if !crate::utils::validation::validate_username(&req.username) {
        return Err(AppError::Validation("Username must be 3-32 characters".to_string()));
    }

    if !crate::utils::validation::validate_password(&req.password) {
        return Err(AppError::Validation("Password must be at least 8 characters".to_string()));
    }

    // Проверяем что email и username свободны
    if user_repo::get_by_email(db, &req.email).await?.is_some() {
        return Err(AppError::Validation("Email already registered".to_string()));
    }

    if user_repo::get_by_username(db, &req.username).await?.is_some() {
        return Err(AppError::Validation("Username already taken".to_string()));
    }

    // Хешируем пароль
    let password_hash = password::hash_password(&req.password)?;

    // Создаём пользователя
    let user = user_repo::create(db, req, &password_hash).await?;

    Ok(user)
}

pub async fn authenticate_user(
    db: &SqlitePool,
    email: &str,
    password: &str,
) -> Result<User, AppError> {
    let user = user_repo::get_by_email(db, email).await?
        .ok_or(AppError::InvalidCredentials)?;

    if !user.is_active {
        return Err(AppError::UserInactive);
    }

    if !password::verify_password(password, &user.password_hash)? {
        return Err(AppError::InvalidCredentials);
    }

    Ok(user)
}