# ECHO — Настройка безопасности на Windows (Этап 2.6)

> **Цель:** Настроить файрвол, CORS, rate limiting, бэкапы и управление секретами на домашнем Windows сервере

---

## 1. Настройка файрвола Windows

Откройте PowerShell от имени администратора:

```powershell
# Разрешить входящие подключения для портов ECHO
New-NetFirewallRule -DisplayName "ECHO HTTP" -Direction Inbound -LocalPort 80 -Protocol TCP -Action Allow
New-NetFirewallRule -DisplayName "ECHO HTTPS" -Direction Inbound -LocalPort 443 -Protocol TCP -Action Allow
New-NetFirewallRule -DisplayName "ECHO TURN UDP" -Direction Inbound -LocalPort 3478 -Protocol UDP -Action Allow
New-NetFirewallRule -DisplayName "ECHO TURN TCP" -Direction Inbound -LocalPort 3478 -Protocol TCP -Action Allow
New-NetFirewallRule -DisplayName "ECHO TURN TLS" -Direction Inbound -LocalPort 5349 -Protocol TCP -Action Allow
New-NetFirewallRule -DisplayName "ECHO TURN Relay" -Direction Inbound -LocalPort 49152-65535 -Protocol UDP -Action Allow

# Просмотреть правила
Get-NetFirewallRule -DisplayName "ECHO*"
```

---

## 2. CORS (Cross-Origin Resource Sharing)

CORS настраивается в Rust бэкенде. В файле `backend/src/handlers/mod.rs` уже добавлен `TraceLayer`. Для production нужно добавить CORS middleware.

### Пример кода CORS (добавить в `router()` в `handlers/mod.rs`):

```rust
use tower_http::cors::{CorsLayer, AllowOrigin, AllowMethods, AllowHeaders};

// В функции router() добавьте перед .with_state(state):
let cors = CorsLayer::new()
    .allow_origin(AllowOrigin::exact("https://echo.yourdomain.com".parse().unwrap()))
    .allow_methods([Method::GET, Method::POST, Method::PUT, Method::DELETE])
    .allow_headers([header::AUTHORIZATION, header::CONTENT_TYPE])
    .allow_credentials(true);

.layer(cors)
```

**Важно:** Не используйте wildcard `*` для production — укажите конкретный домен.

---

## 3. Rate limiting

Rate limiting настраивается в Rust бэкенде. Рекомендуемые лимиты:

| Endpoint | Лимит | Описание |
|----------|-------|----------|
| `/api/v1/auth/login` | 5 попыток/мин | Защита от перебора паролей |
| `/api/v1/auth/register` | 3 попытки/мин | Защита от спама регистраций |
| `/api/v1/rooms` | 10 создание/мин | Защита от спама комнат |
| `/api/v1/rooms/*` | 60 запросов/мин | Обычные операции с комнатами |
| WebSocket сигнализация | 100 сообщений/мин | Защита от флуда |

Пример реализации с помощью `tower-governor` или собственного middleware на основе IP адреса.

---

## 4. Бэкапы SQLite

### 4.1 Скрипт бэкапа (PowerShell)

Создайте файл `backup.ps1` в папке `infrastructure/`:

```powershell
# backup.ps1 — Ежечасное резервное копирование SQLite
$backupDir = "C:\backups\echo"
$date = Get-Date -Format "yyyyMMdd_HHmmss"
$containerName = "echo-backend"

# Создать директорию бэкапов
New-Item -ItemType Directory -Path $backupDir -Force | Out-Null

# Бэкап базы данных
docker exec $containerName sqlite3 /app/data/echo.db ".backup /tmp/echo_backup.db"
docker cp $containerName:/tmp/echo_backup.db "$backupDir\echo_$date.db"

# Бэкап конфигураций
$configFiles = @("docker-compose.yml", ".env", "Caddyfile", "coturn/turnserver.conf", "config.yaml")
$configFiles | ForEach-Object {
    if (Test-Path $_) {
        Copy-Item -Path $_ -Destination "$backupDir\config_$date\" -Recurse -Force
    }
}

# Удаление старых бэкапов (старше 7 дней)
Get-ChildItem -Path $backupDir -Filter "*.db" | Where-Object { $_.CreationTime -lt (Get-Date).AddDays(-7) } | Remove-Item

Write-Host "Backup completed: $date"
```

### 4.2 Планировщик заданий Windows

1. Откройте **Планировщик заданий** (Task Scheduler)
2. Создайте простую задачу
3. Триггер: Ежедневно, повторять каждые 1 час
4. Действие: Запустить программу `powershell.exe`
5. Аргументы: `-ExecutionPolicy Bypass -File C:\path\to\backup.ps1`

### 4.3 Восстановление из бэкапа

```powershell
# Остановить контейнер
docker compose stop echo-backend

# Скопировать бэкап в контейнер
docker cp echo_20240115_120000.db echo-backend:/tmp/echo_backup.db

# Восстановить базу
docker exec echo-backend sqlite3 /app/data/echo.db ".restore /tmp/echo_backup.db"

# Запустить контейнер
docker compose start echo-backend
```

---

## 5. Управление секретами

| Секрет | Где хранится | Как защитить |
|--------|--------------|--------------|
| `.env` | На сервере в папке `infrastructure/` | Доступ только для администратора |
| GitHub Secrets | В репозитории GitHub | Только для CI/CD |
| LiveKit API ключи | `.env` + Docker environment | Ротация каждые 90 дней |
| JWT secret | `.env` | Ротация при подозрении на утечку |

**Права доступа к `.env`:**
```powershell
# Только владелец может читать/писать
icacls .env /grant "%USERNAME%":(F)
icacls .env /inheritance:r
```

---

## 6. Чек-лист безопасности

- [ ] Файрвол Windows настроен (только нужные порты открыты)
- *todo] CORS настроен с конкретным доменом (не wildcard)
- [ ] Rate limiting реализован в бэкенде
- [ ] `.env` не коммитится в репозиторий (добавлен в `.gitignore`)
- [ ] Бэкапы SQLite настроены (каждый час, хранение 7 дней)
- [ ] Сертификаты Let's Encrypt автоматически продлеваются (Caddy)
- [ ] Права доступа к `.env` ограничены