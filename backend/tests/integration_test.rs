use axum::body::Body;
use axum::http::{self, Request, StatusCode};
use tower::ServiceExt;
use echo_backend::handlers::router as app;
use std::sync::Arc;
use echo_backend::state::AppState;
use echo_backend::config::Config;
use sqlx::sqlite::SqlitePoolOptions;

async fn setup_test_state() -> Arc<AppState> {
    let pool = SqlitePoolOptions::new()
        .connect("sqlite::memory:")
        .await
        .expect("Failed to create in-memory SQLite pool");

    sqlx::migrate!("./migrations")
        .run(&pool)
        .await
        .expect("Failed to run migrations");

    let config = Config {
        env: "test".to_string(),
        host: "127.0.0.1".to_string(),
        port: 3000,
        database_url: "sqlite::memory:".to_string(),
        jwt_secret: "test-secret-key-min-32-chars!!".to_string(),
        jwt_access_ttl_minutes: 15,
        jwt_refresh_ttl_days: 7,
        max_participants_default: 20,
        log_level: "debug".to_string(),
        web_origin: None,
    };

    Arc::new(AppState {
        db: pool,
        ai: None,
        config: Arc::new(config),
        ws_hub: Arc::new(tokio::sync::RwLock::new(echo_backend::ws::hub::RoomHub::new())),
    })
}

#[tokio::test]
async fn test_health_check() {
    let state = setup_test_state().await;
    let app = app(state);

    let request = Request::builder()
        .uri("/health")
        .method(http::Method::GET)
        .body(Body::empty())
        .unwrap();

    let response = app.clone().oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
}

#[tokio::test]
async fn test_register_user() {
    let state = setup_test_state().await;
    let app = app(state);

    let body = r#"{
        "email": "test@example.com",
        "username": "testuser",
        "birth_date": "1998-02-01",
        "password": "SecurePass123"
    }"#;

    let request = Request::builder()
        .uri("/api/v1/auth/register")
        .method(http::Method::POST)
        .header("content-type", "application/json")
        .body(Body::from(body))
        .unwrap();

    let response = app.clone().oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);
}

#[tokio::test]
async fn test_register_duplicate_email() {
    let state = setup_test_state().await;
    let app = app(state.clone());

    let body = r#"{
        "email": "test@example.com",
        "username": "testuser",
        "birth_date": "1998-02-01",
        "password": "SecurePass123"
    }"#;

    let request = Request::builder()
        .uri("/api/v1/auth/register")
        .method(http::Method::POST)
        .header("content-type", "application/json")
        .body(Body::from(body))
        .unwrap();

    let response = app.clone().oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::OK);

    // Повторная регистрация с тем же email
    let request = Request::builder()
        .uri("/api/v1/auth/register")
        .method(http::Method::POST)
        .header("content-type", "application/json")
        .body(Body::from(body))
        .unwrap();

    let response = app.clone().oneshot(request).await.unwrap();
    assert_eq!(response.status(), StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn test_create_and_get_room() {
    let state = setup_test_state().await;
    let app = app(state);

    // Сначала регистрируем пользователя
    let register_body = r#"{
        "email": "owner@example.com",
        "username": "owner",
        "birth_date": "1998-02-01",
        "password": "SecurePass123"
    }"#;

    let register_request = Request::builder()
        .uri("/api/v1/auth/register")
        .method(http::Method::POST)
        .header("content-type", "application/json")
        .body(Body::from(register_body))
        .unwrap();

    app.clone().oneshot(register_request).await.unwrap();

    // Логинимся
    let login_body = r#"{
        "email": "owner@example.com",
        "password": "SecurePass123"
    }"#;

    let login_request = Request::builder()
        .uri("/api/v1/auth/login")
        .method(http::Method::POST)
        .header("content-type", "application/json")
        .body(Body::from(login_body))
        .unwrap();

    let login_response = app.clone().oneshot(login_request).await.unwrap();
    assert_eq!(login_response.status(), StatusCode::OK);

    // Получаем токен из ответа
    let body = axum::body::to_bytes(login_response.into_body(), 1024 * 1024).await.unwrap();
    let json: serde_json::Value = serde_json::from_slice(&body).unwrap();
    let token = json["access_token"].as_str().unwrap();

    // Создаём комнату
    let create_body = r#"{
        "name": "Test Room",
        "max_participants": 10,
        "is_public": true
    }"#;

    let create_request = Request::builder()
        .uri("/api/v1/rooms")
        .method(http::Method::POST)
        .header("content-type", "application/json")
        .header("authorization", format!("Bearer {}", token))
        .body(Body::from(create_body))
        .unwrap();

    let create_response = app.clone().oneshot(create_request).await.unwrap();
    assert_eq!(create_response.status(), StatusCode::OK);

    // Получаем комнату
    let create_body_json: serde_json::Value = serde_json::from_slice(
        &axum::body::to_bytes(create_response.into_body(), 1024 * 1024).await.unwrap()
    ).unwrap();
    let room_id = create_body_json["room"]["id"].as_str().unwrap();

    let get_request = Request::builder()
        .uri(format!("/api/v1/rooms/{}", room_id))
        .method(http::Method::GET)
        .header("authorization", format!("Bearer {}", token))
        .body(Body::empty())
        .unwrap();

    let get_response = app.clone().oneshot(get_request).await.unwrap();
    assert_eq!(get_response.status(), StatusCode::OK);
}

#[tokio::test]
async fn test_jwt_token_roundtrip() {
    use echo_backend::auth::jwt::Claims;
    use chrono::Duration;

    let claims = Claims::new("user-1", "test@example.com", "access", Duration::minutes(15));
    let token = claims.encode(b"test-secret-key-min-32-chars!!").unwrap();
    let decoded = Claims::decode(&token, b"test-secret-key-min-32-chars!!").unwrap();

    assert_eq!(decoded.sub, "user-1");
    assert_eq!(decoded.email, "test@example.com");
    assert_eq!(decoded.typ, "access");
}