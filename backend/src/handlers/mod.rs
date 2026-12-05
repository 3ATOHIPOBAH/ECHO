pub mod auth;
pub mod rooms;
pub mod participants;
pub mod moderation;
pub mod sessions;
pub mod health;
pub mod profile;
pub mod friends;
pub mod ws;

use axum::Router;
use std::sync::Arc;
use crate::state::AppState;
use crate::middleware::auth_middleware;

pub fn router(state: Arc<AppState>) -> Router {
    let public = Router::new()
        // Health
        .route("/health", axum::routing::get(crate::handlers::health::health_check))

        // Auth (публичные)
        .route("/api/v1/auth/register", axum::routing::post(crate::handlers::auth::register))
        .route("/api/v1/auth/login", axum::routing::post(crate::handlers::auth::login))
        .route("/api/v1/auth/refresh", axum::routing::post(crate::handlers::auth::refresh));

    let protected = Router::new()
        .route("/api/v1/auth/logout", axum::routing::post(crate::handlers::auth::logout))
        .route("/api/v1/auth/me", axum::routing::get(crate::handlers::auth::me))


        .route("/api/v1/rooms/by-code/:code/join", axum::routing::post(rooms::join_by_code))

        .route("/api/v1/friends", axum::routing::get(friends::list).post(friends::request))
        .route("/api/v1/friends/:id", axum::routing::post(friends::accept).delete(friends::remove))

        .route("/api/v1/profile", axum::routing::get(profile::me).post(profile::update))
        .route("/api/v1/rooms/:room_id/profiles", axum::routing::get(profile::participants))

        // Rooms
        .route("/api/v1/rooms", axum::routing::post(crate::handlers::rooms::create_room))
        .route("/api/v1/rooms", axum::routing::get(crate::handlers::rooms::list_rooms))
        .route("/api/v1/rooms/:id", axum::routing::get(crate::handlers::rooms::get_room))
        .route("/api/v1/rooms/:id", axum::routing::delete(crate::handlers::rooms::delete_room))
        .route("/api/v1/rooms/:id/join", axum::routing::post(crate::handlers::rooms::join_room))
        .route("/api/v1/rooms/:id/leave", axum::routing::post(crate::handlers::rooms::leave_room))

        // Participants
        .route("/api/v1/rooms/:room_id/participants", axum::routing::get(crate::handlers::participants::list))
        .route("/api/v1/rooms/:room_id/participants/:user_id", axum::routing::delete(crate::handlers::participants::kick))

        // Moderation
        .route("/api/v1/rooms/:room_id/moderation/kick", axum::routing::post(crate::handlers::moderation::kick))
        .route("/api/v1/rooms/:room_id/moderation/mute", axum::routing::post(crate::handlers::moderation::mute))
        .route("/api/v1/rooms/:room_id/moderation/ban", axum::routing::post(crate::handlers::moderation::ban))

        // Sessions
        .route("/api/v1/sessions", axum::routing::get(crate::handlers::sessions::list))
        .route("/api/v1/sessions/:id", axum::routing::delete(crate::handlers::sessions::revoke))

        // WebSocket сигнализация
        .route("/api/v1/ws/rooms/:room_id/signal", axum::routing::get(crate::handlers::ws::signal_handler))

        .route_layer(axum::middleware::from_fn_with_state(state.clone(), auth_middleware));

    use axum::http::{header, HeaderValue, Method};
    let mut origins = vec![
        HeaderValue::from_static("http://tauri.localhost"),
        HeaderValue::from_static("https://tauri.localhost"),
        HeaderValue::from_static("tauri://localhost"),
    ];
    if state.config.env == "development" {
        origins.extend([
            HeaderValue::from_static("http://localhost:5173"),
            HeaderValue::from_static("http://127.0.0.1:5173"),
        ]);
    }
    let cors = tower_http::cors::CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([Method::GET, Method::POST, Method::DELETE])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]);

    public.merge(protected).layer(cors)
        .layer(tower_http::trace::TraceLayer::new_for_http())
        .with_state(state)
}