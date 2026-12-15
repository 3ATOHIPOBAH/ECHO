use axum::{response::{Response, Json}, http::StatusCode};
use serde_json::json;

#[derive(Debug)]
pub enum AppError {
    NotFound,
    Unauthorized,
    Forbidden,
    UserNotFound,
    UserInactive,
    InvalidCredentials,
    InvalidTokenFormat,
    TokenExpired,
    RoomNotFound,
    MediaUnavailable,
    AiDisabled,
    AiUnavailable,
    AiBusy,
    RoomFull,
    UserBanned,
    Validation(String),
    Database(sqlx::Error),
    JwtError(jsonwebtoken::errors::Error),
    Argon2Error(argon2::Error),
    SerdeJson(serde_json::Error),
    Internal(String),
}

impl From<sqlx::Error> for AppError {
    fn from(err: sqlx::Error) -> Self {
        AppError::Database(err)
    }
}

impl From<jsonwebtoken::errors::Error> for AppError {
    fn from(err: jsonwebtoken::errors::Error) -> Self {
        AppError::JwtError(err)
    }
}

impl From<argon2::Error> for AppError {
    fn from(err: argon2::Error) -> Self {
        AppError::Argon2Error(err)
    }
}

impl From<serde_json::Error> for AppError {
    fn from(err: serde_json::Error) -> Self {
        AppError::SerdeJson(err)
    }
}

impl axum::response::IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, error_message) = match &self {
            AppError::NotFound => (StatusCode::NOT_FOUND, "Resource not found"),
            AppError::Unauthorized => (StatusCode::UNAUTHORIZED, "Unauthorized"),
            AppError::UserInactive => (StatusCode::FORBIDDEN, "Аккаунт заблокирован"),
            AppError::Forbidden => (StatusCode::FORBIDDEN, "Forbidden"),
            AppError::RoomNotFound => (StatusCode::NOT_FOUND, "Комната не найдена"),
            AppError::MediaUnavailable => (StatusCode::SERVICE_UNAVAILABLE, "Голосовой сервер не настроен"),
            AppError::AiDisabled => (StatusCode::SERVICE_UNAVAILABLE, "ECHO AI ещё не настроен на сервере"),
            AppError::AiUnavailable => (StatusCode::BAD_GATEWAY, "ECHO AI сейчас не отвечает. Попробуй чуть позже"),
            AppError::AiBusy => (StatusCode::TOO_MANY_REQUESTS, "ECHO AI занят. Подожди немного и попробуй снова"),
            AppError::RoomFull => (StatusCode::BAD_REQUEST, "Room is full"),
            AppError::UserBanned => (StatusCode::FORBIDDEN, "User is banned"),
            AppError::Validation(msg) => (StatusCode::BAD_REQUEST, msg.as_str()),
            AppError::Database(_) | AppError::Internal(_) => (StatusCode::INTERNAL_SERVER_ERROR, "Internal server error"),
            _ => (StatusCode::BAD_REQUEST, "Bad request"),
        };

        let body = Json(json!({
            "error": error_message,
            "code": format!("{:?}", self)
        }));

        (status, body).into_response()
    }
}

pub type Result<T> = std::result::Result<T, AppError>;