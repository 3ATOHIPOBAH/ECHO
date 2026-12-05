pub mod auth;
pub mod rooms;
pub mod participants;
pub mod moderation;
pub mod sessions;
pub mod health;
pub mod ws;

use axum::Router;
use std::sync::Arc;
use crate::state::AppState;
use crate::middleware::auth_middleware;

pub fn router(state: Arc<AppState>) -> Router {
    Router::new()
        // Health
        .route("/health", crate::handlers::health::health_check)

        // Auth (публичные)
        .route("/api/v1/auth/register", axum::routing::post(crate::handlers::auth::register))
        .route("/api/v1/auth/login", axum::routing::post(crate::handlers::auth::login))
        .route("/api/v1/auth/refresh", axum::routing::post(crate::handlers::auth::refresh))
        .route("/api/v1/auth/logout", axum::routing::post(crate::handlers::auth::logout))
        .route("/api/v1/auth/me", axum::routing::get(crate::handlers::auth::me))
            .route_layer(axum::middleware::from_fn_with_state(state.clone(), auth_middleware))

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

        .layer(tower_http::trace::TraceLayer::new_for_http())
        .with_state(state)
}