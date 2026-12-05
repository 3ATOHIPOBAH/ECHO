# ECHO — Технологический стек (v2.0)

> **Статус:** Согласовано  
> **Версия:** 2.0  
> **Цель:** Обоснованный выбор технологий для всех компонентов ECHO

---

## 1. Сводка стека

| Компонент | Технология | Версия | Назначение |
|-----------|-----------|--------|------------|
| **Десктоп-клиент** | Tauri 2 | 2.x | Оболочка приложения, доступ к ОС, IPC |
| **Фронтенд клиента** | React 18+ | 18.2+ | Пользовательский интерфейс |
| **Язык фронтенда** | TypeScript | 5.x | Типизация, поддержка кода |
| **Стили** | Tailwind CSS | 3.x / 4.x | Утилитарный CSS, дизайн-система |
| **Сборщик фронтенда** | Vite | 5.x | Быстрая сборка, dev сервер |
| **Язык бэкенда** | Rust | 1.75+ | Сигнальный сервер, бизнес-логика |
| **Веб-фреймворк бэкенда** | Axum | 0.7+ | HTTP роутинг, REST API, WebSocket |
| **Async рантайм** | Tokio | 1.x | Асинхронная модель, сеть |
| **База данных** | SQLite | latest | Хранение комнат, пользователей, аудит |
| **SQL клиент Rust** | sqlx | 0.8+ | Асинхронный доступ к SQLite |
| **Веб-сборка медиа** | LiveKit SFU | latest | Медиа-сервер, пересылка потоков |
| **Клиент LiveKit** | livekit-client-js | latest | Подключение клиента к SFU |
| **Сервер LiveKit** | livekit-server | latest | SFU узел, комната, участники |
| **TURN/STUN** | coturn | 4.6+ | Обход NAT для WebRTC |
| **Обратный прокси** | Caddy | 2.8+ | HTTPS, SSL, reverse proxy |
| **Кэш / состояние** | Redis | 7.x | Состояние LiveKit, rate limiting |
| **Контейнеризация** | Docker | latest | Развёртывание на Windows/VPS |
| **Оркестрация** | Docker Compose | latest | Управление сервисами |
| **Веб-сайт** | GitHub Pages | — | Статический сайт проекта |
| **Генератор сайта** | MkDocs + Material | latest | Документация на Markdown |
| **CI/CD** | GitHub Actions | — | Сборка, тесты, релизы |
| **Хранение кода** | GitHub | — | Репозиторий, Issues, PR |
| **Релизы клиента** | GitHub Releases | — | .exe, .msi, автообновление |
| **Локальная БД клиента** | SQLite | — | Настройки, кэш, логи клиента |

---

## 2. Обоснование выбора по категориям

### 2.1 Десктоп-клиент: Tauri 2

**Почему Tauri 2:**
- Малый размер бинарника (~600 КБ ядро + фронтенд) по сравнению с Electron (~100+ МБ)
- Использует системный WebView2 на Windows (уже установлен на большинстве систем)
- Rust бэкенд для безопасного доступа к файловой системе, микрофону, экрану
- Автообновление через встроенный updater с подписью Ed25519
- Поддержка MSI/EXE установщиков для Windows
- Система capabilities для детального контроля разрешений

**Альтернативы (отклонены):**
- Electron — слишком тяжёлый, встроенный Chromium дублирует браузер
- WPF / WinForms — требует C# .NET, нет кроссплатформенности веб-UI
- Flutter — отличный UI, но интеграция с WebRTC/LiveKit сложнее, нет нативного Rust бэкенда

### 2.2 Фронтенд: React + TypeScript + Tailwind

**Почему React:**
- Огромная экосистема компонентов и библиотек
- Живое сообщество, много готовых решений для медиа-интерфейсов
- Хорошая интеграция с Tauri через IPC

**Почему TypeScript:**
- Статическая типизация уменьшает количество багов в продакшене
- Лучшая поддержка IDE, рефакторинг
- Общие типы между Rust и TypeScript через serde

**Почему Tailwind CSS:**
- Быстрая разработка UI без написания кастомного CSS
- Адаптивный дизайн из коробки
- Маленький итоговый банкл CSS (утилиты удаляются в продакшене)

### 2.3 Бэкенд: Rust + Axum + Tokio

**Почему Rust:**
- Безопасность памяти без сборщика мусора (GC) — важно для медиа-сервера с низкой задержкой
- Высокая производительность, низкое потребление ресурсов (домашний ПК / VPS с ограниченными ресурсами)
- Сильная статическая типизация, меньше ошибок в рантайме
- Отличная экосистема для асинхронного кода (Tokio)

**Почему Axum:**
- На базе Tokio, экосистема tower middleware
- Встроенная поддержка WebSocket
- Типизированные экстракторы состояния (State extractor)
- Хорошая интеграция с sqlx, serde, tracing

**Почему Tokio:**
- индустриальный стандарт async рантайма для Rust
- Поддержка многопоточности, сетевого I/O, таймеров, каналов

### 2.4 База данных: SQLite

**Почему SQLite:**
- Встраиваемая, не требует отдельного сервера БД
- Низкие требования к ресурсам (важна для домашнего ПК)
- WAL режим для параллельного чтения/записи
- Простое бэкирование (копирование одного файла)
- Достаточно для 10–20 участников на комнату

**Ограничение:** при высокой нагрузке записи (>100 одновременных комнат) потребуется переход на PostgreSQL

**Альтернативы (отклонены):**
- PostgreSQL — требует отдельного сервера, избыточно для текущего масштаба
- MongoDB — не реляционная, избыточна для структурированных данных комнат

### 2.5 Медиа-слой: LiveKit SFU + WebRTC

**Почему LiveKit:**
- Готовое open-source решение SFU (Selective Forwarding Unit)
- Поддержка комнат, участников, треков (аудио, видео, экран)
- Токен-базированная авторизация (JWT)
- Встроенная модерация (мут, отключение видео, кик)
- Egress для записи и трансляции
- Клиентские SDK для JavaScript (браузер/Tauri), Swift, Android, Flutter

**Почему SFU (а не P2P_mesh):**
- Для 10–20 участников P2P_mesh требует N² соединений (например, 20×19=380 потоков от каждого участника)
- SFU пересылает только нужные потоки, снижая нагрузку на канал клиентов
- Сервер принимает один поток отublishers и рассылает подписчикам

**Почему WebRTC:**
- Стандарт де-факто для реального времени в браузере и десктопе
- Поддержка Opus (аудио), VP8/VP9/H.264 (видео)
- Адаптивный битрейт, симулькаст, контроль задержки

**Альтернативы (отклонены):**
- Pion WebRTC (Go) — требует написания своего SFU с нуля
- Janus Gateway — сложная настройка, меньше документации
- Mediasoup — отличный SFU, но на Node.js, требует больше ресурсов

### 2.6 TURN/STUN: coturn

**Почему coturn:**
- Индустриальный стандарт TURN/STUN сервера
- Поддержка UDP/TCP/TLS портов
- Long-term credentials mechanism (обязательно для WebRTC)
- Квоты на пользователей и сессии
- Логи и мониторинг

### 2.7 Обратный прокси + HTTPS: Caddy

**Почему Caddy:**
- Автоматическое управление сертификатами Let's Encrypt
- Простая конфигурация (Caddyfile)
- Автоматический редирект HTTP → HTTPS
- Поддержка WebSocket (upgrade заголовки)
- Встроенные заголовки безопасности (HSTS, X-Frame-Options)

**Альтернатива:** Nginx / Traefik — также подходят, но требуют отдельного certbot для Let's Encrypt

---

## 3. Стек по компонентам

### 3.1 Клиент (Windows)

```
UI Layer:        React 18 + TypeScript + Tailwind CSS
Build Tool:      Vite
State:           Zustand / React Query (опционально)
Media Client:    livekit-client-js
Local Storage:   SQLite (через Tauri Rust бэкенд)
IPC:             Tauri commands (invoke/listen)
Window:          Frameless, трей, уведомления Windows
Auto-updater:    Tauri Updater (GitHub Releases + Ed25519 подпись)
Installer:     .msi / .exe (NSIS/Wix)
Code Signing:    EV/OV сертификат Windows
```

### 3.2 Сигнальный сервер

```
Runtime:         Tokio 1.x
Web Framework:   Axum 0.7+
Database:        SQLite + sqlx 0.8
Auth:            JWT (jsonwebtoken) + Argon2 (argon2)
WebSocket:       Axum WebSocket
Concurrency:     tokio::sync::RwLock + dashmap
Logging:         tracing + tracing-subscriber
Config:          dotenvy + переменные окружения
Validation:      validator
Container:     Docker
```

### 3.3 Медиа-сервер

```
SFU:             LiveKit Server (livekit-server)
TURN/STUN:       coturn 4.6+
Cache/State:     Redis 7.x
Reverse Proxy:   Caddy 2.8+
SSL:             Let's Encrypt (авто через Caddy)
```

### 3.4 Инфраструктура и DevOps

```
Containerization:  Docker
Orchestration:     Docker Compose
CI/CD:             GitHub Actions
Hosting (dev):     Домашний Windows ПК (Docker Desktop)
Hosting (prod):    VPS (Ubuntu 22.04 / Debian 12)
Monitoring:        Docker healthchecks + логи (JSON)
Backups:           SQLite дамп + конфиги + volumes
Secrets:           .env (не в репозиторий) + GitHub Secrets
```

### 3.5 Веб-сайт и документация

```
Hosting:         GitHub Pages (статический, не голосовой сервер)
Generator:       MkDocs + Material for MkDocs
Content:         Markdown
Deploy:          GitHub Actions (actions/deploy-pages)
Language:        русский (основной), английский (опционально)
SEO:             Open Graph, sitemap, robots.txt
Accessibility:   WCAG 2.1 AA
```

---

## 4. Версии и совместимость

| Технология | Минимальная версия | Рекомендуемая версия | Примечание |
|------------|-------------------|---------------------|------------|
| Rust | 1.70 | 1.75+ | Edition 2021 |
| Node.js | 18 | 20 | LTS |
| React | 18 | 18.2+ | Concurrent features |
| TypeScript | 5.0 | 5.3+ | Strict mode |
| Tauri | 2.0 | 2.x | Windowsのみ |
| Axum | 0.7 | 0.7+ | Tokio ecosystem |
| Tokio | 1.0 | 1.x | Full features |
| SQLite | 3.40 | latest | WAL mode |
| LiveKit | latest | latest | SFU server |
| Docker | 24.0 | latest | Docker Compose v2 |
| Caddy | 2.7 | 2.8 | Auto HTTPS |
| coturn | 4.5 | 4.6 | lt-cred-mech |

---

## 5. Зависимости и лицензии

| Компонент | Лицензия | Коммерческое использование |
|-----------|----------|---------------------------|
| Tauri | MIT / Apache-2.0 | ✅ Разрешено |
| React | MIT | ✅ Разрешено |
| TypeScript | Apache-2.0 | ✅ Разрешено |
| Tailwind | MIT | ✅ Разрешено |
| Rust / Axum / Tokio | MIT / Apache-2.0 | ✅ Разрешено |
| SQLite | Public Domain | ✅ Разрешено |
| sqlx | MIT / Apache-2.0 | ✅ Разрешено |
| LiveKit | MIT | ✅ Разрешено |
| coturn | BSD-style | ✅ Разрешено |
| Caddy | Apache-2.0 (free) / proprietary (enterprise) | ✅ Бесплатная версия |
| Docker | Apache-2.0 | ✅ Разрешено |
| GitHub Actions | Proprietary (GitHub) | ✅ Белатно для публичных репозиториев |

---

## 6. Требования к оборудованию

### 6.1 Клиент (Windows)

| Ресурс | Минимум | Рекомендуется |
|--------|---------|---------------|
| ОС | Windows 10 (64-bit) | Windows 10/11 (64-bit) |
| CPU | 2 cores | 4 cores |
| RAM | 4 GB | 8 GB |
| Диск | 2 GB свободного | 5 GB свободного |
| WebView2 | Обязательно | Последняя версия |
| Микрофон | Обязательно | Гарнитура с шумоподавлением |
| Камера | Опционально | Для видеозвонков |

### 6.2 Сервер (домашний ПК / VPS)

| Ресурс | Для 10 участников | Для 20 участников |
|--------|------------------|-------------------|
| CPU | 2 vCPU | 4 vCPU |
| RAM | 4 GB | 8 GB |
| Диск (SSD) | 50 GB | 100 GB |
| Канал (Upload) | 50 Mbit/s | 100 Mbit/s |
| Канал (Download) | 100 Mbit/s | 200 Mbit/s |
| ОС | Windows 10 / Ubuntu 22.04 | Ubuntu 22.04 LTS |

---

## 7. Источники и ссылки

| # | Ресурс | Ссылка |
|---|--------|--------|
| 1 | Tauri 2 Documentation | https://tauri.app/v2/ |
| 2 | React Documentation | https://react.dev/ |
| 3 | TypeScript | https://www.typescriptlang.org/ |
| 4 | Tailwind CSS | https://tailwindcss.com/ |
| 5 | Axum | https://docs.rs/axum |
| 6 | Tokio | https://tokio.rs/ |
| 7 | sqlx | https://docs.rs/sqlx |
| 8 | SQLite | https://www.sqlite.org/ |
| 9 | LiveKit | https://docs.livekit.io/ |
| 10 | WebRTC | https://webrtc.org/ |
| 11 | coturn | https://github.com/coturn/coturn |
| 12 | Caddy | https://caddyserver.com/ |
| 13 | Docker | https://docs.docker.com/ |
| 14 | GitHub Actions | https://docs.github.com/en/actions |
| 15 | MkDocs | https://www.mkdocs.org/ |

---

## 8. Резюме

Стек ECHO выбран с учётом следующих приоритетов:
1. **Лёгкость и производительность** — Tauri вместо Electron, Rust вместо Node.js
2. **Безопасность** — статическая типизация, capabilities, подпись кода, HTTPS
3. **Масштабируемость** — от домашнего ПК до VPS через Docker
4. **Открытость** — все компоненты с открытым исходным кодом или бесплатными версиями
5. **Практичность** — SQLite вместо PostgreSQL, LiveKit вместо разработки SFU с нуля