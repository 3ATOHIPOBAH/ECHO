# План обновления сервера ECHO

## 1. Стратегия обновлений

| Компонент | Частота | Метод | Даунтайм |
|-----------|---------|-------|----------|
| ОС Ubuntu/Debian | Еженедельно | unattended-upgrades | Нет (кроме перезагрузки ядра) |
| Docker образы | Еженедельно | docker compose pull + up | Минимальный (rolling) |
| Приложение (Rust backend) | По необходимости | Пересборка образа | Минимальный |
| Сертификаты Let's Encrypt | Автоматически | Caddy | Нет |
| COTURN конфиг | По необходимости | Рестарт контейнера | 5-10 сек |

## 2. Еженедельная процедура обновления

```bash
#!/bin/bash
# /home/echoadmin/scripts/update.sh
set -euo pipefail

cd /home/echoadmin/echo-infrastructure

echo "[$(date)] Starting update process..."

# 1. Создание бэкапа перед обновлением
./backup.sh

# 2. Pull новых образов
echo "Pulling new images..."
docker compose pull

# 3. Проверка изменений
echo "Checking for changes..."
docker compose config --quiet

# 4. Обновление с минимальным даунтаймом
echo "Updating containers..."
docker compose up -d --remove-orphans

# 5. Удаление старых образов
echo "Cleaning up old images..."
docker image prune -f

# 6. Проверка здоровья
echo "Waiting for services to be healthy..."
sleep 30
docker compose ps

# 7. Проверка	endpoints
curl -sf https://echo.example.com/healthz || echo "WARNING: Health check failed"

echo "[$(date)] Update completed."
```

### PowerShell вариант (Windows)

```powershell
# C:\scripts\update.ps1
Set-Location "C:\path\to\echo-infrastructure"

Write-Host "[$(Get-Date)] Starting update..."

# Backup
& ./backup.ps1

# Pull images
Write-Host "Pulling new images..."
docker compose pull

# Update
Write-Host "Updating containers..."
docker compose up -d --remove-orphans

# Cleanup
Write-Host "Cleaning up..."
docker image prune -f

# Health check
Start-Sleep -Seconds 30
docker compose ps

$health = Invoke-WebRequest -Uri "https://echo.example.com/healthz" -UseBasicParsing -ErrorAction SilentlyContinue
if ($health.StatusCode -eq 200) {
    Write-Host "Health check passed"
} else {
    Write-Warning "Health check failed"
}

Write-Host "[$(Get-Date)] Update completed."
```

## 3. Минимальный даунтайм (rolling update)

Docker Compose по умолчанию делает rolling update:
1. Останавливает старый контейнер
2. Запускает новый
3. Вこの間 сервер недоступен на время старта (обычно 5-15 сек)

### Для нулевого даунтайма (требует 2+ экземпляров):

```yaml
# LiveKit с replicas (требует внешний балансировщик)
livekit-server:
  deploy:
    replicas: 2
    update_config:
      parallelism: 1
      delay: 10s
      failure_action: pause
    restart_policy:
      condition: on-failure
```

Для 10-20 участников один экземпляр достаточен, даунтайм 5-15 сек приемлем.

## 4. Обновление ОС (Ubuntu/Debian)

```bash
# Настройка автоматических обновлений безопасности
apt install -y unattended-upgrades

# Редактирование конфигурации
nano /etc/apt/apt.conf.d/50unattended-upgrades
```

```conf
// /etc/apt/apt.conf.d/50unattended-upgrades
Unattended-Upgrade::Allowed-Origins {
    "${distro_id}:${distro_codename}-security";
    "${distro_id}:${distro_codename}-updates";
};
Unattended-Upgrade::Automatic-Reboot "false";
Unattended-Upgrade::Automatic-Reboot-Time "02:00";
```

```bash
# Включить
dpkg-reconfigure -plow unattended-upgrades

# Проверить
unattended-upgrade --dry-run --debug
```

## 5. Откат обновления (rollback)

```bash
# Сохранение текущих образов перед обновлением
docker compose images

# При возникновении проблем:
docker compose down
docker compose up -d --build  # с предыдущей версией в docker-compose.yml

# Или откат на конкретный тег:
# Изменить image в docker-compose.yml на предыдущий тег
# docker compose pull
# docker compose up -d
```

## 6. Чеклист после обновления

```
[ ] Все контейнеры запущены (docker compose ps)
[ ] Health check проходит (https://domain.com/healthz)
[ ] TURN сервер доступен (проверка порта 3478)
[ ] API отвечает (https://domain.com/api/health)
[ ] Логи без ошибок (docker compose logs)
[ ] Бэкап создан перед обновлением
[ ] Пользователи могут подключаться к комнатам
```

## 7. Экстренное обновление (патч безопасности)

При критической уязвимости:
1. Немедленно создать бэкап
2. Применить патч
3. Перезапустить только затронутый сервис
4. Проверить работу
5. Задокументировать инцидент
