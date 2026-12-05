# ECHO — DevOps и Безопасность (v2.0)

> **Статус:** Согласовано  
> **Версия:** 2.0  
> **Целевые среды:** Домашний Windows ПК (этап 1-2), VPS (этап 3)

---

## 1. Docker Compose (`docker-compose.yml`)

Содержит 6 сервисов в одной bridge-сети `echo-network`:

| Сервис | Образ | Назначение | Порты |
|--------|-------|------------|-------|
| `caddy` | `caddy:2.8-alpine` | Reverse proxy + HTTPS + Let's Encrypt | 80, 443 |
| `livekit-server` | `livekit/livekit-server:latest` | WebRTC SFU, сигнализация, комнаты | 7880, 7881, 50000-60000 |
| `echo-turn` | `coturn/coturn:4.6.2` | TURN/STUN релей для WebRTC | 3478, 5349, 49152-49200 |
| `rust-backend` | Сборка из `./backend` | API, авторизация, управление комнатами | 8080 (внутренний) |
| `echo-redis` | `redis:7.2-alpine` | Кэш, состояние LiveKit, rate limiting | 6379 (внутренний) |
| `livekit-egress` | `livekit/egress:latest` | Запись и трансляция комнат | (внутренний) |

### Пример docker-compose.yml

```yaml
version: '3.8'

services:
  caddy:
    image: caddy:2.8-alpine
    container_name: echo-caddy
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    restart: unless-stopped
    depends_on:
      - rust-backend
      - livekit-server

  livekit-server:
    image: livekit/livekit-server:latest
    container_name: echo-livekit
    ports:
      - "7880:7880/tcp"
      - "7881:7881/tcp"
      - "50000-60000:50000-60000/udp"
    environment:
      - LIVEKIT_PORT=7880
      - LIVEKIT_RTC__TCP_PORT=7881
      - LIVEKIT_RTC__PORT_RANGE_START=50000
      - LIVEKIT_RTC__PORT_RANGE_END=60000
      - LIVEKIT_API_KEY=${LIVEKIT_API_KEY}
      - LIVEKIT_API_SECRET=${LIVEKIT_API_SECRET}
      - LIVEKIT_REDIS__ADDRESS=echo-redis:6379
      - LIVEKIT_REDIS__PASSWORD=${REDIS_PASSWORD}
    volumes:
      - ./config.yaml:/config/livekit.yaml:ro
    restart: unless-stopped
    depends_on:
      - echo-redis

  echo-turn:
    image: coturn/coturn:4.6.2
    container_name: echo-turn
    ports:
      - "3478:3478/udp"
      - "3478:3478/tcp"
      - "5349:5349/tcp"
      - "49152-65535:49152-65535/udp"
    environment:
      - TURN_REALM=${TURN_REALM}
      - TURN_SECRET=${TURN_SECRET}
      - TURN_LISTENING_PORT=3478
      - TURN_TLS_LISTENING_PORT=5349
      - TURN_MIN_PORT=49152
      - TURN_MAX_PORT=65535
    volumes:
      - ./coturn/turnserver.conf:/etc/coturn/turnserver.conf:ro
      - ./certs:/certs:ro
    restart: unless-stopped

  rust-backend:
    build: ./backend
    container_name: echo-backend
    ports:
      - "8080:8080"
    environment:
      - ECHO_DATABASE_URL=sqlite:/app/data/echo.db
      - ECHO_JWT_SECRET=${ECHO_JWT_SECRET}
      - ECHO_JWT_ACCESS_TTL_MINUTES=15
      - ECHO_JWT_REFRESH_TTL_DAYS=7
      - ECHO_LOG_LEVEL=info
    volumes:
      - backend_data:/app/data
    restart: unless-stopped

  echo-redis:
    image: redis:7.2-alpine
    container_name: echo-redis
    command: redis-server --requirepass ${REDIS_PASSWORD} --appendonly yes
    ports:
      - "6379:6379"
    volumes:
      - redis_data:/data
    restart: unless-stopped

  livekit-egress:
    image: livekit/egress:latest
    container_name: echo-egress
    environment:
      - LIVEKIT_URL=ws://echo-livekit:7880
      - LIVEKIT_API_KEY=${LIVEKIT_API_KEY}
      - LIVEKIT_API_SECRET=${LIVEKIT_API_SECRET}
    restart: unless-stopped
    depends_on:
      - livekit-server

volumes:
  caddy_data:
  caddy_config:
  backend_data:
  redis_data:

networks:
  default:
    name: echo-network
```

---

## 2. Сетевая схема

```
ИНТЕРНЕТ → Caddy (80/443) → { Rust Backend:8080, LiveKit:7880 }
              ↓
          COTURN (3478, 5349, 49152-49200) ←→ LiveKit:7882 (медиа-релей)
              ↓
          Redis:6379 (только внутренняя сеть)
```

**Зоны безопасности:**

| Зона | Сервисы | Доступ извне |
|------|---------|--------------|
| **DMZ/Edge** | Caddy | 80, 443 |
| **Application** | Rust Backend | Только через Caddy |
| **Media** | LiveKit Server | Только через Caddy |
| **Relay** | COTURN | 3478 (tcp/udp), 5349 (tcp/udp), 49152-49200 (udp) |
| **Cache** | Redis | Только внутренняя сеть |

**Проброс портов (Windows/роутер):** 80, 443, 3478 (tcp/udp), 5349 (tcp/udp), 49152-49200 (udp).

---

## 3. Развёртывание на Windows (`DEPLOY_WINDOWS.md`)

### Предварительные требования

- Windows 10/11 Pro/Enterprise/Education с WSL2
- Docker Desktop 4.25+
- 8+ GB RAM, 50+ GB диска
- Зарегистрированный домен с DDNS

### Шаги

1. Установить Docker Desktop с WSL2 backend
2. Настроить DDNS (DuckDNS, No-IP или свой домен)
3. Пробросить порты на роутере (таблица выше)
4. Клонировать репозиторий, скопировать `.env.example` → `.env`
5. Запустить `docker compose up -d`
6. Проверить `https://echo.duckdns.org/healthz`

### Ограничения домашнего сервера

- Динамический IP → DDNS
- CGNAT у 일부 провайдеров → IPv6 или Cloudflare Tunnel
- Рекомендуется до 10-20 участников при канале 200+ Mbit/s

---

## 4. Переход на VPS (`DEPLOY_VPS.md`)

### Рекомендуемые провайдеры

| Провайдер | Цена | Особенности |
|-----------|------|-------------|
| Hetzner | от €4.50/мес | Германия, Финляндия, США |
| DigitalOcean | от $4/мес | Мировой, простой интерфейс |
| Yandex Cloud | от 300 руб/мес | Россия, поддержка на русском |
| Selectel | от 200 руб/мес | Российский провайдер |

### Характеристики для 10-20 участников

| Ресурс | Минимум | Рекомендуется |
|--------|---------|---------------|
| CPU | 2 vCPU | 4 vCPU |
| RAM | 4 GB | 8 GB |
| SSD | 50 GB | 100 GB NVMe |
| Канал | 100 Mbit/s | 1 Gbit/s |
| ОС | Ubuntu 22.04 LTS / Debian 12 | Ubuntu 22.04 LTS |

### Первичная настройка VPS

1. Создать пользователя `echoadmin` с sudo
2. Настроить SSH ключи, отключить root login
3. Настроить UFW (только нужные порты)
4. Установить Docker через `get.docker.com`
5. Развернуть `docker compose up -d`
6. Настроить DNS A-запись на IP VPS
7. Создать systemd сервис для автозапуска

### Миграция с Windows

- Остановить контейнеры на Windows
- Бэкап SQLite: `docker cp echo-backend:/app/data/echo.db ./echo.db`
- Перенести `.env`, конфиги, бэкап на VPS
- Запустить на VPS

---

## 5. HTTPS и Let's Encrypt (`Caddyfile`)

Caddy автоматически управляет сертификатами:

```caddy
{
    email admin@example.com
    acme_ca https://acme-v02.api.letsencrypt.org/directory
    log {
        output file /var/log/caddy/access.log {
            roll_size 10mb
        }
        format json
    }
    admin localhost:2019
}

echo.example.com:80 {
    redir https://{host}{uri} 308
}

echo.example.com:443 {
    tls {
        protocols tls1.2 tls1.3
        ciphers TLS_ECDHE_ECDSA_WITH_AES_128_GCM_SHA256 TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256
        curve x25519 p256
    }
    header {
        Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"
        X-Content-Type-Options "nosniff"
        X-Frame-Options "DENY"
        Referrer-Policy "no-referrer"
    }
    reverse_proxy /api/* rust-backend:8080
    reverse_proxy ws://echo-livekit:7880 {
        header_up Upgrade {header_upgrade}
        header_up Connection {header_connection}
    }
}
```

- Автоматическое продление сертификатов (Caddy handles this)
- TLS 1.2/1.3, строгие шифры
- HSTS с preload
- Редирект HTTP → HTTPS (308)

---

## 6. TURN/STUN (`coturn/turnserver.conf`)

Ключевые настройки:

```ini
listening-port=3478
tls-listening-port=5349
min-port=49152
max-port=49200

lt-cred-mech
use-auth-secret
auth-secret=${TURN_SECRET}
realm=${TURN_REALM}

cert=/certs/fullchain.pem
pkey=/certs/privkey.pem

no-loopback-peers
no-multicast-peers
stale-nonce
secure-stun

max-total-quota=500
user-quota=100000000
max-user-quota=10

verbose
no-stdout-log
fingerprint
```

- Long-term credentials mechanism (обязательно для WebRTC)
- `use-auth-secret` для TURN REST API генерации токенов
- Сертификаты от Let's Encrypt для TLS/DTLS на порту 5349
- Квоты: 500 пользователей всего, 100 МБ на пользователя, 10 сессий на пользователя
- Логи в `/var/log/coturn/turnserver.log`

---

## 7. Политика безопасности (`SECURITY_POLICY.md`)

### Сетевая безопасность

- UFW: `default deny incoming`, `default allow outgoing`
- Открыты только: 22 (только доверенные IP), 80, 443, 3478, 5349, 49152-49200
- Контейнеры изолированы в Docker сети

### HTTPS/TLS

- Let's Encrypt через Caddy
- TLS 1.2/1.3, HSTS, правильные шифры

### Аутентификация

- LiveKit API ключи минимум 32 символа
- COTURN `lt-cred-mech` + `use-auth-secret`
- Realm совпадает с доменом

### CORS

- Только конкретные HTTPS origin (не wildcard `*`)

### Rate limiting

- Rust backend: 5 попыток логина/мин, 10 создания комнат/мин, 60 запросов к комнатам/мин
- COTURN квоты предотвращают исчерпание ресурсов

### DDoS (базовая)

- Фаервол блокирует неиспользуемые порты
- Rate limiting на аутентификацию
- Рекомендация: Cloudflare бесплатный тариф для DNS-уровня

### Секреты

- `.env` в `.gitignore`
- Минимум 32 символа для всех секретов
- Генерация: `openssl rand -base64 32`
- Для production: Docker Secrets или внешний secret manager

### `.env.example`

```
LIVEKIT_API_KEY=your_32_char_key
LIVEKIT_API_SECRET=your_32_char_secret
TURN_SECRET=your_32_char_turn_secret
TURN_CLI_PASSWORD=your_32_char_cli_password
DOMAIN=echo.example.com
LE_EMAIL=admin@example.com
CORS_ALLOWED_ORIGINS=https://echo.example.com
ECHO_JWT_SECRET=your_32_char_jwt_secret
REDIS_PASSWORD=your_32_char_redis_password
```

---

## 8. Стратегия бэкапов (`BACKUP_STRATEGY.md`)

| Компонент | Что бэкапировать | Частота | Метод |
|-----------|-----------------|---------|-------|
| SQLite | `data/echo.db` | Каждый час | `sqlite3 .backup` |
| Конфиги | `docker-compose.yml`, `.env`, `Caddyfile`, `turnserver.conf` | Ежедневно | Архивация |
| Сертификаты | `caddy_data/` | Еженедельно | Копирование volumes |
| Volumes | Все named volumes | Еженедельно | Docker volume ls |

**RPO:** 1 час | **RTO:** 30 минут

### Пример скрипта бэкапа (Linux/bash)

```bash
#!/bin/bash
BACKUP_DIR="/backups/echo"
DATE=$(date +%Y%m%d_%H%M%S)

mkdir -p $BACKUP_DIR

# Бэкап SQLite
docker exec echo-backend sqlite3 /app/data/echo.db ".backup /tmp/echo_backup.db"
docker cp echo-backend:/tmp/echo_backup.db $BACKUP_DIR/echo_$DATE.db

# Бэкап конфигов
tar czf $BACKUP_DIR/configs_$DATE.tar.gz \
  docker-compose.yml .env Caddyfile coturn/ config.yaml

# Бэкап volumes
docker run --rm -v echo_backend_data:/data -v $BACKUP_DIR:/backup alpine \
  tar czf /backup/volumes_$DATE.tar.gz -C /data .

# Удаление старых бэкапов (>7 дней локально)
find $BACKUP_DIR -name "*.db" -mtime +7 -delete
find $BACKUP_DIR -name "*.tar.gz" -mtime +7 -delete

echo "Backup completed: $DATE"
```

### Хранение

- Локальные бэкапы: 7 дней
- Внешнее хранилище S3/Yandex Object Storage: 30 дней
- Ежемесячные полные копии: 12 месяцев

---

## 9. План мониторинга (`MONITORING_PLAN.md`)

### Метрики

| Компонент | Метрики | Пороги |
|-----------|---------|--------|
| Инфраструктура | CPU, RAM, диск, сеть | >70% warning, >90% critical |
| Приложение | HTTP 5xx, время ответа p95, активные WebSocket | 5xx >5%, p95 >500мс |
| LiveKit | Активные комнаты, TURN сессии, ошибки публикации/подписки | — |
| COTURN | Активные сессии, ошибки аутентификации, relay bandwidth | — |

### Логи

| Сервис | Формат | Путь |
|--------|--------|------|
| Caddy | JSON | `/var/log/caddy/access.log` |
| Rust backend | stdout, JSON | Docker logs |
| LiveKit | stdout, JSON | Docker logs |
| COTURN | plain | `/var/log/coturn/turnserver.log` |

### Алерты

| Уровень | Условие | Канал уведомления |
|---------|---------|-------------------|
| Critical | Сервер недоступен, контейнер упал, сертификат <7 дней | Telegram + Email |
| Warning | CPU >80%, диск >85%, ошибки 5xx >5% | Email |

### Инструменты

- Минимальный: Docker healthcheck + cron скрипт
- Рекомендуемый: Prometheus + Grafana + Uptime Kuma

### Регулярные проверки

| Частота | Проверки |
|---------|----------|
| Ежедневно | Контейнеры, сертификат, бэкап, диск, логи |
| Еженедельно | Ротация логов, квоты COTURN, сертификаты |
| Ежемесячно | Обновление образов, аудит доступа, тест восстановления |

---

## 10. Управление секретами

- `.env` никогда не коммитится в git
- `.gitignore` исключает `.env`, `*.log`, `certs/`, `*.key`, `*.pem`
- Для production рекомендуется Docker Secrets или HashiCorp Vault/AWS Secrets Manager
- GitHub Secrets для CI/CD (не путать с серверными секретами)

---

## 11. План обновления сервера (`UPDATE_PLAN.md`)

### Еженедельная процедура

```bash
./backup.sh              # Бэкап перед обновлением
docker compose pull      # Новые образы
docker compose up -d --remove-orphans  # Обновление с минимальным даунтаймом
docker image prune -f    # Очистка старых образов
curl -sf https://domain.com/healthz  # Проверка здоровья
```

### Даунтайм

- Один экземпляр: 5-15 секунд при перезапуске контейнера
- Нулевой даунтайм требует 2+ экземпляров и внешнего балансировщика

### Обновление ОС

- `unattended-upgrades` для автоматических патчей безопасности Ubuntu/Debian
- Перезагрузка только при обновлении ядра

### Откат

- Сохранить текущие образы перед обновлением
- При проблемах: `docker compose down` → вернуть предыдущий тег в `docker-compose.yml` → `docker compose up -d`

---

## 12. Источники со ссылками (`SOURCES.md`)

| Категория | Ресурс | URL |
|-----------|--------|-----|
| LiveKit | Официальная документация | https://docs.livekit.io/ |
| LiveKit | Self-hosting | https://docs.livekit.io/self-hosting/ |
| LiveKit | GitHub | https://github.com/livekit/livekit |
| COTURN | Официальный репозиторий | https://github.com/coturn/coturn |
| COTURN | turnserver wiki | https://github.com/coturn/coturn/wiki/turnserver |
| COTURN | Пример конфига | https://github.com/coturn/coturn/blob/master/examples/etc/turnserver.conf |
| Caddy | Документация | https://caddyserver.com/docs/ |
| Let's Encrypt | Центр сертификации | https://letsencrypt.org/ |
| Certbot | Клиент сертификатов | https://certbot.eff.org/ |
| Docker | Документация | https://docs.docker.com/ |
| WebRTC | TURN RFC 5766 | https://tools.ietf.org/html/rfc5766 |
| WebRTC | STUN RFC 5389 | https://tools.ietf.org/html/rfc5389 |
| SSL Labs | Тест конфигурации | https://www.ssllabs.com/ssltest/ |
| OWASP | Top 10 уязвимости | https://owasp.org/www-project-top-ten/ |

---

## 13. Чек-лист внедрения

- [ ] Развернуть Docker Compose с LiveKit, coturn, Caddy, Rust backend, Redis
- [ ] Настроить firewall (только нужные порты)
- [ ] Настроить HTTPS через Caddy + Let's Encrypt
- [ ] Настроить TURN/STUN с coturn
- [ ] Настроить бэкапы SQLite и конфигов
- [ ] Настроить мониторинг и алерты
- [ ] Настроить управление секретами (.env не в репозиторий)
- [ ] Протестировать развёртывание на домашнем Windows ПК
- [ ] Протестировать миграцию на VPS
- [ ] Провести тест восстановления из бэкапа

---

## 14. Ограничения и риски

| Ограничение | Описание | Митигация |
|-------------|----------|-----------|
| Домашний Windows ПК как сервер | Динамический IP, за NAT, ограниченный Upload канал | TURN сервер, Dynamic DNS, перенос на VPS |
| SQLite на сервере | Блокировка базы при высокой нагрузке записи | WAL режим, переход на PostgreSQL при масштабировании |
| Один экземпляр сервера | Даунтайм при обновлении 5-15 сек | 2+ экземпляров + балансировщик для нулевого даунтайма |
| Секреты в .env | Риск утечки если коммитнут в репозиторий | .gitignore, GitHub Secrets, Docker Secrets |
| GitHub Actions не сервер | Нельзя использовать для постоянного хостинга | Только CI/CD, сервер на VPS/домашнем ПК |

---

## 15. Резюме

Инфраструктура ECHO использует Docker Compose для orquestрации сервисов (LiveKit SFU, coturn TURN/STUN, Caddy reverse proxy, Rust backend, Redis). Развёртывание начинается на домашнем Windows ПК с DDNS и пробросом портов, затем мигрирует на VPS. Безопасность обеспечивается через HTTPS (Let's Encrypt), файрвол, rate limiting, управление секретами и бэкапы. Мониторинг через Docker healthchecks и опционально Prometheus/Grafana.