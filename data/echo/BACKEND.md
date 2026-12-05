# ECHO — Rust Backend: Сигнальный сервер (v2.0)

> **Статус:** Согласовано  
> **Версия:** 2.0  
> **Стек:** Rust, Axum, Tokio, SQLite, WebSocket, LiveKit Server SDK

---

## 1. Общее описание

Бэкенд ECHO — это сигнальный сервер на Rust, который отвечает за бизнес-логику приложения: создание и управление комнатами, аутентификацию пользователей, выдачу кодов комнат, модерацию (кик, мут, бан), аудит-логи и генерацию JWT-токенов для доступа к LiveKit SFU.

Медиа-потоки (аудио, видео, экран) идут напрямую между клиентами через LiveKit SFU, а не через бэкенд. Бэкенд только координирует подключение.

---

## 2. Структура проекта

```
echo-backend/
├── Cargo.toml
├── Cargo.lock
├── .env.example
├── .gitignore
├── build.rs
├── migrations/
│   ├── 001_initial_schema.sql
│   └── 002_seed_data.sql
├── src/
│   ├── main.rs               # Точка входа, Tokio runtime, HTTP сервер
│   ├── lib.rs
│   ├── config.rs             # Конфигурация из env / .env
│   ├── error.rs              # AppError + IntoResponse
│   ├── state.rs              # AppState (Arc, shared state)
│   ├── db.rs                 # SqlitePool подключение, миграции
│   ├── models/
│   │   ├── mod.rs
│   │   ├── user.rs
│   │   ├── room.rs
│   │   ├── room_code.rs
│   │   ├── participant.rs
│   │   ├── moderation.rs
│   │   ├── session.rs
│   │   ├── audit_log.rs
│   │   └── ws_message.rs     # WebSocket сигнальные сообщения
│   ├── auth/
│   │   ├── mod.rs
│   │   ├── jwt.rs            # Claims, encode/decode (jsonwebtoken)
│   │   ├── password.rs       # argon2: хеширование/проверка
│   │   ├── session.rs        # Управление сессиями
│   │   ├── api_key.rs        # API-ключи
│   │   └── middleware.rs     # Axum auth middleware
│   ├── handlers/
│   │   ├── mod.rs
│   │   ├── auth.rs           # register, login, refresh, logout, me
│   │   ├── rooms.rs          # CRUD комнат
│   │   ├── participants.rs   # Участие в комнате, кик, выход
│   │   ├── moderation.rs     # Кик, бан, мут, промоутинга ролей
│   │   ├── sessions.rs       # Сессии пользователя
│   │   ├── audit.rs          # Аудит-логи
│   │   └── health.rs         # Health check
│   ├── ws/
│   │   ├── mod.rs
│   │   ├── server.rs         # Axum WebSocket upgrade
│   │   ├── hub.rs            # RoomHub: DashMap + broadcast/mpsc
│   │   ├── session.rs        # Одна WebSocket-сессия (чтение/запись)
│   │   ├── messages.rs       # Сериализация SDP/ICE
│   │   └── router.rs         # Маршрутизация сигналов внутри комнаты
│   ├── services/
│   │   ├── mod.rs
│   │   ├── room_service.rs   # Бизнес-логика комнат
│   │   ├── user_service.rs   # Бизнес-логика пользователей
│   │   ├── auth_service.rs   # Аутентификация
│   │   └── moderation_service.rs  # Бизнес-логика модерации
│   ├── repository/
│   │   ├── mod.rs
│   │   ├── user_repo.rs
│   │   ├── room_repo.rs
│   │   ├── participant_repo.rs
│   │   ├── moderation_repo.rs
│   │   ├── session_repo.rs
│   │   └── audit_repo.rs
│   ├── middleware/
│   │   ├── mod.rs
│   │   ├── tracing.rs
│   │   └── request_id.rs
│   ├── utils/
│   │   ├── mod.rs
│   │   ├── validation.rs
│   │   ├── id.rs             # UUID генерация
│   │   └── room_code.rs      # Генерация кодов комнат
│   └── tests/
│       ├── mod.rs
│       ├── auth_tests.rs
│       ├── room_tests.rs
│       └── ws_tests.rs
├── tests/                    # Интеграционные тесты
│   ├── integration_test.rs
│   └── ws_integration.rs
└── docker/
    ├── Dockerfile
    └── docker-compose.yml
```

---

## 3. Зависимости (Cargo.toml)

```toml
[package]
name = "echo-backend"
version = "0.1.0"
edition = "2021"

[dependencies]
axum = "0.7"
tokio = { version = "1", features = ["full"] }
tower = "0.5"
tower-http = { version = "0.5", features = ["trace", "timeout"] }

serde = { version = "1", features = ["derive"] }
serde_json = "1"

sqlx = { version = "0.8", features = ["runtime-tokio-rustls", "sqlite", "migrate", "chrono"] }

jsonwebtoken = "9"
argon2 = "0.5"
rand = "0.8"

dotenvy = "0.15"
uuid = { version = "1", features = ["v4"] }

tracing = "0.1"
tracing-subscriber = { version = "0.3", features = ["env-filter", "json"] }

validator = { version = "0.16", features = ["derive"] }
axum-extra = { version = "0.8", features = ["typed-header", "cookie"] }
dashmap = "6"

[dev-dependencies]
anyhow = "1"
```

---

## 4. Схема базы данных (SQLite DDL)

```sql
-- migrations/001_initial_schema.sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- Пользователи
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    email TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    is_verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at TEXT
);

-- Комнаты
CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    name TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,
    owner_id TEXT NOT NULL,
    max_participants INTEGER NOT NULL DEFAULT 20 CHECK (max_participants BETWEEN 10 AND 20),
    is_public INTEGER NOT NULL DEFAULT 1,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    ended_at TEXT,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Коды комнат (приглашения)
CREATE TABLE IF NOT EXISTS room_codes (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    room_id TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,
    uses_left INTEGER NOT NULL DEFAULT -1,
    expires_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
);

-- Участники комнаты
CREATE TABLE IF NOT EXISTS participants (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    room_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'moderator', 'member')),
    joined_at TEXT NOT NULL DEFAULT (datetime('now')),
    left_at TEXT,
    is_muted INTEGER NOT NULL DEFAULT 0,
    is_banned INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(room_id, user_id)
);

-- Модерация (история действий)
CREATE TABLE IF NOT EXISTS moderation_actions (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    room_id TEXT NOT NULL,
    actor_id TEXT NOT NULL,
    target_user_id TEXT NOT NULL,
    action_type TEXT NOT NULL CHECK (action_type IN ('kick', 'ban', 'mute', 'unmute', 'promote', 'demote')),
    reason TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
    FOREIGN KEY (actor_id) REFERENCES users(id),
    FOREIGN KEY (target_user_id) REFERENCES users(id)
);

-- Сессии (refresh tokens)
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    revoked_at TEXT,
    user_agent TEXT,
    ip_address TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Аудит-логи
CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id TEXT,
    action TEXT NOT NULL,
    resource_type TEXT NOT NULL,
    resource_id TEXT,
    metadata TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- API-ключи
CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    key_hash TEXT NOT NULL UNIQUE,
    scopes TEXT NOT NULL DEFAULT 'read',
    expires_at TEXT,
    last_used_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    revoked_at TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Индексы
CREATE INDEX IF NOT EXISTS idx_rooms_code ON rooms(code);
CREATE INDEX IF NOT EXISTS idx_rooms_owner ON rooms(owner_id);
CREATE INDEX IF NOT EXISTS idx_participants_room ON participants(room_id);
CREATE INDEX IF NOT EXISTS idx_participants_user ON participants(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_moderation_room ON moderation_actions(room_id);
CREATE INDEX IF NOT EXISTS idx_room_codes_room ON room_codes(room_id);
```

---

## 5. Модули и ответственность

| Модуль | Ответственность |
|--------|----------------|
| `config` | Загрузка переменных окружения, валидация секретов |
| `state` | `AppState` — общий состояние (DB pool, конфиг, WebSocket хаб) |
| `db` | Инициализация `SqlitePool`, миграции |
| `models` | Domain модели: `User`, `Room`, `Participant`, `WsSignal` |
| `auth/jwt` | Создание и валидация JWT (HS256), Claims |
| `auth/password` | Argon2id хеширование и верификация паролей |
| `auth/middleware` | Axum middleware: извлечение токена из `Authorization: Bearer` |
| `handlers/auth` | Register, login, refresh, logout, me |
| `handlers/rooms` | Создание, получение, обновление, удаление комнат |
| `handlers/participants` | Список участников, кик, выход |
| `handlers/moderation` | Бан, мут, промоутинга ролей |
| `ws/hub` | `RoomHub` — управление комнатами WebSocket, рассылка сигналов |
| `ws/server` | WebSocket upgrade хендлер, разделение на чтение/запись |
| `services/room_service` | Бизнес-логика комнат (лимит 10–20, код комнаты) |
| `repository/*` | SQL запросы через `sqlx`, маппинг в модели |
| `middleware/tracing` | Tracing spans для каждого HTTP/WS запроса |

---

## 6. Модель авторизации

### Компоненты

| Компонент | Описание | Crate |
|-----------|----------|-------|
| Хеширование паролей | Argon2id, соль автоматически | `argon2` |
| Access JWT | HS256, TTL 15 мин, содержит `sub`, `email`, `exp`, `iat`, `typ` | `jsonwebtoken` |
| Refresh token | Хранится в БД (хеш), TTL 7–30 дней, отзыв через `revoked_at` | `sqlx` |
| Сессии | Отслеживание активных сессий, IP, User-Agent | `sqlx` |
| API-ключи | Хешируются в БД, скопы, срок действия | `sqlx` |

### JWT Claims (фрагмент кода)

```rust
use serde::{Serialize, Deserialize};
use jsonwebtoken::{encode, decode, Header, Algorithm, Validation, EncodingKey, DecodingKey};
use chrono::{Utc, Duration};

#[derive(Debug, Serialize, Deserialize)]
pub struct Claims {
    pub sub: String,      // user_id
    pub email: String,
    pub exp: usize,
    pub iat: usize,
    pub typ: String,      // "access" | "refresh"
}

impl Claims {
    pub fn new(user_id: &str, email: &str, token_type: &str, ttl: Duration) -> Self {
        let now = Utc::now();
        Self {
            sub: user_id.to_string(),
            email: email.to_string(),
            exp: (now + ttl).timestamp() as usize,
            iat: now.timestamp() as usize,
            typ: token_type.to_string(),
        }
    }

    pub fn encode(&self, secret: &[u8]) -> Result<String, jsonwebtoken::errors::Error> {
        encode(&Header::new(Algorithm::HS256), self, &EncodingKey::from_secret(secret))
    }

    pub fn decode(token: &str, secret: &[u8]) -> Result<Self, jsonwebtoken::errors::Error> {
        let validation = Validation::new(Algorithm::HS256);
        let data = decode::<Claims>(token, &DecodingKey::from_secret(secret), &validation)?;
        Ok(data.claims)
    }
}
```

### Argon2 пароли

```rust
use argon2::{Argon2, PasswordHash, PasswordHasher, PasswordVerifier};
use argon2::password_hash::{rand_core::OsRng, SaltString};

pub fn hash_password(password: &str) -> Result<String, AppError> {
    let salt = SaltString::generate(&mut OsRng);
    let argon2 = Argon2::default();
    let hash = argon2.hash_password(password.as_bytes(), &salt)?.to_string();
    Ok(hash)
}

pub fn verify_password(password: &str, hash: &str) -> Result<bool, AppError> {
    let parsed_hash = PasswordHash::new(hash)?;
    Ok(Argon2::default().verify_password(password.as_bytes(), &parsed_hash).is_ok())
}
```

### Auth middleware (Axum)

```rust
use axum::{extract::{State, Request}, middleware::Next, response::Response, http::header};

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
    let user = user_repo::get_by_id(&state.db, &claims.sub).await?
        .ok_or(AppError::UserNotFound)?;

    if !user.is_active {
        return Err(AppError::UserInactive);
    }

    request.extensions_mut().insert(AuthUser { id: user.id, email: user.email });
    Ok(next.run(request).await)
}
```

---

## 7. Axum роутинг

### REST API + WebSocket

```rust
use axum::routing::{get, post, put, delete};
use axum::Router;
use tower_http::trace::TraceLayer;
use crate::state::AppState;
use crate::middleware::auth_middleware;

pub fn app(state: Arc<AppState>) -> Router {
    Router::new()
        // Health
        .route("/health", get(handlers::health::health_check))

        // Auth (публичные)
        .route("/api/v1/auth/register", post(handlers::auth::register))
        .route("/api/v1/auth/login", post(handlers::auth::login))
        .route("/api/v1/auth/refresh", post(handlers::auth::refresh))
        .route("/api/v1/auth/logout", post(handlers::auth::logout))
        .route("/api/v1/auth/me", get(handlers::auth::me))
            .route_layer(middleware::from_fn_with_state(state.clone(), auth_middleware))

        // Rooms
        .route("/api/v1/rooms", post(handlers::rooms::create_room))
        .route("/api/v1/rooms", get(handlers::rooms::list_rooms))
        .route("/api/v1/rooms/:id", get(handlers::rooms::get_room))
        .route("/api/v1/rooms/:id", put(handlers::rooms::update_room))
        .route("/api/v1/rooms/:id", delete(handlers::rooms::delete_room))
        .route("/api/v1/rooms/:id/join", post(handlers::rooms::join_room))
        .route("/api/v1/rooms/:id/leave", post(handlers::rooms::leave_room))

        // Participants
        .route("/api/v1/rooms/:room_id/participants", get(handlers::participants::list))
        .route("/api/v1/rooms/:room_id/participants/:user_id", delete(handlers::participants::kick))

        // Moderation
        .route("/api/v1/rooms/:room_id/moderation/ban", post(handlers::moderation::ban))
        .route("/api/v1/rooms/:room_id/moderation/mute", post(handlers::moderation::mute))

        // Sessions
        .route("/api/v1/sessions", get(handlers::sessions::list))
        .route("/api/v1/sessions/:id", delete(handlers::sessions::revoke))

        // API Keys
        .route("/api/v1/api-keys", post(handlers::auth::create_api_key))
        .route("/api/v1/api-keys", get(handlers::auth::list_api_keys))

        // WebSocket сигнализация WebRTC
        .route("/api/v1/ws/rooms/:room_id/signal", get(handlers::ws::signal_handler))

        .layer(TraceLayer::new_for_http())
        .with_state(state)
}
```

---

## 8. Tokio модель

### AppState

```rust
use std::sync::Arc;
use sqlx::SqlitePool;
use tokio::sync::RwLock;
use crate::ws::hub::RoomHub;

pub struct AppState {
    pub db: SqlitePool,
    pub config: Arc<Config>,
    pub ws_hub: Arc<RwLock<RoomHub>>,
}
```

### RoomHub (DashMap + mpsc + broadcast)

```rust
use tokio::sync::mpsc;
use dashmap::DashMap;
use std::sync::Arc;

pub struct RoomHub {
    rooms: DashMap<String, RoomState>,
}

struct RoomState {
    signal_tx: broadcast::Sender<WsSignal>,
    clients: DashMap<String, mpsc::UnboundedSender<WsSignal>>,
}

impl RoomHub {
    pub fn new() -> Self {
        Self { rooms: DashMap::new() }
    }

    pub async fn join(&self, room_id: String, user_id: String) -> mpsc::UnboundedReceiver<WsSignal> {
        let room = self.rooms.entry(room_id.clone()).or_insert_with(|| {
            let (tx, _) = broadcast::channel(128);
            RoomState {
                signal_tx: tx,
                clients: DashMap::new(),
            }
        });

        let (tx, rx) = mpsc::unbounded_channel();
        room.clients.insert(user_id, tx);
        rx
    }

    pub async fn leave(&self, room_id: &str, user_id: &str) {
        if let Some(mut room) = self.rooms.get_mut(room_id) {
            room.clients.remove(user_id);
            if room.clients.is_empty() {
                self.rooms.remove(room_id);
            }
        }
    }

    pub async fn send_to_user(&self, room_id: &str, user_id: &str, message: WsSignal) {
        if let Some(room) = self.rooms.get(room_id) {
            if let Some(tx) = room.clients.get(user_id) {
                let _ = tx.send(message);
            }
        }
    }
}
```

### Модель задач

```
[Main Task] tokio::main
  ├─ [Axum Server] axum::serve(listener, app)
  │     ├─ HTTP запросы → хендлеры REST
  │     └─ WebSocket апгрейд → ws::session::handle
  │           ├─ [Read Task] чтение входящих WS сообщений
  │           └─ [Write Task] запись исходящих WS сообщений (mpsc receiver)
  └─ [Room Hub] управление DashMap комнат (внутри RoomHub, без отдельной задачи)
```

---

## 9. Модель комнат

### Ограничения

- **Лимит участников**: 10–20 (CHECK constraint в SQL + валидация в коде)
- **Код комнаты**: уникальный короткий код (например, 6 алфавитно-цифровых символов)
- **Владелец**: может удалить комнату, назначать модераторов
- **Модератор**: может кикать, банить, мутить участников

### Сервис комнат (фрагмент кода)

```rust
pub async fn create_room(
    db: &SqlitePool,
    owner_id: &str,
    name: &str,
    max_participants: i32,
    is_public: bool,
) -> Result<Room, AppError> {
    if !(10..=20).contains(&max_participants) {
        return Err(AppError::Validation("max_participants must be between 10 and 20".into()));
    }

    let code = generate_room_code()?;

    let room = sqlx::query_as!(
        Room,
        r#"INSERT INTO rooms (name, code, owner_id, max_participants, is_public)
           VALUES (?1, ?2, ?3, ?4, ?5)
           RETURNING *"#,
        name, code, owner_id, max_participants, is_public
    )
    .fetch_one(db)
    .await?;

    sqlx::query!(
        r#"INSERT INTO participants (room_id, user_id, role)
           VALUES (?1, ?2, 'owner')"#,
        room.id, owner_id
    )
    .execute(db)
    .await?;

    Ok(room)
}

pub async fn join_room(
    db: &SqlitePool,
    room_id: &str,
    user_id: &str,
) -> Result<Room, AppError> {
    let room = sqlx::query_as!(Room, r#"SELECT * FROM rooms WHERE id = ?1 AND is_active = 1"#, room_id)
        .fetch_optional(db)
        .await?
        .ok_or(AppError::RoomNotFound)?;

    let count: i32 = sqlx::query_scalar!(
        r#"SELECT COUNT(*) FROM participants WHERE room_id = ?1 AND left_at IS NULL"#,
        room_id
    )
    .fetch_one(db)
    .await?
    .unwrap_or(0);

    if count >= room.max_participants {
        return Err(AppError::RoomFull);
    }

    let is_banned: Option<bool> = sqlx::query_scalar!(
        r#"SELECT is_banned FROM participants WHERE room_id = ?1 AND user_id = ?2"#,
        room_id, user_id
    )
    .fetch_optional(db)
    .await?;

    if is_banned == Some(true) {
        return Err(AppError::UserBanned);
    }

    sqlx::query!(
        r#"INSERT INTO participants (room_id, user_id, role)
           VALUES (?1, ?2, 'member')
           ON CONFLICT(room_id, user_id) DO UPDATE SET left_at = NULL, is_banned = 0"#,
        room_id, user_id
    )
    .execute(db)
    .await?;

    Ok(room)
}
```

---

## 10. WebSocket сигнализация WebRTC

### Протокол сигнальных сообщений

```rust
use serde::{Serialize, Deserialize};

#[derive(Debug, Serialize, Deserialize)]
#[serde(tag = "type", content = "data")]
pub enum WsSignal {
    #[serde(rename = "join")]
    Join { room_id: String, user_id: String },

    #[serde(rename = "leave")]
    Leave { room_id: String, user_id: String },

    #[serde(rename = "offer")]
    Offer { sdp: String, to: String },

    #[serde(rename = "answer")]
    Answer { sdp: String, to: String },

    #[serde(rename = "ice-candidate")]
    IceCandidate { candidate: String, to: String },

    #[serde(rename = "error")]
    Error { code: String, message: String },
}
```

### Поток сигналов

```
Клиент A                    Сервер ECHO                    Клиент B
   │                             │                            │
   │── WS Connect (room: X) ─────▶│                            │
   │◀── Join Acknowledgment ──────│                            │
   │                             │                            │
   │── SDP Offer ───────────────▶│                            │
   │                             │── SDP Offer ─────────────▶│
   │                             │                            │
   │                             │◀── SDP Answer ───────────│
   │◀── SDP Answer ─────────────▶│                            │
   │                             │                            │
   │── ICE Candidate ───────────▶│                            │
   │                             │── ICE Candidate ─────────▶│
   │                             │                            │
   │── WebRTC P2P (медиа) ───────┴────────────────────────────▶│
```

### WebSocket хендлер

```rust
use axum::{
    extract::{ws::{WebSocket, WebSocketUpgrade}, State, Path},
    response::Response,
};
use tokio::sync::mpsc;
use futures_util::{SinkExt, StreamExt};

pub async fn signal_handler(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
    Path(room_id): Path<String>,
) -> Response {
    ws.on_upgrade(move |socket| handle_socket(socket, state, room_id))
}

async fn handle_socket(
    mut socket: WebSocket,
    state: Arc<AppState>,
    room_id: String,
) {
    let (mut sender, mut receiver) = socket.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<WsSignal>();

    let read_task = tokio::spawn(async move {
        while let Some(Ok(msg)) = receiver.next().await {
            if let axum::extract::ws::Message::Text(text) = msg {
                if let Ok(signal) = serde_json::from_str::<WsSignal>(&text) {
                    match signal {
                        WsSignal::Join { user_id, .. } => {
                            state.ws_hub.write().await.join(room_id.clone(), user_id.clone()).await;
                        }
                        WsSignal::Offer { to, sdp, .. } => {
                            state.ws_hub.read().await.send_to_user(&room_id, &to, WsSignal::Offer { sdp, to: room_id.clone() }).await;
                        }
                        WsSignal::Answer { to, sdp, .. } => {
                            state.ws_hub.read().await.send_to_user(&room_id, &to, WsSignal::Answer { sdp, to: room_id.clone() }).await;
                        }
                        WsSignal::IceCandidate { to, candidate, .. } => {
                            state.ws_hub.read().await.send_to_user(&room_id, &to, WsSignal::IceCandidate { candidate, to: room_id.clone() }).await;
                        }
                        _ => {}
                    }
                }
            }
        }
        drop(tx);
    });

    let write_task = tokio::spawn(async move {
        while let Some(signal) = rx.recv().await {
            if let Ok(json) = serde_json::to_string(&signal) {
                if sender.send(axum::extract::ws::Message::Text(json)).await.is_err() {
                    break;
                }
            }
        }
    });

    let _ = tokio::join!(read_task, write_task);
}
```

---

## 11. Валидация, ошибки, логирование

### AppError

```rust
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
    RoomFull,
    UserBanned,
    Validation(String),
    Database(sqlx::Error),
    JwtError(jsonwebtoken::errors::Error),
    Argon2Error(argon2::Error),
    SerdeJson(serde_json::Error),
    Internal(String),
}

impl axum::response::IntoResponse for AppError {
    fn into_response(self) -> Response {
        let (status, error_message) = match &self {
            AppError::NotFound => (StatusCode::NOT_FOUND, "Resource not found"),
            AppError::Unauthorized => (StatusCode::UNAUTHORIZED, "Unauthorized"),
            AppError::Forbidden => (StatusCode::FORBIDDEN, "Forbidden"),
            AppError::RoomFull => (StatusCode::BAD_REQUEST, "Room is full"),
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
```

### Tracing

```rust
use tracing::{info, instrument, Span};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

pub fn init_tracing() {
    tracing_subscriber::registry()
        .with(tracing_subscriber::EnvFilter::from_default_env())
        .with(tracing_subscriber::fmt::layer())
        .init();
}

#[instrument(fields(room_id, user_id), skip_all)]
pub async fn join_room_handler(...) -> Result<..., AppError> {
    tracing::info!("User joining room");
    Span::current().record("room_id", &tracing::field::display(&room_id));
    // ...
}
```

---

## 12. Тестирование

### Unit-тесты (in-memory SQLite)

```rust
// src/tests/room_tests.rs
use sqlx::sqlite::SqlitePoolOptions;

async fn test_db() -> SqlitePool {
    SqlitePoolOptions::new()
        .connect("sqlite::memory:")
        .await
        .unwrap()
}

#[tokio::test]
async fn test_create_room_respects_participant_limit() {
    let pool = test_db().await;
    sqlx::migrate!("./migrations").run(&pool).await.unwrap();

    let result = room_service::create_room(&pool, "user-1", "Test", 25, true).await;
    assert!(result.is_err());
    assert!(matches!(result.unwrap_err(), AppError::Validation(_)));
}

#[tokio::test]
async fn test_jwt_roundtrip() {
    let claims = Claims::new("user-1", "test@example.com", "access", chrono::Duration::minutes(15));
    let token = claims.encode(b"secret").unwrap();
    let decoded = Claims::decode(&token, b"secret").unwrap();
    assert_eq!(decoded.sub, "user-1");
}
```

### Интеграционные тесты

```rust
// tests/integration_test.rs
use axum::body::Body;
use http::{Request, StatusCode};
use tower::ServiceExt;

#[tokio::test]
async fn test_register_login_flow() {
    let app = crate::app(state.clone());

    let response = app.oneshot(
        Request::builder()
            .uri("/api/v1/auth/register")
            .method(http::Method::POST)
            .header("content-type", "application/json")
            .body(Body::from(r#"{"email":"test@test.com","username":"test","password":"secret123"}"#))
            .unwrap()
    ).await.unwrap();

    assert_eq!(response.status(), StatusCode::CREATED);
}
```

---

## 13. Конфигурация

### .env.example

```
ECHO_ENV=development
ECHO_HOST=0.0.0.0
ECHO_PORT=3000
ECHO_DATABASE_URL=sqlite:./data/echo.db
ECHO_JWT_SECRET=change-me-in-production-min-32-chars
ECHO_JWT_ACCESS_TTL_MINUTES=15
ECHO_JWT_REFRESH_TTL_DAYS=7
ECHO_MAX_PARTICIPANTS_DEFAULT=20
ECHO_LOG_LEVEL=debug
```

### config.rs (фрагмент)

```rust
use serde::Deserialize;
use dotenvy::dotenv;

#[derive(Debug, Clone, Deserialize)]
pub struct Config {
    pub env: String,
    pub host: String,
    pub port: u16,
    pub database_url: String,
    pub jwt_secret: String,
    pub jwt_access_ttl_minutes: i64,
    pub jwt_refresh_ttl_days: i64,
    pub max_participants_default: i32,
    pub log_level: String,
}

impl Config {
    pub fn from_env() -> Result<Self, Box<dyn std::error::Error>> {
        dotenv().ok();
        Ok(Self {
            env: std::env::var("ECHO_ENV").unwrap_or_else(|_| "development".to_string()),
            host: std::env::var("ECHO_HOST").unwrap_or_else(|_| "0.0.0.0".to_string()),
            port: std::env::var("ECHO_PORT").unwrap_or_else(|_| "3000".to_string()).parse()?,
            database_url: std::env::var("ECHO_DATABASE_URL").unwrap_or_else(|_| "sqlite:./echo.db".to_string()),
            jwt_secret: std::env::var("ECHO_JWT_SECRET").expect("ECHO_JWT_SECRET is required"),
            jwt_access_ttl_minutes: std::env::var("ECHO_JWT_ACCESS_TTL_MINUTES").unwrap_or_else(|_| "15".to_string()).parse()?,
            jwt_refresh_ttl_days: std::env::var("ECHO_JWT_REFRESH_TTL_DAYS").unwrap_or_else(|_| "7".to_string()).parse()?,
            max_participants_default: std::env::var("ECHO_MAX_PARTICIPANTS_DEFAULT").unwrap_or_else(|_| "20".to_string()).parse()?,
            log_level: std::env::var("ECHO_LOG_LEVEL").unwrap_or_else(|_| "info".to_string()),
        })
    }
}
```

**Важно:** `.env` добавляется в `.gitignore`. Секреты не коммитится в репозиторий.

---

## 14. Ограничения

| Ограничение | Описание |
|-------------|----------|
| **SQLite** | Подходит для небольших/средних нагрузок. Для высоконагруженных сценариев нужен PostgreSQL. |
| **WebSocket сигнализация** | Сервер только проксирует SDP/ICE; медиа поток идет P2P (WebRTC), сервер не участвует в медиа. |
| **Лимит комнат** | 10–20 участников на комнату (жесткое ограничение в схеме и коде). |
| **Один процесс** | Все комнаты в памяти одного экземпляра. Для горизонтального масштабирования нужен Redis Pub/Sub вместо `broadcast` каналов. |
| **Токены** | JWT access token короткоживущий. Отзыв refresh токена через БД (`revoked_at`). |

---

## 15. Точка входа (main.rs)

```rust
#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    tracing_subscriber::registry()
        .with(tracing_subscriber::EnvFilter::from_default_env())
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Config::from_env()?;
    let pool = SqlitePoolOptions::new()
        .max_connections(10)
        .connect(&config.database_url)
        .await?;

    sqlx::migrate!("./migrations").run(&pool).await?;

    let state = Arc::new(AppState {
        db: pool,
        config: Arc::new(config.clone()),
        ws_hub: Arc::new(tokio::sync::RwLock::new(RoomHub::new())),
    });

    let app = router(state);
    let listener = tokio::net::TcpListener::bind(format!("{}:{}", config.host, config.port)).await?;

    tracing::info!("Server listening on {}:{}", config.host, config.port);
    axum::serve(listener, app).await?;

    Ok(())
}
```

---

## 16. API Endpoints (REST)

| Метод | Endpoint | Описание | Авторизация |
|-------|----------|----------|-------------|
| GET | `/health` | Проверка работоспособности | Нет |
| POST | `/api/v1/auth/register` | Регистрация пользователя | Нет |
| POST | `/api/v1/auth/login` | Вход в систему | Нет |
| POST | `/api/v1/auth/refresh` | Обновление access токена | Нет |
| POST | `/api/v1/auth/logout` | Выход из системы | Да |
| GET | `/api/v1/auth/me` | Информация о текущем пользователе | Да |
| POST | `/api/v1/rooms` | Создание комнаты | Да |
| GET | `/api/v1/rooms` | Список комнат | Да |
| GET | `/api/v1/rooms/:id` | Информация о комнате | Да |
| PUT | `/api/v1/rooms/:id` | Обновление комнаты | Да (владелец) |
| DELETE | `/api/v1/rooms/:id` | Удаление комнаты | Да (владелец) |
| POST | `/api/v1/rooms/:id/join` | Вход в комнату | Да |
| POST | `/api/v1/rooms/:id/leave` | Выход из комнаты | Да |
| GET | `/api/v1/rooms/:room_id/participants` | Список участников | Да |
| DELETE | `/api/v1/rooms/:room_id/participants/:user_id` | Кик участника | Да (модератор) |
| POST | `/api/v1/rooms/:room_id/moderation/ban` | Бан участника | Да (модератор) |
| POST | `/api/v1/rooms/:room_id/moderation/mute` | Мут участника | Да (модератор) |
| GET | `/api/v1/sessions` | Список сессий | Да |
| DELETE | `/api/v1/sessions/:id` | Отзыв сессии | Да |
| POST | `/api/v1/api-keys` | Создание API-ключа | Да |
| GET | `/api/v1/api-keys` | Список API-ключей | Да |
| GET | `/api/v1/ws/rooms/:room_id/signal` | WebSocket сигнализация | Да |

---

## 17. Источники и ссылки

| Ресурс | Ссылка |
|--------|--------|
| Axum (web framework) | https://docs.rs/axum |
| Tokio (async runtime) | https://docs.rs/tokio |
| sqlx (SQL toolkit) | https://docs.rs/sqlx |
| Serde (serialization) | https://docs.rs/serde |
| jsonwebtoken (JWT) | https://docs.rs/jsonwebtoken |
| argon2 (password hashing) | https://docs.rs/argon2 |
| tracing (logging) | https://docs.rs/tracing |
| tracing-subscriber | https://docs.rs/tracing-subscriber |
| tower (middleware) | https://docs.rs/tower |
| dashmap (concurrent map) | https://docs.rs/dashmap |
| LiveKit Server SDK | https://docs.livekit.io/server/ |

---

## 18. Резюме

Бэкенд ECHO на Rust/Axum/Tokio/SQLite отвечает за сигнализацию и бизнес-логику: комнаты, коды доступа, аутентификацию, модерацию, аудит. WebSocket используется для сигнализации WebRTC (SDP/ICE), а медиа-потоки идут через LiveKit SFU. Код модульный, с разделением на хендлеры, сервисы, репозитории и middleware. Все секреты хранятся в переменных окружения, не в репозитории.