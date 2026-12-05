# ECHO — Архитектура голосового мессенджера для Windows (v2.0)

> **Статус:** Согласовано  
> **Версия:** 2.0  
> **Дата:** 2024  
> **Целевая платформа:** Windows (Tauri 2)  
> **Количество участников:** 10–20 на комнату

---

## 1. Общее описание

ECHO — лёгкий голосовой мессенджер для Windows с комнатами по коду, голосовой связью, демонстрацией экрана и модерацией. Приложение разделяет ответственность между **сигнальным сервером** (бизнес-логика, комнаты, коды, роли, модерация, SQLite) и **LiveKit SFU** (медиа-транспорт: WebRTC аудио/видео/экран, селективная пересылка потоков).

Клиент работает на **Tauri 2** (Rust + React + TypeScript + Tailwind). Сервер разворачивается на домашнем Windows ПК (этап 1–2) и на VPS (этап 3) через Docker Compose. GitHub используется только для кода, документации, релизов и сайта — **не** как постоянный хостинг голосового сервера.

---

## 2. Топология сети

```
┌─────────────────────┐      WSS/HTTPS      ┌─────────────────────────┐
│   Клиент Windows    │◄───────────────────►│  Сигнальный сервер      │
│   (Tauri 2 + React) │      (порт 443)     │  (Rust/Axum + Tokio)    │
│                     │                     │                         │
│  • WebRTC клиент    │────────────────────►│  • REST API             │
│  • LiveKit Client   │   ICE/SDP/WebRTC    │  • WebSocket сигнализац.│
│  • WebSocket клиент │                     │  • LiveKit Server SDK   │
│  • Локальный кэш    │                     │  • SQLite               │
│  (SQLite)           │                     │  • JWT токены           │
└──────────┬──────────┘                     └──────────┬──────────────┘
           │                                          │
           │                                          │ gRPC/WebRTC
           │                                          ▼
           │                              ┌─────────────────────┐
           │                              │   LiveKit SFU       │
           │                              │   (медиа-сервер)    │
           │                              │                     │
           │                              │  • Rooms            │
           │                              │  • Participants     │
           │                              │  • Tracks (аудио,   │
           │                              │    видео, экран)    │
           │                              └──────────┬──────────┘
           │                                         │
           │                                         ▼
           │                              Клиенты-участники (WebRTC)
           │
           ▼
   HTTPS/WSS через Caddy/Nginx (обратный прокси + SSL)
```

---

## 3. Разделение ответственности

| Аспект | Сигнальный сервер (Rust/Axum) | LiveKit SFU |
|--------|------------------------------|-------------|
| **Протокол клиента** | HTTP REST + WebSocket (сигнализация) | WebRTC (SRTP/SRTCP) |
| **Комнаты** | Создание, удаление, код доступа, список участников, роли | LiveKit Rooms (медиа-комнаты) |
| **Участники** | Регистрация, аутентификация, профиль, статус | LiveKit Participants (медиа-участники) |
| **Роли и права** | Владелец, модератор, участник; ACL на уровне приложения | Токены доступа к комнате с правами publish/subscribe |
| **Код комнаты** | Генерация, валидация, привязка к комнате | Не участвует |
| **Кик/мут/бан** | Принятие решения, отправка команды LiveKit (Server API) | Выполнение: разрыв соединения, отключение трека |
| **Демо экрана** | Координация (кто показывает), сигнализация начала/окончания | Передача видеопотока экрана через SFU |
| **Хранение** | SQLite: комнаты, пользователи, история, аудит-логи | Нет постоянного хранения (только активные сессии) |
| **WebSocket** | Клиент ↔ Сервер (сигнализация, события комнаты) | Не используется для клиентов (только Server SDK) |

---

## 4. Компоненты системы

### 4.1 Клиент (Tauri 2 + React + TypeScript + Tailwind)

| Компонент | Назначение | Технологии |
|-----------|------------|------------|
| Tauri Core | Десктоп-оболочка, доступ к ОС (микрофон, экран, уведомления, IPC) | Rust, Tauri 2 |
| React UI | Интерфейс: комната, список участников, управление, экран | React 18+, TypeScript, Tailwind CSS |
| WebRTC Client | Подключение к LiveKit SFU, публикация/подписка на треки | livekit-client-js |
| WebSocket Client | Сигнализация с Axum сервером (комнаты, коды, события) | ws/wss |
| HTTP Client | REST API вызовы (создание комнаты, вход, профиль) | fetch/axios |
| Локальный кэш (SQLite) | Кэш комнат, профилей, последних сообщений | better-sqlite3 (в Tauri) |
| Экранный демонстратор | Capture экрана Windows → видеопоток для WebRTC | Tauri screen capture API |

### 4.2 Сигнальный сервер (Rust + Axum + Tokio + SQLite)

| Компонент | Назначение | Технологии |
|-----------|------------|------------|
| Axum HTTP Router | REST API endpoints (комнаты, пользователи, аутентификация) | Axum 0.7+, Tokio |
| WebSocket Сервер | Сигнализация в реальном времени (события комнаты, кик, мут) | Axum WebSocket, Tokio |
| LiveKit Server SDK | Управление комнатами LiveKit, выдача токенов, кик участников | livekit-server-rs |
| SQLite | Персистентное хранение: комнаты, коды, пользователи, роли, аудит | sqlx / rusqlite |
| Токен сервис | JWT для доступа к LiveKit комнатам | jsonwebtoken |
| Код-генератор | Генерация короткого кода комнаты (6–8 символов) | rand, base32 |
| Docker | Контейнеризация сервера для развёртывания на VPS | Docker, Docker Compose |

### 4.3 Медиа-слой (LiveKit SFU)

| Компонент | Назначение |
|-----------|------------|
| LiveKit Server | SFU медиа-сервер, пересылка потоков между участниками |
| LiveKit Rooms | Медиа-комнаты, соответствующие комнатам ECHO |
| Tracks | Аудио-треки (голос), видеопоток экрана (для демо) |
| Participants | Участники в медиа-комнате (до 20 на комнату) |

### 4.4 Инфраструктура

| Компонент | Назначение |
|-----------|------------|
| Docker Compose | Оркестрация сервера + LiveKit SFU + SQLite |
| Caddy / Nginx | Reverse proxy, SSL терминация (для VPS) |
| coturn | TURN/STUN сервер для прохождения NAT |

---

## 5. Модель данных (SQLite)

### 5.1 Таблицы

```sql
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

### 5.2 Роли и права

| Роль | Создавать комнату | Входить по коду | Кикать | Мутить | Банить | Демо-экран | Удалять комнату |
|------|------------------|-----------------|--------|--------|--------|------------|-----------------|
| Владелец | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Модератор | ❌ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Участник | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |

---

## 6. Потоки данных для сценариев

### 6.1 Сценарий 1: Создание комнаты

```mermaid
sequenceDiagram
    participant U as Пользователь (Tauri)
    participant S as Сигнальный сервер (Axum)
    participant L as LiveKit SFU

    U->>S: POST /api/rooms {name, owner_id}
    S->>S: Генерировать код комнаты
    S->>S: INSERT в rooms (SQLite)
    S->>L: Создать LiveKit Room (Server SDK)
    S->>S: Выдать LiveKit токен (роль owner)
    S-->>U: 200 OK {room_id, code, livekit_token, ws_url}
    U->>L: WebRTC connect (ICE/SDP, публикация аудио)
    L-->>U: Подключён к медиа-комнате
```

### 6.2 Сценарий 2: Вход по коду

```mermaid
sequenceDiagram
    participant U as Пользователь (Tauri)
    participant S as Сигнальный сервер (Axum)
    participant L as LiveKit SFU

    U->>S: POST /api/rooms/join {code, user_id}
    S->>S: Найти комнату по коду
    S->>S: Проверить бан пользователя
    S->>S: Проверить лимит участников (max 20)
    S->>S: INSERT в room_participants
    S->>L: Выдать LiveKit токен (роль participant)
    S-->>U: 200 OK {room_id, livekit_token, participants}
    U->>L: WebRTC connect (подписка на треки)
    S->>S: WSS broadcast: participant_joined
```

### 6.3 Сценарий 3: Модерация — Кик участника

```mermaid
sequenceDiagram
    participant M as Модератор (Tauri)
    participant S as Сигнальный сервер (Axum)
    participant L as LiveKit SFU
    participant T as Цель (Tauri)

    M->>S: POST /api/rooms/{id}/kick {target_user_id}
    S->>S: Проверить роль модератора/владельца
    S->>S: Проверить цель в комнате
    S->>L: LiveKit: disconnect participant (target)
    S->>S: Обновить room_participants (left_at)
    S->>S: INSERT в audit_log (action=kick)
    S->>S: WSS broadcast: participant_kicked
    S-->>M: 200 OK
    S->>T: WSS: you_were_kicked
    T->>L: Отключиться от медиа-комнаты
```

### 6.4 Сценарий 4: Демонстрация экрана

```mermaid
sequenceDiagram
    participant D as Демо-участник (Tauri)
    participant S as Сигнальный сервер (Axum)
    participant L as LiveKit SFU
    participant P as Другие участники

    D->>S: POST /api/rooms/{id}/screen-share/start
    S->>S: Проверить права (все могут показывать экран)
    S->>S: WSS broadcast: screen_share_started {user_id}
    S-->>D: 200 OK
    D->>D: Capture экрана (Tauri API)
    D->>L: Опубликовать видеотрек (screen share)
    L->>P: Передача видеопотока экрана всем участникам
    D->>S: POST /api/rooms/{id}/screen-share/stop
    S->>S: WSS broadcast: screen_share_stopped
    D->>L: Остановить трек
```

### 6.5 Сценарий 5: Выход и удаление комнаты

```mermaid
sequenceDiagram
    participant O as Владелец (Tauri)
    participant S as Сигнальный сервер (Axum)
    participant L as LiveKit SFU

    O->>S: DELETE /api/rooms/{id}
    S->>S: Проверить роль owner
    S->>L: LiveKit: delete room (отключить всех)
    S->>S: Пометить rooms.is_active = 0
    S->>S: WSS broadcast: room_deleted
    S-->>O: 200 OK
```

---

## 7. Диаграмма компонентов (Mermaid)

```mermaid
graph TB
    subgraph Client["Клиент Windows (Tauri 2)"]
        UI["React UI + Tailwind"]
        WSC["WebSocket Client"]
        WRC["WebRTC Client (LiveKit)"]
        SC["Screen Capture"]
        LC["Локальный кэш SQLite"]
    end

    subgraph Signal["Сигнальный сервер (Rust/Axum)"]
        API["REST API (Axum)"]
        WS["WebSocket Server"]
        LS["LiveKit Server SDK"]
        DB["SQLite"]
        TG["Токен-генератор (JWT)"]
        CG["Код-генератор комнат"]
    end

    subgraph Media["Медиа-сервер (LiveKit SFU)"]
        SFU["SFU Node"]
        LKRoom["LiveKit Room (медиа)"]
        LKTrack["Tracks: Audio + Screen"]
    end

    subgraph Infra["Инфраструктура"]
        Docker["Docker / Docker Compose"]
        Nginx["Caddy/Nginx Reverse Proxy + SSL"]
        Turn["TURN Server (coturn)"]
    end

    UI === WSC
    UI === WRC
    UI === SC
    UI === LC

    WSC <==> WS
    WRC <==> SFU
    API <==> DB
    API <==> LS
    LS <==> SFU
    TG <==> API
    CG <==> API

    Docker --> Nginx
    Nginx --> API
    Nginx --> SFU
    Turn -.-> WRC

    classDef client fill:#e1f5fe,stroke:#01579b
    classDef server fill:#fff3e0,stroke:#e65100
    classDef media fill:#f3e5f5,stroke:#4a148c
    classDef infra fill:#e8f5e9,stroke:#1b5e20

    class Client,UI,WSC,WRC,SC,LC client
    class Signal,API,WS,LS,DB,TG,CG server
    class Media,SFU,LKRoom,LKTrack media
    class Infra,Docker,Nginx,Turn infra
```

---

## 8. Диаграмма развёртывания

```mermaid
graph TB
    subgraph Home["Домашний Windows ПК (Этап 1-2)"]
        Client1[Клиент 1]
        Client2[Клиент 2]
        WinServer[Сервер на Windows]
        SQLiteHome[(rooms.db)]
    end

    subgraph VPS["VPS / Облако (Этап 3)"]
        ClientN[Клиенты N]
        Caddy[Caddy + SSL]
        Axum[Axum Server]
        LiveKit[LiveKit SFU]
        Coturn[coturn TURN]
        SQLiteVPS[(rooms.db volume)]
    end

    Client1 --> WinServer
    Client2 --> WinServer
    WinServer --> SQLiteHome
    WinServer --> LiveKit

    ClientN --> Caddy
    Caddy --> Axum
    Caddy --> LiveKit
    Axum --> SQLiteVPS
    LiveKit -.-> Coturn
    Coturn -.-> ClientN
```

---

## 9. Ограничения и соображения

### 9.1 Технические ограничения

| Ограничение | Описание | Митигация |
|-------------|----------|-----------|
| **10–20 участников на комнату** | LiveKit SFU эффективно обрабатывает это количество, но Upload-канал домашнего ПК может стать бутылочным горлышком | Ограничить качество аудио (Opus, narrowband), адаптивный битрейт |
| **Домашний Windows ПК как сервер** | Динамический IP, за NAT, ограниченный Upload канал | TURN сервер, Dynamic DNS, перенос на VPS |
| **SQLite на сервере** | Блокировка базы при высокой нагрузке записи | WAL режим, переход на PostgreSQL при масштабировании |
| **WebRTC через корпоративные файрволы** | Блокировка UDP портов | TURN relay (TCP 443) |
| **Tauri 2 безопасность** | Ограничения доступа к файловой системе и устройствам | Явные разрешения в tauri.conf.json, строгие IPC команды |

### 9.2 Ограничения LiveKit

- Self-hosted LiveKit SFU без лимитов на количество комнат (open source)
- Требуется отдельный сервер для SFU
- Токены имеют ограниченное время жизни (TTL), требуется refresh механизм

### 9.3 Ограничения Tauri 2

- Нужен Rust компилятор для сборки клиента
- Auto-updater требует настройки GitHub Releases (только для обновления клиента)
- Экранный доступ на Windows может требовать прав администратора (для Protected Content)

### 9.4 Важные ограничения

- **GitHub не используется как постоянный хостинг голосового сервера** — только для кода, документации, релизов и сайта
- **GitHub Actions не используется как постоянный сервер** — только для CI/CD, временные раннеры
- **Секреты не хранятся в репозитории** — только в GitHub Secrets / переменных окружения

---

## 10. Этапы развёртывания

### Этап 1: Локальная разработка (Windows)
```
Клиент (Tauri dev) ←→ Сигнальный сервер (localhost:3000) ←→ LiveKit (localhost:7880)
SQLite: локальный файл rooms.db
```

### Этап 2: Домашний Windows сервер
```
Клиенты (интернет) → Caddy (порт 443) → Axum (8080) + LiveKit (7880)
SQLite: rooms.db на домашнем ПК
TURN: coturn на том же ПК
```

### Этап 3: VPS (продакшен)
```yaml
services:
  caddy:
    image: caddy:2.8-alpine
    ports: ["80:80", "443:443"]
  livekit-server:
    image: livekit/livekit-server:latest
    ports: ["7880:7880"]
  echo-turn:
    image: coturn/coturn:latest
    ports: ["3478:3478", "5349:5349", "49152-49200:49152-49200/udp"]
  rust-backend:
    build: ./backend
    ports: ["8080:8080"]
  echo-redis:
    image: redis:7-alpine
volumes:
  - sqlite_data:/data
  - caddy_data:/data
  - redis_data:/data
```

---

## 11. Источники и ссылки

| № | Ресурс | Ссылка | Назначение |
|---|--------|--------|------------|
| 1 | LiveKit Documentation | https://docs.livekit.io | Архитектура SFU, Rooms, Participants, Tracks |
| 2 | Axum Documentation | https://docs.rs/axum | HTTP роутинг, WebSocket |
| 3 | Tokio Runtime | https://tokio.rs | Асинхронный рантайм |
| 4 | Tauri 2 Guide | https://tauri.app/v2/guides | Десктоп-приложение, IPC |
| 5 | SQLite | https://www.sqlite.org | Встраиваемая БД |
| 6 | WebRTC | https://webrtc.org | Медиа-транспорт, ICE, SDP |
| 7 | Docker | https://docs.docker.com | Контейнеризация |
| 8 | coturn | https://github.com/coturn/coturn | TURN/STUN сервер |

---

## 12. Резюме

ECHO разделяет ответственность между **сигнальным сервером** (бизнес-логика: комнаты, коды, роли, модерация, SQLite) и **LiveKit SFU** (медиа-транспорт: WebRTC аудио/экран, SFU пересылка). Клиент на Tauri 2 соединяется с обоими: WebSocket к Axum для сигнализации, WebRTC к LiveKit для медиа. Архитектура готова к эволюции с домашнего Windows ПК на VPS через Docker.