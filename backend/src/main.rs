mod config;
mod error;
mod state;
mod db;
mod models;
mod auth;
mod handlers;
mod ws;
mod services;
mod repository;
mod middleware;
mod utils;

use std::sync::Arc;
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

use crate::config::Config;
use crate::state::AppState;

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Инициализация логирования
    tracing_subscriber::registry()
        .with(tracing_subscriber::EnvFilter::from_default_env())
        .with(tracing_subscriber::fmt::layer())
        .init();

    tracing::info!("Starting ECHO signal server...");

    // Загрузка конфигурации
    let config = Config::from_env()?;
    tracing::info!("Configuration loaded: {}:{}", config.host, config.port);

    // Подключение к базе данных
    let options = config.database_url.parse::<sqlx::sqlite::SqliteConnectOptions>()?
        .create_if_missing(true)
        .journal_mode(sqlx::sqlite::SqliteJournalMode::Wal);
    let pool = sqlx::sqlite::SqlitePoolOptions::new()
        .max_connections(10)
        .connect_with(options)
        .await?;

    // Запуск миграций
    sqlx::migrate!("./migrations").run(&pool).await?;
    tracing::info!("Database migrations applied");

    // Создание shared state
    let state = Arc::new(AppState {
        db: pool,
        ai: services::nvidia_chat::NvidiaChat::from_env()?,
        config: Arc::new(config.clone()),
        ws_hub: Arc::new(tokio::sync::RwLock::new(ws::hub::RoomHub::new())),
    });

    // Построение роутера
    let app = handlers::router(state);

    // Запуск сервера
    let listener = tokio::net::TcpListener::bind(format!("{}:{}", config.host, config.port)).await?;
    tracing::info!("ECHO signal server listening on {}:{}", config.host, config.port);

    axum::serve(listener, app).await?;

    Ok(())
}