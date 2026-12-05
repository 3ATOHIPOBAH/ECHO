# План мониторинга ECHO Infrastructure

## 1. Что мониторить

### 1.1 Инфраструктура (узел)

| Метрика | Порог предупреждения | Порог критического |
|---------|---------------------|-------------------|
| CPU usage | > 70% | > 90% |
| RAM usage | > 80% | > 95% |
| Disk usage | > 80% | > 95% |
| Disk I/O | > 70% насыщенности | > 90% |
| Сетевой входящий трафик | Аномальный рост | DDoS признаки |
| Сетевой исходящий трафик | Аномальный рост | DDoS признаки |

### 1.2 Docker контейнеры

| Метрика | Порог |
|---------|-------|
| Контейнер упал | Немедленно |
| Перезапуск контейнера | > 3 раз за 10 мин |
| Использование памяти контейнером | > лимита |
| Время работы (uptime) | < 99.9% |

### 1.3 Приложение (Rust Backend)

| Метрика | Порог |
|---------|-------|
| HTTP 5xx ошибки | > 5% запросов |
| HTTP 4xx ошибки | > 10% запросов |
| Время ответа API (p95) | > 500мс |
| Активные подключения WebSocket | > 80% от лимита |
| Ошибки аутентификации | > 10 за мин |
| Размер базы SQLite | > 4 GB |

### 1.4 LiveKit

| Метрика | Порог |
|---------|-------|
| Активные комнаты | > 50 |
| Участников в комнате | > 20 |
| Публикация треков | Ошибки > 5% |
| Подписка на треки | Ошибки > 5% |
| TURN relay использование | > 70% квоты |

### 1.5 COTURN

| Метрика | Порог |
|---------|-------|
| Активные TURN сессии | > 80% квоты |
| Ошибки аутентификации | > 10 за мин |
| Рelay bandwidth | > 80% канала |
| Отклонённые запросы | > 5% |

## 2. Логи

### 2.1 Sources и форматы

| Источник | Путь | Формат | Уровень |
|----------|------|--------|---------|
| Caddy access | /var/log/caddy/access.log | JSON | info |
| Caddy errors | /var/log/caddy/errors.log | JSON | error |
| Rust backend | stdout (Docker) | JSON/plain | info/error |
| LiveKit | stdout (Docker) | JSON | info/error |
| COTURN | /var/log/coturn/turnserver.log | plain | verbose |
| Docker daemon | /var/log/docker.log | plain | info |

### 2.2 Что логировать (события безопасности)

- Успешные и неудачные попытки входа
- Создание/удаление комнат
- Подключение/отключение участников
- TURN аутентификация и ошибки
- Изменения конфигурации
- Ошибки сертификатов (истечение, продление)

## 3. Алерты (уведомления)

### 3.1 Каналы уведомлений

| Канал | Использование |
|-------|---------------|
| Email | Критические алерты, ежедневный отчёт |
| Telegram/Discord | Критические алерты в реальном времени |
| Slack | Оперативные уведомления |

### 3.2 Правила алертинга

| Уровень | Условие | Канал | Время ответа |
|---------|---------|-------|-------------|
| Critical | Сервер недоступен | Telegram + Email | 15 мин |
| Critical | Контейнер упал | Telegram + Email | 15 мин |
| Critical | Сертификат истекает < 7 дней | Email | 24 ч |
| Warning | CPU > 80% > 10 мин | Email | 1 ч |
| Warning | Disk > 85% | Email | 4 ч |
| Warning | Ошибки 5xx > 5% | Email | 1 ч |
| Info | Еженедельный отчёт | Email | - |

### 3.3 Пример алерта (критический)

```
🚨 CRITICAL: ECHO Server Down
Host: echo.example.com
Service: livekit-server
Time: 2024-01-15 14:30:00 UTC
Details: Container exited with code 1
Action: Check logs, restart container
```

## 4. Инструменты мониторинга

### Вариант A: Минимальный (бесплатный, без дополнительных контейнеров)

```bash
# Мониторинг через Docker健康检查 + cron скрипт
# Проверка каждую минуту
* * * * * /home/echoadmin/scripts/health_check.sh
```

### Вариант B: Prometheus + Grafana (рекомендуется)

Добавить в docker-compose.yml:

```yaml
  prometheus:
    image: prom/prometheus:latest
    container_name: echo-prometheus
    restart: unless-stopped
    ports:
      - "9090:9090"
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml:ro
      - prometheus_data:/prometheus
    networks:
      - echo-network

  grafana:
    image: grafana/grafana:latest
    container_name: echo-grafana
    restart: unless-stopped
    ports:
      - "3000:3000"
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=${GRAFANA_ADMIN_PASSWORD}
    volumes:
      - grafana_data:/var/lib/grafana
    networks:
      - echo-network

  node-exporter:
    image: prom/node-exporter:latest
    container_name: echo-node-exporter
    restart: unless-stopped
    ports:
      - "9100:9100"
    networks:
      - echo-network
```

### Вариант C: Uptime Kuma (мониторинг доступности)

```yaml
  uptime-kuma:
    image: louislam/uptime-kuma:1.23
    container_name: echo-uptime-kuma
    restart: unless-stopped
    ports:
      - "3001:3001"
    volumes:
      - uptime_kuma_data:/app/data
    networks:
      - echo-network
```

## 5. Health Checks (в docker-compose)

Добавить в каждый сервис:

```yaml
  healthcheck:
    test: ["CMD", "wget", "--no-verbose", "--tries=1", "--spider", "http://localhost:8080/healthz"]
    interval: 30s
    timeout: 10s
    retries: 3
    start_period: 40s
```

## 6. Ежедневная проверка

```
[ ] Все контейнеры работают (docker compose ps)
[ ] Сертификат SSL валиден (curl -I https://domain.com)
[ ] Бэкап создан за последние 24 часа
[ ] Диск < 80% заполнен
[ ] Нет критических ошибок в логах
[ ] TURN сервер отвечает на запросы
```

## 7. Еженедельная проверка

```
[ ] Проверить размер логов (ローテция)
[ ] Проверить успешность бэкапов
[ ] Обновить базы данных уязвимостей (если есть сканер)
[ ] Проверить сертификаты (дней до истечения)
[ ] Проверить квоты COTURN
```

## 8. Ежемесячная проверка

```
[ ] Обновление образов Docker
[ ] Проверка политик безопасности
[ ] Аудит доступа и логов
[ ] Тест восстановления из бэкапа
[ ] Обновление ОС сервера (apt upgrade)
```

## 9. Метрики для дашборда (Grafana)

```
Row 1: Infrastructure
- CPU %
- RAM %
- Disk %
- Network I/O

Row 2: Application
- Active rooms
- Active participants
- API response time (p95)
- Error rate %

Row 3: LiveKit
- TURN sessions
- Media bytes relayed
- WebSocket connections

Row 4: Security
- Failed authentications
- Blocked IPs
- Rate limit hits
```
