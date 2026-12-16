pub mod auth;
mod mail;
pub mod social;
pub mod channel;
pub mod rooms;
pub mod participants;
pub mod moderation;
pub mod sessions;
pub mod safety;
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

        .route("/api/v1/auth/reset-code", axum::routing::post(mail::reset_code))
        .route("/api/v1/auth/reset-password", axum::routing::post(mail::reset_password))
        // Auth (публичные)
        .route("/api/v1/auth/register", axum::routing::post(crate::handlers::auth::register))
        .route("/api/v1/auth/login", axum::routing::post(crate::handlers::auth::login))
        .route("/api/v1/auth/refresh", axum::routing::post(crate::handlers::auth::refresh));

    let protected = Router::new()
        .route("/api/v1/cards/:id", axum::routing::get(profile::card))
        .route("/api/v1/card", axum::routing::post(profile::customize))
        .route("/api/v1/blocks", axum::routing::get(safety::blocks))
        .route("/api/v1/blocks/:id", axum::routing::post(safety::block).delete(safety::unblock))
        .route("/api/v1/reports", axum::routing::post(safety::report))
        .route("/api/v1/account/delete", axum::routing::post(safety::erase))
        .route("/api/v1/social", axum::routing::post(social::status))
        .route("/api/v1/admin", axum::routing::get(social::overview).post(social::manage))
        .route("/api/v1/rooms/:id/pulse", axum::routing::post(social::pulse))
        .route("/api/v1/rooms/:id/messages/:message_id/change", axum::routing::post(social::change))
        .route("/api/v1/auth/email", axum::routing::get(mail::status).post(mail::verify))
        .route("/api/v1/auth/logout", axum::routing::post(crate::handlers::auth::logout))
        .route("/api/v1/auth/me", axum::routing::get(crate::handlers::auth::me))


        .route("/api/v1/rooms/by-code/:code/join", axum::routing::post(rooms::join_by_code))

        .route("/api/v1/friends", axum::routing::get(friends::list).post(friends::request))
        .route("/api/v1/friends/:id", axum::routing::post(friends::accept).delete(friends::remove))

        .route("/api/v1/profile", axum::routing::get(profile::me).post(profile::update))
        .route("/api/v1/profile/birth-date", axum::routing::get(profile::birthday).post(profile::set_birth_date))
        .route("/api/v1/rooms/:room_id/profiles", axum::routing::get(profile::participants))

        .route("/api/v1/channel-links/:token/join", axum::routing::post(rooms::join_by_link))
        .route("/api/v1/rooms/:id/access", axum::routing::get(channel::access).post(channel::set_access))
        .route("/api/v1/rooms/:id/link", axum::routing::post(channel::create_link).delete(channel::revoke_link))
        .route("/api/v1/rooms/:id/requests/:user", axum::routing::post(channel::respond_request))
        .route("/api/v1/rooms/:id/notifications", axum::routing::get(channel::notification_setting).post(channel::set_notification_setting))
        .route("/api/v1/channel-unread", axum::routing::get(channel::unread))
        .route("/api/v1/rooms/:id/read", axum::routing::post(channel::mark_read))
        .route("/api/v1/channel-invitations", axum::routing::get(channel::invitations))
        .route("/api/v1/channel-invitations/:id", axum::routing::delete(channel::dismiss))
        .route("/api/v1/rooms/:id/messages", axum::routing::get(channel::history).post(channel::send)
            .layer(axum::extract::DefaultBodyLimit::max(7_100_000)))
        .route("/api/v1/rooms/:id/messages/:message_id/file", axum::routing::get(channel::download))
        .route("/api/v1/rooms/:id/background", axum::routing::get(channel::wallpaper))
        .route("/api/v1/rooms/:id/settings", axum::routing::post(channel::settings))
        .route("/api/v1/rooms/:id/invitations", axum::routing::post(channel::invite))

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
    if let Some(origin) = state.config.web_origin.as_deref() {
        origins.push(HeaderValue::from_str(origin).expect("validated ECHO_WEB_ORIGIN"));
    }
    let cors = tower_http::cors::CorsLayer::new()
        .allow_origin(origins)
        .allow_methods([Method::GET, Method::POST, Method::DELETE])
        .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE]);

    public.merge(protected).layer(cors)
        .layer(tower_http::trace::TraceLayer::new_for_http())
        .with_state(state)
}
#[cfg(test)]
mod tests {
    use super::*;
    use axum::{body::Body, http::{header, Request, StatusCode}};
    use tower::ServiceExt;

    #[tokio::test]
    async fn allows_pages_origin_for_authenticated_browser_requests() {
        let pages = "https://3atohipobah.github.io";
        let config = crate::config::Config {
            env: "production".into(),
            host: "127.0.0.1".into(),
            port: 13000,
            database_url: "sqlite::memory:".into(),
            jwt_secret: "test".into(),
            jwt_access_ttl_minutes: 15,
            jwt_refresh_ttl_days: 7,
            max_participants_default: 20,
            log_level: "info".into(),
            web_origin: Some(pages.into()),
        };
        let state = Arc::new(AppState {
            db: sqlx::SqlitePool::connect_lazy(&config.database_url).unwrap(),
            ai: None,
            config: Arc::new(config),
            ws_hub: Arc::new(tokio::sync::RwLock::new(crate::ws::hub::RoomHub::new())),
        });
        let app = router(state);

        for origin in [pages, "https://example.com"] {
            let request = Request::builder()
                .method("OPTIONS")
                .uri("/api/v1/rooms")
                .header(header::ORIGIN, origin)
                .header(header::ACCESS_CONTROL_REQUEST_METHOD, "POST")
                .header(header::ACCESS_CONTROL_REQUEST_HEADERS, "authorization,content-type")
                .body(Body::empty())
                .unwrap();
            let response = app.clone().oneshot(request).await.unwrap();
            let allowed = response.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN);
            if origin == pages {
                assert_eq!(response.status(), StatusCode::OK);
                assert_eq!(allowed.unwrap(), pages);
            } else {
                assert!(allowed.is_none());
            }
        }
    }
}
