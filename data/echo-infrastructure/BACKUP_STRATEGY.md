# Стратегия бэкапов ECHO Infrastructure

## 1. Что бэкапировать

| Компонент | Что бэкапировать | Частота | Метод |
|-----------|-----------------|---------|-------|
| SQLite база данных | `data/echo.db` | Каждый час | Дамп (sqlite3 .backup) |
| Конфигурации | `docker-compose.yml`, `.env`, `caddy/`, `coturn/` | Ежедневно | Копирование файлов |
| Сертификаты Let's Encrypt | `caddy_data/` | Еженедельно | Копирование volumes |
| Логи | `logs/` | Еженедельно | Архивация (опционально) |
| Docker volumes | Все named volumes | Еженедельно | `docker run` с volumes |

## 2. Скрипт бэкапа (для VPS/Windows)

### bash/backup.sh (Linux/VPS)

```bash
#!/bin/bash
set -euo pipefail

BACKUP_DIR="/backups/echo"
DATE=$(date +%Y%m%d_%H%M%S)
RETENTION_DAYS=30

mkdir -p "$BACKUP_DIR"

echo "[$DATE] Starting backup..."

# 1. SQLite database dump
docker exec echo-backend sqlite3 /app/data/echo.db ".backup /tmp/echo_backup.db"
docker cp echo-backend:/tmp/echo_backup.db "$BACKUP_DIR/echo_db_$DATE.db"

# 2. Configuration files
tar -czf "$BACKUP_DIR/configs_$DATE.tar.gz" \
    docker-compose.yml \
    .env \
    caddy/Caddyfile \
    coturn/turnserver.conf

# 3. Caddy certificates
docker run --rm \
    -v caddy_data:/source:ro \
    -v "$BACKUP_DIR":/backup \
    alpine tar czf /backup/caddy_certs_$DATE.tar.gz -C /source .

# 4. Docker volumes list
docker volume ls > "$BACKUP_DIR/volumes_$DATE.txt"

# 5. Cleanup old backups (older than RETENTION_DAYS)
find "$BACKUP_DIR" -type f -mtime +$RETENTION_DAYS -delete

echo "[$DATE] Backup completed: $BACKUP_DIR"
```

### PowerShell/backup.ps1 (Windows)

```powershell
$BackupDir = "C:\Backups\ECHO"
$Date = Get-Date -Format "yyyyMMdd_HHmmss"
$RetentionDays = 30

New-Item -ItemType Directory -Path $BackupDir -Force | Out-Null

Write-Host "[$Date] Starting backup..."

# 1. SQLite database dump
docker exec echo-backend sqlite3 /app/data/echo.db ".backup /tmp/echo_backup.db"
docker cp echo-backend:/tmp/echo_backup.db "$BackupDir\echo_db_$Date.db"

# 2. Configuration files
# Copy individual files (Windows doesn't have tar by default)
Copy-Item "docker-compose.yml" "$BackupDir\"
Copy-Item ".env" "$BackupDir\"
Copy-Item "caddy\Caddyfile" "$BackupDir\caddy_Caddyfile_$Date"
Copy-Item "coturn\turnserver.conf" "$BackupDir\coturn_turnserver_$Date.conf"

# 3. Caddy certificates
docker run --rm `
    -v caddy_data:/source:ro `
    -v "${BackupDir}:/backup" `
    alpine tar czf /backup/caddy_certs_${Date}.tar.gz -C /source .

# 4. Cleanup old backups
Get-ChildItem -Path $BackupDir -File |
    Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$RetentionDays) } |
    Remove-Item -Force

Write-Host "[$Date] Backup completed: $BackupDir"
```

## 3. Автоматизация бэкапов

### Linux (cron)

```bash
# Ежечасный бэкап базы данных
0 * * * * /home/echoadmin/echo-infrastructure/backup.sh

# Ежедневный полный бэкап в 03:00
0 3 * * * /home/echoadmin/echo-infrastructure/backup.sh
```

### Windows (Задача планировщика)

1. Откройте Планировщик заданий (Task Scheduler)
2. Создайте простую задачу
3. Триггер: Ежедневно в 03:00
4. Действие: Запустить `powershell.exe -ExecutionPolicy Bypass -File C:\path\to\backup.ps1`

### Docker-вариант (через отдельный контейнер)

```yaml
# Добавить в docker-compose.yml
  backup:
    image: alpine:3.19
    container_name: echo-backup
    restart: "no"
    volumes:
      - ./backup.sh:/backup.sh:ro
      - caddy_data:/caddy_data:ro
      - ./backups:/backups:rw
    command: ["sh", "-c", "apk add --no-cache sqlite && /backup.sh"]
```

## 4. Восстановление из бэкапа

### Восстановление SQLite

```bash
# Остановить сервер
docker compose down

# Скопировать бэкап обратно
docker cp backup_echo_db_20240101_030000.db echo-backend:/tmp/echo_restore.db

# Восстановить
docker exec echo-backend sqlite3 /tmp/echo_restore.db ".restore /app/data/echo.db"

# Запустить сервер
docker compose up -d
```

### Восстановление конфигураций

```bash
# Распаковать архив конфигураций
tar -xzf configs_20240101_030000.tar.gz

# Заменить файлы
cp docker-compose.yml ./docker-compose.yml
cp .env ./ .env
cp caddy/Caddyfile ./caddy/Caddyfile
cp coturn/turnserver.conf ./coturn/turnserver.conf
```

## 5. Хранение бэкапов

| Место | Преимущества | Недостатки |
|-------|--------------|------------|
| Локальный диск (VPS) | Быстро, бесплатно | Риск потери при сбое диска |
| Внешнее хранилище (S3, Yandex Object Storage) | Отказоустойчивость | Платно, требует настройки |
| Домашний NAS | Контроль над данными | Требует отдельного оборудования |
| Другий VPS/сервер | Географическая избыточность | Дополнительные затраты |

### Рекомендация

Для 10-20 участников:
- Локальные бэкапы на VPS (последние 7 дней)
- Еженедельная копия во внешнее хранилище (последние 30 дней)
- Ежемесячная полная копия (последние 12 месяцев)

## 6. Проверка целостности бэкапов

```bash
# Еженедельно проверяйте бэкап
sqlite3 backup_echo_db_*.db "PRAGMA integrity_check;"
# Должен вернуть "ok"
```

## 7. RPO и RTO

| Метрика | Значение | Описание |
|---------|----------|----------|
| RPO (Recovery Point Objective) | 1 час | Максимально допустимая потеря данных |
| RTO (Recovery Time Objective) | 30 мин | Время восстановления после сбоя |
