# Политика безопасности ECHO Infrastructure

## 1. Сетевая безопасность

### 1.1 Фаервол (UFW на VPS / роутер на Windows)

**VPS (UFW):**
```bash
# Политика по умолчанию
ufw default deny incoming
ufw default allow outgoing

# SSH - только с доверенных IP (опционально)
ufw allow from TRUSTED_IP to any port 22 proto tcp

# HTTP/HTTPS (Caddy)
ufw allow 80/tcp
ufw allow 443/tcp

# COTURN (TURN/STUN)
ufw allow 3478/tcp
ufw allow 3478/udp
ufw allow 5349/tcp
ufw allow 5349/udp
ufw allow 49152:49200/udp

# Активация
ufw enable
```

**Windows (роутер + Windows Defender Firewall):**
- Пробрасывайте только перечисленные порты
- Остальные порты должны быть закрыты
- Включите Windows Defender Firewall для входящих соединений

### 1.2 Изоляция контейнеров

- Все контейнеры в одной Docker сети `echo-network`
- Для production: разделить на `echo-frontend`, `echo-backend`, `echo-data`
- Не открывайте порты Redis, LiveKit API напрямую наружу

## 2. HTTPS и TLS

### 2.1 Let's Encrypt через Caddy

- Автоматическое получение и продление сертификатов
- TLS 1.2 и TLS 1.3
- HSTS с preload
- А+ оценка на SSL Labs

### 2.2 Настройки TLS в Caddyfile

```
tls {
    protocols tls1.2 tls1.3
    ciphers TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256 TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256
    curve x25519 p256
}
```

### 2.3 COTURN TLS/DTLS

- Сертификаты montируются из Caddy storage
- Порт 5349 для TLS/DTLS
- Отключены TLS 1.0, 1.1

## 3. Аутентификация и авторизация

### 3.1 LiveKit

- `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` - минимум 32 символа
- Токены с ограниченным временем жизни (TTL)
- Room-level permissions

### 3.2 COTURN

- Long-term credentials mechanism (`lt-cred-mech`)
- `use-auth-secret` для TURN REST API
- `auth-secret` для генерации временных учётных данных
- Realm совпадает с доменом

### 3.3 Rust Backend

- JWT или API ключи для доступа к API
- Проверка прав доступа к комнатам
- Rate limiting на эндпоинты аутентификации

## 4. CORS (Cross-Origin Resource Sharing)

```rust
// В Rust бэкенде
let allowed_origins = std::env::var("CORS_ALLOWED_ORIGINS")
    .unwrap_or_else(|_| "https://echo.example.com".to_string());

// Разрешить только конкретные origin, не *
```

**Правила:**
- Нет wildcard `*` в production
- Только HTTPS origin
- Предварительный запрос (preflight) кэшируется
- Credentials только для доверенных origin

## 5. Rate Limiting

### 5.1 На уровне Caddy (опционально через модуль)

```
# Caddy rate limiting требует плагин, альтернатива - на уровне приложения
```

### 5.2 На уровне Rust Backend

| Эндпоинт | Лимит | Окно |
|----------|-------|------|
| POST /api/auth/login | 5 запросов | 1 минута |
| POST /api/rooms | 10 запросов | 1 минута |
| GET /api/rooms/* | 60 запросов | 1 минута |
| WebSocket подключение | 5 соединений | 1 минута |

### 5.3 COTURN

- `max-total-quota=500` (общая квота пользователей)
- `user-quota=100000000` (100 МБ на пользователя)
- `max-user-quota=10` (макс 10 сессий на пользователя)

## 6. Защита от DDoS (базовая)

### 6.1 Уровень сети

- Фаервол блокирует все неиспользуемые порты
- Ограничение количества одновременных соединений
- COTURN квоты предотвращают исчерпание ресурсов

### 6.2 Уровень приложения

- Rate limiting на аутентификацию
- Лимиты на размер запросов
- Таймауты на неактивные соединения

### 6.3 Рекомендации для production

- Cloudflare (бесплатный тариф) для DDoS защиты на уровне DNS
- fail2ban для блокировки IP с múltiples неудачных попыток
- Мониторинг аномального трафика

## 7. Управление секретами

### 7.1 Переменные окружения (.env)

- `.env` в `.gitignore`
- Минимум 32 символа для всех секретов
- Разные пароли для разных сред (dev/staging/prod)

### 7.2 Docker Secrets (production)

```yaml
# Вместо environment, используйте secrets
secrets:
  - livekit_api_key
  - livekit_api_secret
  - turn_secret
```

### 7.3 Генерация секретов

```bash
openssl rand -base64 32
# или
head -c 32 /dev/urandom | base64
```

## 8. Логирование и аудит

### 8.1 Что логировать

- Все HTTP запросы (Caddy access log)
- Ошибки аутентификации (Rust backend)
- COTURN подключения и ошибки
- LiveKit события комнат
- Изменения конфигурации

### 8.2 Что НЕ логировать

- Пароли и токены в открытом виде
- API ключи
- Личные данные пользователей (PII) без необходимости

## 9. Соответствие и рекомендации

| Требование | Статус | Комментарий |
|------------|--------|-------------|
| HTTPS everywhere | ✅ | Caddy + Let's Encrypt |
| Сильные пароли | ✅ | Минимум 32 символа |
| CORS ограничение | ✅ | Конкретные origin |
| Rate limiting | ✅ | На уровне приложения |
| Фаервол | ✅ | UFW / роутер |
| Токены с TTL | ⚠️ | Требуется реализация в бэкенде |
| Аудит логов | ⚠️ | Требуется настройка |
| 2FA | ❌ | Не реализовано |
| Шифрование диска | ⚠️ | Зависит от провайдера VPS |

## 10. Инцидентный ответ

При подозрении на взлом:
1. Остановить сервер: `docker compose down`
2. Сменить все секреты в `.env`
3. Ротировать сертификаты Let's Encrypt
4. Анализировать логи
5. Восстановить из чистого бэкапа
6. Запустить снова после проверки
