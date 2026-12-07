use std::sync::Arc;
use sqlx::SqlitePool;
use tokio::sync::RwLock;
use crate::config::Config;
use crate::ws::hub::RoomHub;

pub struct AppState {
    pub db: SqlitePool,
    pub ai: Option<crate::services::nvidia_chat::NvidiaChat>,
    pub config: Arc<Config>,
    pub ws_hub: Arc<RwLock<RoomHub>>,
}