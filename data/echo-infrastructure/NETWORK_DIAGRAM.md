# Сетевая схема ECHO Infrastructure

## Общий обзор

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                         ИНТЕРНЕТ (Public WAN)                               │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                                    │ HTTPS 443/TCP
                                    │ HTTP  80/TCP (→ redirect)
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                    CADDY Reverse Proxy (Edge)                               │
│  • TLS termination (Let's Encrypt)                                          │
│  • WAF-базовые заголовки (HSTS, CSP, X-Frame-Options)                       │
│  • Rate limiting на уровне приложения                                       │
│  • Проброс: /api/ → Rust Backend, /livekit/ → LiveKit Server                │
└─────────────────────────────────────────────────────────────────────────────┘
                                    │
                    ┌───────────────┴───────────────┐
                    │                               │
          HTTPS 443/TCP                      UDP/TCP 3478, 5349
                    │                               │
                    ▼                               ▼
┌─────────────────────────┐             ┌──────────────────────────────┐
│   RUST BACKEND          │             │     COTURN (TURN/STUN)       │
│   (API, Auth, Rooms)    │             │   (Media relay for WebRTC)   │
│   :8080 (internal)      │             │   :3478, :5349               │
│   SQLite DB             │             │   :49152-49200 (relay)       │
└─────────────────────────┘             └──────────────────────────────┘
                    │                               │
                    │ internal WS/WSS              │ internal UDP/TCP
                    ▼                               ▼
┌─────────────────────────┐             ┌──────────────────────────────┐
│   LIVEKIT SERVER        │             │   REDIS (cache/state)        │
│   (WebRTC SFU)          │             │   :6379 (internal only)      │
│   :7880 (API)           │             └──────────────────────────────┘
│   :7882 (RTC)           │
│   :7883 (TLS)           │
└─────────────────────────┘
```

## Сети и зоны безопасности

| Зона | Описание | Доступ извне | Внутри |
|------|----------|--------------|--------|
| **DMZ/Edge** | Caddy (порт 80, 443) | ✅ 80, 443 | Внутренняя сеть |
| **Application** | Rust Backend (8080) | ❌ Только через Caddy | Внутренняя сеть |
| **Media** | LiveKit Server (7880, 7882, 7883) | ❌ Только через Caddy | Внутренняя сеть |
| **Relay** | COTURN (3478, 5349, 49152-49200) | ✅ Для WebRTC клиентов | Внутренняя сеть |
| **Cache** | Redis (6379) | ❌ Только внутренняя | Внутренняя сеть |

## Проброс портов (Windows → Docker Desktop)

| Внешний порт | Внутренний порт | Сервер | Протокол | Назначение |
|--------------|-----------------|--------|----------|------------|
| 80 | 80 | Caddy | TCP | HTTP → HTTPS redirect |
| 443 | 443 | Caddy | TCP | HTTPS (WebRTC, API) |
| 3478 | 3478 | COTURN | UDP/TCP | TURN/STUN |
| 5349 | 5349 | COTURN | UDP/TCP | TURN/TLS |
| 49152-49200 | 49152-49200 | COTURN | UDP | TURN media relay |

## VPS - нет необходимости в пробросе портов (прямой публичный IP)

```
VPS (Ubuntu/Debian) + UFW firewall:
├── 80/tcp   → Caddy (HTTP)
├── 443/tcp  → Caddy (HTTPS)
├── 3478/tcp → COTURN
├── 3478/udp → COTURN
├── 5349/tcp → COTURN
├── 5349/udp → COTURN
├── 49152-49200/udp → COTURN media relay
└── 22/tcp   → SSH (только с белых IP)
```

## Связи между контейнерами (Docker bridge network `echo-network`)

```
Caddy → Rust Backend:8080 (HTTP)
Caddy → LiveKit:7880 (HTTP/WebSocket)
Caddy → LiveKit:7882 (WebRTC)
COTURN ←→ LiveKit:7882 (TURN relay)
Rust Backend → LiveKit:7880 (Server API)
Rust Backend → Redis:6379 (Cache/rate limiting)
LiveKit → Redis:6379 (State)
```

## Трафик WebRTC (клиент ↔ сервер)

```
Клиент (браузер/mobile)
    │
    ├─ HTTPS 443 → Caddy → LiveKit:7880 ( señalización, подключение к комнате )
    │
    ├─ STUN 3478 → COTURN (обнаружение внешнего IP)
    │
    └─ TURN 3478/5349/49152-49200 → COTURN → LiveKit:7882 (релей медиа, если P2P недоступен)
```

## Разделение по Docker сетям (опционально для усиления изоляции)

Для production можно разделить на 3 сети:
- `echo-frontend` — Caddy + COTURN (доступны извне)
- `echo-backend` — Rust Backend + LiveKit (только внутренняя)
- `echo-data` — Redis + SQLite volumes (только внутренняя)
