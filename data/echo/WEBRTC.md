# ECHO — WebRTC / LiveKit Медиа-слой (v2.0)

> **Статус:** Согласовано  
> **Версия:** 2.0  
> **Стек:** LiveKit SFU, WebRTC, coturn (TURN/STUN), WebSocket

---

## 1. Общее описание

Медиа-слой ECHO построен на **LiveKit SFU** (Selective Forwarding Unit) и **WebRTC**. Клиенты подключаются к LiveKit серверу для передачи аудио, видео и демонстрации экрана. Сигнальный сервер (Rust/Axum) отвечает за бизнес-логику (комнаты, коды, роли), а LiveKit — за доставку медиапотоков с низкой задержкой.

---

## 2. Архитектурная схема медиа-потоков

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           ECHO MEDIA LAYER (LiveKit SFU)                    │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                             │
│  ┌─────────────┐    WSS:7880      ┌─────────────────────────────────┐      │
│  │  Tauri      │◄────────────────►│      LiveKit Server             │      │
│  │  Client     │   (LiveKit JS    │                                 │      │
│  │  (Rust/WRT) │    Client SDK)   │  ┌─────────────────────────┐   │      │
│  │             │                  │  │   Room "echo-meeting"   │   │      │
│  └──────┬──────┘                  │  │                         │   │      │
│         │                         │  │  ┌─────────┐           │   │      │
│         │   ICE/STUN/TURN         │  │  │  User A │  Audio    │   │      │
│         │   (coturn:3478/5349)   │  │  │  + Video│  Opus     │   │      │
│         └────────────────────────►│  │  │         │  VP8/9    │   │      │
│                                     │  │  │         │  Simulcast│   │      │
│  ┌─────────────┐                   │  │  └─────────┘           │   │      │
│  │  Tauri      │                   │  │  ┌─────────┐           │   │      │
│  │  Client     │                   │  │  │  User B │  Audio    │   │      │
│  │  (Screen)   │                   │  │  │  + Video│  Opus     │   │      │
│  └──────┬──────┘                   │  │  │         │  VP8/9    │   │      │
│         │                          │  │  └─────────┘           │   │      │
│         │   Data Track             │  │  ┌─────────┐           │   │      │
│         └────────────────────────►│  │  │  Mod.   │  Mute all │   │      │
│                                     │  │  │         │  Video off│   │      │
│  ┌─────────────┐                   │  │  └─────────┘           │   │      │
│  │  Egress     │◄─────────────────►│  │                         │   │      │
│  │  (Record)   │   (file/RTMP/SIP) │  └─────────────────────────┘   │      │
│  └─────────────┘                   │         ↑                      │      │
│                                     │         │                      │      │
│  ┌─────────────┐                   │         │                      │      │
│  │  SIP/Telephony│◄───────────────►│  │         │                      │      │
│  │  (Optional) │   (trunk)         │  │         │                      │      │
│  └─────────────┘                   │         │                      │      │
│                                     │    ┌────┴────┐               │      │
│                                     │    │   Redis │               │      │
│                                     │    │ (state) │               │      │
│                                     │    └────┬────┘               │      │
│                                     └──────────────────────────────┘      │
│                                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Потоки данных по типам

| Поток | Кодек | Направление | SFU обработка |
|-------|-------|-------------|---------------|
| Аудио основное | Opus 48 kHz | Publish → Subscribe | Селективная пересылка (топ-н динамиков) |
| Видео основное | VP8 / VP9 / H.264 | Publish → Subscribe | Simulcast (3 слоя: L/H/Q), selective forwarding |
| Экран (screen share) | VP8 / VP9 | Publish → Subscribe | Simulcast, отдельный track, приоритет выше видео |
| Данные (DataTrack) | Произвольный | Publish → Subscribe | Reliable/unreliable, сигнализация, чат, координаты |
| DTMF/SIP | RFC 4733 | Publish → Subscribe | Транспортировка через audio track |

---

## 3. Конфигурация LiveKit Server (Docker Compose)

### docker-compose.yml

```yaml
version: '3.8'

services:
  livekit-server:
    image: livekit/livekit-server:latest
    container_name: livekit-echo
    ports:
      - "7880:7880/tcp"   # RoomService API + WebRTC TCP fallback
      - "7881:7881/tcp"   # WebRTC ICE over TCP
      - "50000-60000:50000-60000/udp"  # WebRTC UDP media ports
    environment:
      - LIVEKIT_PORT=7880
      - LIVEKIT_RTC__TCP_PORT=7881
      - LIVEKIT_RTC__PORT_RANGE_START=50000
      - LIVEKIT_RTC__PORT_RANGE_END=60000
      - LIVEKIT_RTC__USE_EXTERNAL_IP=true
      - LIVEKIT_API_KEY=${LIVEKIT_API_KEY}
      - LIVEKIT_API_SECRET=${LIVEKIT_API_SECRET}
      - LIVEKIT_REDIS__ADDRESS=redis:6379
      - LIVEKIT_REDIS__PASSWORD=${REDIS_PASSWORD}
    volumes:
      - ./config.yaml:/config/livekit.yaml:ro
    depends_on:
      - redis
    restart: unless-stopped
    healthcheck:
      test: ["CMD", "livekit-cli", "ping", "--url", "ws://localhost:7880"]
      interval: 30s
      timeout: 10s
      retries: 3

  coturn:
    image: coturn/coturn:4.6.2
    container_name: coturn-echo
    ports:
      - "3478:3478/udp"
      - "3478:3478/tcp"
      - "5349:5349/tcp"   # TURN over TLS
      - "49152-65535:49152-65535/udp"  # TURN relay range
    environment:
      - TURN_REALM=${TURN_REALM}
      - TURN_USER=turnuser
      - TURN_SECRET=${TURN_SECRET}
      - TURN_LISTENING_PORT=3478
      - TURN_TLS_LISTENING_PORT=5349
      - TURN_MIN_PORT=49152
      - TURN_MAX_PORT=65535
      - TURN_VERBOSE=1
    volumes:
      - ./coturn.conf:/etc/coturn.conf:ro
    restart: unless-stopped

  redis:
    image: redis:7-alpine
    container_name: redis-echo
    command: redis-server --requirepass ${REDIS_PASSWORD} --appendonly yes
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    restart: unless-stopped

  egress:
    image: livekit/egress:latest
    container_name: livekit-egress
    environment:
      - LIVEKIT_URL=ws://livekit-server:7880
      - LIVEKIT_API_KEY=${LIVEKIT_API_KEY}
      - LIVEKIT_API_SECRET=${LIVEKIT_API_SECRET}
    depends_on:
      - livekit-server
    restart: unless-stopped

volumes:
  redis_data:
```

### config.yaml (LiveKit server config)

```yaml
# main TCP port for RoomService and RTC endpoint
port: 7880

# Redis для distributed mode (комнаты, состояние, роутинг)
redis:
  address: redis:6379
  password: ${REDIS_PASSWORD}

# WebRTC configuration
rtc:
  port_range_start: 50000
  port_range_end: 60000
  tcp_port: 7881
  use_external_ip: true

  # TURN servers для клиентов
  turn_servers:
    - host: ${TURN_REALM}
      port: 3478
      protocol: udp
      secret: ${TURN_SECRET}
      ttl: 14400
    - host: ${TURN_REALM}
      port: 5349
      protocol: tls
      secret: ${TURN_SECRET}
      ttl: 14400

  # Congestion control (включен по умолчанию)
  congestion_control:
    enabled: true
    allow_pause: true

  # Simulcast настройки
  pli_throttle:
    low_quality: 500ms
    mid_quality: 1s
    high_quality: 1s

  # Буферы пакетов SFU
  packet_buffer_size_video: 500
  packet_buffer_size_audio: 200

  # FlexFEC (опционально, для lossy сетей)
  flexfec:
    upstream_enabled: false
    downstream_enabled: false

# Token revocation (для модерации — отключение токена при кике)
token_revocation:
  enabled: true
  ttl: 11m10s
```

### coturn.conf

```ini
# TURN realm
realm=${TURN_REALM}

# Authentication
user=turnuser:${TURN_SECRET}

# Ports
listening-port=3478
tls-listening-port=5349
min-port=49152
max-port=65535

# Realm
realm=${TURN_REALM}

# Verbose logging
verbose
no-stdout-log

# Use long-term credentials
lt-cred-mech

# Fingerprint
fingerprint

# No multicast
no-multicast-relay

# No loopback peers
no-loopback-peers
```

---

## 4. Токен доступа (JWT) и права

### Генерация токена через LiveKit CLI

```bash
# Администратор/модератор
lk token create \
  --api-key LIVEKIT_ECHO_API_KEY \
  --api-secret LIVEKIT_ECHO_API_SECRET \
  --identity moderator_001 \
  --name "Модератор ECHO" \
  --join --room echo-meeting \
  --can-publish --can-subscribe --can-publish-data \
  --can-update-own-metadata \
  --valid-for 24h

# Обычный участник
lk token create \
  --api-key LIVEKIT_ECHO_API_KEY \
  --api-secret LIVEKIT_ECHO_API_SECRET \
  --identity user_001 \
  --name "Участник 1" \
  --join --room echo-meeting \
  --can-publish --can-subscribe --can-publish-data \
  --valid-for 24h

# Только просмотр (без публикации)
lk token create \
  --api-key LIVEKIT_ECHO_API_KEY \
  --api-secret LIVEKIT_ECHO_API_SECRET \
  --identity viewer_001 \
  --name "Зритель" \
  --join --room echo-meeting \
  --can-subscribe \
  --valid-for 24h
```

### Пример генерации токена в Rust (Axum бэкенд)

```rust
use livekit::token::AccessToken;
use chrono::{Utc, Duration};

fn generate_echo_token(room: &str, identity: &str, is_moderator: bool) -> String {
    let mut token = AccessToken::new(
        "LIVEKIT_ECHO_API_KEY",
        "LIVEKIT_ECHO_API_SECRET",
    )
    .with_identity(identity)
    .with_name(identity)
    .with_ttl(Duration::hours(24))
    .with_grants(livekit::token::VideoGrants {
        room: room.to_string(),
        room_join: true,
        can_publish: true,
        can_subscribe: true,
        can_publish_data: true,
        can_update_own_metadata: true,
        can_publish: is_moderator,
        can_subscribe: is_moderator,
        hidden: false,
        recorder: false,
    });

    token.to_jwt().unwrap()
}
```

### Матрица прав (Permissions Matrix)

| Право | Участник | Модератор | Зритель |
|-------|----------|-----------|---------|
| `canPublish` (аудио/видео/экран) | ✅ | ✅ | ❌ |
| `canSubscribe` | ✅ | ✅ | ✅ |
| `canPublishData` | ✅ | ✅ | ❌ |
| `canUpdateOwnMetadata` | ✅ | ✅ | ❌ |
| Мут других участников | ❌ | ✅ | ❌ |
| Отключение видео других | ❌ | ✅ | ❌ |
| Управление комнатой | ❌ | ✅ | ❌ |

---

## 5. WebRTC параметры

### Аудио

| Параметр | Значение |
|----------|----------|
| Кодек | Opus |
| Частота дискретизации | 48 kHz |
| Битрейт | 12–64 kbps (авто) |
| Каналы | 1 (моно) / 2 (стерео) |
| VAD | Включено |
| DTX | Включено |
| FEC | Включено (Opus) |
| DTMF | RFC 4733 |

### Видео (основная камера)

| Параметр | Значение |
|----------|----------|
| Кодеки | VP8, VP9, H.264 (приоритет VP8/VP9) |
| Simulcast | 3 слоя: Low (180p/300kbps), Medium (360p/800kbps), High (720p/1.5Mbps) |
| SVC | VP9, AV1 (опционально) |
| Кадровая частота | 30 fps (макс) |
| bitrate адаптивный | Включено (REMB/TCC) |
| NACK/PLI | Включено |

### Экранное деление (Screen Share)

| Параметр | Значение |
|----------|----------|
| Кодек | VP8 / VP9 |
| Simulcast | 3 слоя (аналогично видео) |
| Приоритет | Выше основного видео |
| Кадровая частота | 15–30 fps |
| Разрешение | До 1080p (1920x1080) |
| bitrate | До 4 Mbps (адаптивно) |

### Data Track

| Параметр | Значение |
|----------|----------|
| Тип | Reliable / Unreliable |
| Использование | Чат, сигнализация, координаты курсора, реакции |
| Макс. размер сообщения | 16 KB |

### ICE/STUN/TURN

| Параметр | Значение |
|----------|----------|
| STUN | stun.l.google.com:19302 (по умолчанию) |
| TURN UDP | coturn:3478 |
| TURN TLS | coturn:5349 |
| ICE Timeout | 10 сек |
| gathering timeout | 5 сек |

---

## 6. Сценарий демо экрана (Screen Share)

### TypeScript (клиент)

```typescript
// livekit-client.ts (Tauri + LiveKit JS Client SDK через WebView/таури-вебвью)

// Инициализация комнаты
const room = new Room({
  adaptiveStream: true,          // Автоматическая настройка качества
  dynacast: true,                // Отправка только подписчикам
  dynacastMaxSubscribers: 5,     // Макс. подписчиков для dynamicascast
});

// Подключение
await room.connect(
  'ws://echo.livekit.example.com:7880',
  token,
);

// Публикация аудио и видео
const camera = await room.localParticipant.getTrack(Source.Camera);
const microphone = await room.localParticipant.getTrack(Source.Microphone);

if (!camera) {
  const cameraTrack = await LocalTrack.createCameraTrack({
    resolution: { width: 1280, height: 720 },
    facingMode: 'user',
  });
  await room.localParticipant.publishTrack(cameraTrack);
}

if (!microphone) {
  const micTrack = await LocalTrack.createMicrophoneTrack();
  await room.localParticipant.publishTrack(micTrack);
}

// Экранное деление (demo scenario)
async function startScreenShare() {
  const screenTrack = await LocalTrack.createScreenTrack({
    video: true,
    audio: false,
    simulcast: true,
    screenShareInfo: {
      preferScreenShare: true,
    },
  });

  // Публикуем как отдельный трек (не заменяет камеру)
  await room.localParticipant.publishTrack(screenTrack, {
    source: Source.ScreenShare,
    name: 'screen-share-demo',
  });

  // Отключаем основное видео, если нужно освободить bandwidth
  await room.localParticipant.setTrackEnabled(cameraTrack.sid, false);
}

async function stopScreenShare() {
  const screenTrack = room.localParticipant.getTracks()
    .find(t => t.source === Source.ScreenShare);

  if (screenTrack) {
    await room.localParticipant.unpublishTrack(screenTrack.track);
  }

  // Возвращаем камеру
  await room.localParticipant.setTrackEnabled(cameraTrack.sid, true);
}

// Обработка событий
room.on('trackPublished', (track, publication, participant) => {
  console.log(`Track published: ${track.kind} by ${participant.identity}`);
});

room.on('participantDisconnected', (participant) => {
  console.log(`Participant left: ${participant.identity}`);
});
```

### Tauri интеграция (Rust бэкенд)

```rust
// src-tauri/src/media.rs
use tauri::{command, State, Manager};
use livekit_client::Room;

#[command]
pub async fn join_room(
    room: State<'_, LiveKitRoomState>,
    token: String,
) -> Result<(), String> {
    let client = room.client.lock().await;
    client.connect("ws://echo.livekit.example.com:7880", &token).await
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[command]
pub async fn publish_screen(
    room: State<'_, LiveKitRoomState>,
) -> Result<(), String> {
    // Запрашиваем экран через Tauri API
    let screen_source = tauri::api::dialog::screen_capture()?;

    // Публикуем в LiveKit
    room.client.lock().await.local_participant()
        .publish_track(screen_track, TrackSource::ScreenShare)
        .await
        .map_err(|e| e.to_string())?;

    Ok(())
}
```

---

## 7. Модерация медиа

### API модерации (LiveKit Room Service)

```bash
# Мут конкретного участника
lk room update-participant \
  --room echo-meeting \
  --identity user_001 \
  --microphone-muted

# Отключение видео участника
lk room update-participant \
  --room echo-meeting \
  --identity user_001 \
  --camera-muted

# Кик участника (отозвать токен)
lk room remove-participant \
  --room echo-meeting \
  --identity user_001
```

### Сценарии модерации

| Действие | Кто может | Метод API |
|----------|-----------|-----------|
| Мут себя | Сам участник | `participant.setMicrophoneEnabled(false)` |
| Мут другого | Модератор | `roomService.updateParticipant(..., muted=true)` |
| Отключение видео | Модератор | `roomService.updateParticipant(..., cameraMuted=true)` |
| Отключение экрана | Модератор | `roomService.updateParticipant(..., screenShareMuted=true)` |
| Кик из комнаты | Модератор | `roomService.removeParticipant(room, identity)` |
| Завершение комнаты | Модератор | `roomService.deleteRoom(room)` |

### Пример в коде (Tauri + LiveKit JS)

```typescript
// Модератор мутит участника
async function muteParticipant(identity: string) {
  const participant = room.getParticipantByIdentity(identity);
  if (participant) {
    await fetch(`https://api.echo.example.com/rooms/${room.name}/participants/${participant.sid}/mute`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${adminToken}` },
    });
  }
}

// Сам себя мутит
async function toggleMic() {
  const micTrack = room.localParticipant.getTrack(Source.Microphone);
  await micTrack?.setEnabled(!micTrack?.isEnabled);
}
```

---

## 8. Запись и трансляция (Egress)

### Виды Egress

| Тип | Описание | Формат вывода |
|-----|----------|---------------|
| `room_composite` | Запись всей комнаты (видео + аудио + экран) | MP4 |
| `participant` | Запись отдельного участника | MP4 |
| `track` | Запись конкретного трека | MP4 / WAV (аудио) |
| `stream` | Трансляция в RTMP (YouTube, Vimeo, custom) | RTMP |
| `segmented` | Запись по сегментам (HLS) | MP4 segments |

### Пример запуска Egress (через LiveKit CLI)

```bash
# Запись комнаты в MP4
lk egress start-room-composite \
  --room echo-meeting \
  --output file.mp4 \
  --api-key LIVEKIT_ECHO_API_KEY \
  --api-secret LIVEKIT_ECHO_API_SECRET

# Трансляция в RTMP (YouTube)
lk egress start-room-composite \
  --room echo-meeting \
  --output rtmp://a.rtmp.youtube.com/live2/YOUR_STREAM_KEY \
  --api-key LIVEKIT_ECHO_API_KEY \
  --api-secret LIVEKIT_ECHO_API_SECRET

# Остановка Egress
lk egress stop <egress-id>
```

### Пример в коде (Go SDK)

```go
resp, err := lc.EgressClient.StartRoomCompositeEgress(ctx, &lcele.StartRoomCompositeEgressRequest{
    Room:      "echo-meeting",
    Layout:    "grid-view",
    FileOutputs: []*lcele.EncodedFileOutput{
        {
            Filepath: "recordings/echo-meeting.mp4",
            Playback: "https://storage.echo.example.com/recordings/",
        },
    },
})
```

---

## 9. Качество и оптимизация для 10–20 участников

### Adaptive Bitrate & Simulcast

```
Simulcast слои (на каждый видео-трек):
┌─────────┬──────────┬──────────┬────────────┐
│ Слой    | Разрешение | Битрейт  | Качество   │
├─────────┼──────────┼──────────┼────────────┤
│ Low     | 180p       | 200 kbps | Низкое     │
│ Medium  | 360p       | 800 kbps | Среднее    │
│ High    | 720p       | 1.5 Mbps | Высокое    │
└─────────┴──────────┴──────────┴────────────┘
```

### Ограничения для 10–20 участников

| Ресурс | Рекомендация |
|--------|--------------|
| CPU (сервер) | 4 vCPU для 20 участников (видео 720p) |
| RAM | 4–8 GB |
| Сеть | 100 Mbit/s симметрично |
| Видео на участника | 1 видео + 1 экран + 1 аудио |
| Макс. одновременных видео-потоков на подписчика | 4 (dynamic Dynacast) |
| Битрейт на участника (всего) | 2–4 Mbps (download) |

### Конфигурация оптимизации

```yaml
rtc:
  # Dynacast — отправка только тем, кто смотрит
  dynacast:
    enabled: true
    max_subscribers: 5

  # Адаптивный битрейт
  congestion_control:
    enabled: true

  # Simulcast по умолчанию включен в LiveKit SFU
  # pli_throttle снижает нагрузку на SFU
  pli_throttle:
    low_quality: 500ms
    mid_quality: 1s
    high_quality: 1s
```

### Проблемы и решения

| Проблема | Решение |
|----------|---------|
| Слишком много видео-потоков | Dynacast + подписка только на активных динамиков |
| Потеря пакетов в UDP | TURN/TLS fallback, FlexFEC |
| Высокая задержка | Адаптивный битрейт, снижение качества видео |
| Экран забивает канал | Отдельный приоритетный трек, ограничение битрейта экрана |

---

## 10. Интеграция: кастомный сигнальный сервер (Rust Axum) vs встроенная LiveKit сигнализация

### Вариант A: Встроенная LiveKit сигнализация (рекомендуется)

LiveKit использует свой протокол сигнализации поверх WebSocket (`ws://host:7880`). Клиентские SDK (JavaScript, Swift, Android, Flutter) уже реализуют этот протокол.

**Плюсы:**
- Готовое решение, нет нужды изобретать сигнализацию
- Поддержка ICE, SDP, TURN, room state — из коробки
- Совместимость со всеми LiveKit SDK
- Автоматическое управление токенами и правами

**Минусы:**
- Зависимость от LiveKit протокола

### Вариант B: Кастомный сигнальный сервер (Rust Axum)

**Только если есть особые требования** (например, интеграция с существующей корпоративной сигнализацией, специфичная аутентификация).

```rust
// src-tauri/src/signaling.rs
use axum::{
    routing::{get, post},
    Router, extract::WebSocketUpgrade,
    response::Response,
};
use serde::{Deserialize, Serialize};

#[derive(Deserialize)]
struct SignalMessage {
    room: String,
    identity: String,
    sdp: Option<String>,
    candidate: Option<String>,
    type_: String, // "offer", "answer", "ice-candidate"
}

async fn handle_ws(ws: WebSocketUpgrade) -> Response {
    ws.on_upgrade(|socket| async move {
        // Кастомная обработка сигналов
        // Требуется реализовать полный WebRTC стека (Pion или web-sys)
    })
}

async fn generate_token(axum::extract::Json(payload): axum::extract::Json<TokenRequest>) -> ... {
    // Генерация LiveKit JWT токена
    // Возврат клиенту, который подключается к LiveKit напрямую
}
```

**Рекомендация:** Использовать встроенную LiveKit сигнализацию. Axum сервер нужен только для:
1. Генерации JWT токенов (REST API endpoint `/api/token`)
2. Бизнес-логики (создание комнат, модерация, история)
3. Webhooks от LiveKit (события комнаты, участника, трека)

### Архитектура интеграции

```
Tauri Клиент
    │
    ├──► WSS://livekit:7880  ← WebRTC сигнализация + медиа (LiveKit протокол)
    │
    └──► HTTPS://api.echo.example.com  ← REST API (Axum)
         ├── POST /api/token          ← JWT токен для LiveKit
         ├── POST /api/rooms          ← Создание комнаты
         ├── POST /api/rooms/:id/mute ← Модерация
         └── POST /api/webhooks       ← Webhooks от LiveKit
```

---

## 11. Полная схема медиа-потоков (текстовая)

```
┌─────────────────────────────────────────────────────────────────────────────────────┐
│                           ECHO — МЕДИА-СЛОЙ (LiveKit SFU)                           │
├─────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                     │
│  [Tauri Client] ─────────────────────────────────────────────────────────────────►  │
│         │  WSS:7880 (LiveKit Client SDK)                                             │
│         │  ICE/STUN → TURN:3478/5349 (coturn)                                        │
│         ▼                                                                            │
│  ┌─────────────────────────────────────────────────────────────────────────────┐   │
│  │  LiveKit Server (SFU) — Room: echo-meeting                                   │   │
│  │                                                                             │   │
│  │  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐  ┌─────────────────┐  │   │
│  │  │ Participant │  │ Participant │  │ Participant │  │   Moderator     │  │   │
│  │  │   User A    │  │   User B    │  │   User C    │  │   (mod)         │  │   │
│  │  │ Audio+Video │  │ Audio+Video │  │ Audio+Video │  │ Audio+Video+    │  │   │
│  │  │ Opus/VP8    │  │ Opus/VP8    │  │ Opus/VP8    │  │ Screen          │  │   │
│  │  │ Simulcast   │  │ Simulcast   │  │ Simulcast   │  │ Simulcast       │  │   │
│  │  └──────┬──────┘  └──────┬──────┘  └──────┬──────┘  └─────────┬───────┘  │   │
│  │         │                │                │                   │           │   │
│  │         └────────────────┴────────────────┴───────────────────┘           │   │
│  │                           SFU Selective Forwarding                          │   │
│  │         (simulcast layers, dynacast, adaptive bitrate)                      │   │
│  │                                                                             │   │
│  │  ┌─────────────────────────────────────────────────────────────────────┐  │   │
│  │  │  Egress: room_composite → MP4 / RTMP / Segmented (HLS)              │  │   │
│  │  └─────────────────────────────────────────────────────────────────────┘  │   │
│  └─────────────────────────────────────────────────────────────────────────────┘   │
│                                                                                     │
│  [Axum API] ───────────────────────────────────────────────────────────────────────►│
│         │  HTTPS:443 (REST)                                                          │
│         │  POST /api/token → JWT (LiveKit Access Token)                              │
│         │  POST /api/rooms/:id/mute → Room Service API                               │
│         ▼                                                                            │
│  [Redis] ←→ [LiveKit Server] (room state, participant routing, inter-node bus)      │
│                                                                                     │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 12. Ограничения для медиа-слоя

| Ограничение | Описание | Митигация |
|-------------|----------|-----------|
| 10–20 участников на комнату | LiveKit SFU эффективно обрабатывает это количество, но Upload-канал домашнего ПК может стать бутылочным горлышком | Ограничить качество аудио (Opus, narrowband), адаптивный битрейт |
| WebRTC через корпоративные файрволы | Блокировка UDP портов | TURN relay (TCP 443) |
| Токены LiveKit ограничены по времени | TTL токена, требуется refresh | Механизм обновления токена в бэкенде |
| Экран забивает канал | Отдельный приоритетный трек, ограничение битрейта экрана | Dynacast, simalcst |

---

## 13. Источники и ссылки

| № | Ресурс | Ссылка | Описание |
|---|--------|--------|----------|
| 1 | LiveKit Server (GitHub) | https://github.com/livekit/livekit | Исходный код SFU, документация, примеры развёртывания |
| 2 | LiveKit Config Sample | https://raw.githubusercontent.com/livekit/livekit/master/config-sample.yaml | Эталонный конфиг сервера (rtc, redis, turn, egress) |
| 3 | LiveKit Deploy (GitHub) | https://github.com/livekit/livekit/tree/master/deploy | Руководства развёртывания VM/Kubernetes, Redis ACL |
| 4 | LiveKit Documentation | https://docs.livekit.io | Официальная документация (комнаты, участники, треки, токены, Egress) |
| 5 | LiveKit Client SDKs | https://docs.livekit.io/client/ | JS, Swift, Android, Flutter, React SDK |
| 6 | LiveKit Server SDKs | https://docs.livekit.io/server/ | Go, Node.js, Python, Ruby SDK для управления комнатами |
| 7 | coturn | https://github.com/coturn/coturn | TURN/STUN сервер для NAT traversal |
| 8 | WebRTC (RFC 8827) | https://tools.ietf.org/html/rfc8827 | WebRTC протокол (ICE, SDP, DTLS-SRTP) |
| 9 | Opus Codec | https://opus-codec.org/ | Аудиокодек для WebRTC |
| 10 | VP8/VP9 Codec | https://www.webmproject.org/ | Видеокодек для WebRTC |
| 11 | LiveKit Egress | https://docs.livekit.io/server/egress/ | Запись и трансляция комнат |
| 12 | LiveKit CLI | https://docs.livekit.io/cli/ | Инструмент командной строки для управления сервером |

---

## 14. Чек-лист внедрения

- [ ] Развернуть LiveKit Server через Docker Compose (с Redis и coturn)
- [ ] Настроить firewall (7880 TCP, 7881 TCP, 50000–60000 UDP, 3478/5349 TURN)
- [ ] Сгенерировать API ключи и секреты LiveKit
- [ ] Настроить JWT генерацию в Axum бэкенде
- [ ] Интегрировать LiveKit JS Client SDK в Tauri клиент
- [ ] Реализовать публикацию аудио/видео/экрана
- [ ] Реализовать модерацию (мут, отключение видео, кик)
- [ ] Настроить Egress для записи/трансляции
- [ ] Провести нагрузочное тестирование с 10–20 участниками
- [ ] Настроить мониторинг (Prometheus + Grafana)

---

## 15. Резюме

Медиа-слой ECHO использует LiveKit SFU для эффективной пересылки WebRTC потоков между 10–20 участниками комнаты. Клиенты подключаются через LiveKit JS SDK, а бэкенд генерирует JWT токены и управляет бизнес-логикой. TURN/STUN сервер (coturn) обеспечивает обход NAT. Поддерживается демо экрана, модерация медиа, запись (Egress) и адаптивный битрейт.