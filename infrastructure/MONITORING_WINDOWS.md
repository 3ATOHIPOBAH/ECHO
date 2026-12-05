# ECHO — Мониторинг и алерты (Этап 2.7)

> **Цель:** Настроить health checks, логи и алерты для домашнего Windows сервера

---

## 1. Health checks Docker

Все контейнеры в `docker-compose.yml` имеют встроенные health checks. Проверьте статус:

```powershell
docker compose ps
```

### Ручная проверка здоровья:

```powershell
# Caddy
curl -f http://localhost:2019/metrics

# Rust Backend
curl -f http://localhost:8080/health

# LiveKit
docker exec echo-livekit livekit-cli ping --url ws://localhost:7880

# Redis
docker exec echo-redis redis-cli -a ${REDIS_PASSWORD} ping

# COTURN
docker logs echo-turn --tail 20
```

---

## 2. Просмотр логов

### Все логи в реальном времени:
```powershell
docker compose logs -f
```

### Логи конкретного сервиса:
```powershell
docker compose logs -f echo-backend
docker compose logs -f echo-caddy
docker compose logs -f echo-livekit
docker compose logs -f echo-turn
docker compose logs -f echo-redis
```

### Последние 100 строк:
```powershell
docker compose logs --tail=100 echo-backend
```

---

## 3. Метрики для мониторинга

| Компонент | Метрика | Порог warning | Порог critical |
|-----------|---------|---------------|----------------|
| Caddy | HTTP 5xx | >5% | >10% |
| Caddy | Время ответа p95 | >500 мс | >2 сек |
| Rust Backend | Активные WebSocket | >90% от лимита | >100% |
| Rust Backend | Ошибки 5xx | >5% | >10% |
| LiveKit | Активные комнаты | >15 | >20 |
| LiveKit | TURN сессии | >80% | >95% |
| COTURN | Активные релеи | >80% | >95% |
| Система | CPU | >80% | >95% |
| Система | RAM | >85% | >95% |
| Система | Диск | >85% | >95% |
| SSL сертификат | Дни до истечения | <30 дней | <7 дней |

---

## 4. Алерты (уведомления)

### Вариант А: Email через PowerShell

Создайте скрипт `send-alert.ps1`:

```powershell
param(
    [string]$Subject,
    [string]$Body
)

Send-MailMessage -From "echo-alert@yourdomain.com" `
    -To "admin@yourdomain.com" `
    -Subject $Subject `
    -Body $Body `
    -SmtpServer "smtp.yourdomain.com" `
    -Port 587 `
    -UseSsl `
    -Credential (Get-Credential)
```

### Вариант Б: Telegram бота

Создайте бота через @BotFather и используйте API:

```powershell
$botToken = "ВАШ_ТОКЕН"
$chatId = "ВАШ_CHAT_ID"
$message = "🚨 ECHO Alert: $Subject"
Invoke-RestMethod -Uri "https://api.telegram.org/bot$botToken/sendMessage" -Method Post -Body @{chat_id=$chatId; text=$message}
```

### Пример скрипта проверки health:

Создайте `health-check.ps1`:

```powershell
$domain = "echo.yourdomain.com"
$alerts = @()

# Проверка health endpoint
$response = Invoke-WebRequest -Uri "https://$domain/healthz" -TimeoutSec 10 -ErrorAction SilentlyContinue
if (-not $response -or $response.StatusCode -ne 200) {
    $alerts += "🚨 Backend health check FAILED"
}

# Проверка сертификата SSL
$certExpiry = (Get-ChildItem Cert:\LocalMachine\My | Where-Object { $_.Subject -like "*$domain*" }).NotAfter
$daysRemaining = (($certExpiry) - (Get-Date)).Days
if ($daysRemaining -lt 7) {
    $alerts += "🚨 SSL certificate expires in $daysRemaining days"
}
if ($daysRemaining -lt 30) {
    $alerts += "⚠️ SSL certificate expires in $daysRemaining days"
}

# Проверка диска
$drive = Get-CDrive -ErrorAction SilentlyContinue
if ($drive.FreeSpace / $drive.Size -lt 0.15) {
    $alerts += "⚠️ Disk space below 15%"
}

# Отправка алертов
if ($alerts.Count -gt 0) {
    $alerts | ForEach-Object {
        Invoke-RestMethod -Uri "https://api.telegram.org/bot$botToken/sendMessage" -Method Post -Body @{chat_id=$chatId; text=$_}
    }
}
```

---

## 5. Автоматизация проверки (Планировщик заданий)

1. Откройте **Планировщик заданий** (Task Scheduler)
2. Создайте задачу: `ECHO Health Check`
3. Триггер: Ежедневно, повторять каждые 15 минут
4. Действие: Запустить `powershell.exe`
5. Аргументы: `-ExecutionPolicy Bypass -File C:\path\to\health-check.ps1`

---

## 6. Ротация логов

Docker контейнеры пишут логи в stdout/stderr. Для ротации:

### Ограничение размера логов Docker (в docker-compose.yml):

Добавьте в каждый сервис:
```yaml
logging:
  driver: "json-file"
  options:
    max-size: "10m"
    max-file: "3"
```

### Очистка старых логов (PowerShell):
```powershell
# Удалить логи старше 7 дней
Get-ChildItem -Path "C:\ProgramData\Docker\containers" -Filter "*.log" | Where-Object { $_.CreationTime -lt (Get-Date).AddDays(-7) } | Remove-Item
```

---

## 7. Регулярное техническое обслуживание

| Частота | Задачи |
|---------|--------|
| Ежедневно | Проверить контейнеры, сертификат, бэкап, диск, логи |
| Еженедельно | Ротация логов, квоты COTURN, сертификаты |
| Ежемесячно | Обновление образов Docker, аудит доступа, тест восстановления |

### Еженедельное обновление:

```powershell
docker compose pull
docker compose up -d --remove-orphans
docker image prune -f
```

---

## 8. Чек-лист мониторинга

- [ ] Health checks настроены для всех сервисов
- [ ] Логи доступны через `docker compose logs`
- [ ] Пороги алертов определены
- [ ] Скрипт уведомлений настроен (Email или Telegram)
- [ ] Планировщик заданий запускает проверку каждые 15 минут
- [ ] Ротация логов настроена
- [ ] Тест восстановления из бэкапа пройден