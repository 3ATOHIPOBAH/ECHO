# Инструкция развёртывания ECHO на Windows (Docker Desktop)

## Предварительные требования

| Компонент | Минимальная версия |
|-----------|-------------------|
| Windows 10/11 | Pro, Enterprise, или Education (WSL2) |
| Docker Desktop | 4.25+ |
| WSL2 | Включён |
| Память | 8 GB RAM (рекомендуется 16 GB) |
| Диск | 50 GB свободного места |
| Домен | Зарегистрированный домен с DDNS |

## Шаг 1: Установка Docker Desktop

1. Скачайте Docker Desktop: https://www.docker.com/products/docker-desktop/
2. Установите с компонентом **WSL 2 backend**
3. После установки перезагрузите компьютер
4. Проверьте установку:
   ```powershell
   docker --version
   docker compose version
   ```

## Шаг 2: Подготовка DDNS и домена

Для домашнего развёртывания нужен стабильный домен, указывающий на ваш домашний IP.

### Вариант A: Бесплатный DDNS (DuckDNS, No-IP)

1. Зарегистрируйтесь на https://www.duckdns.org/
2. Создайте домен: `echo.duckdns.org`
3. Установите DuckDNS клиент на Windows или настройте роутер для автоматического обновления

### Вариант B: Платный домен + DDNS

1. Купите домен (например, `echo.example.com`)
2. Настройте A-запись, указывающую на ваш публичный IP
3. Настройте роутер для автоматического обновления DDNS при изменении IP

## Шаг 3: Проброс портов на роутере

В интерфейсе вашего роутера (обычно 192.168.1.1 или 192.168.0.1) настройте **Port Forwarding**:

| Внешний порт | Внутренний IP | Внутренний порт | Протокол | Устройство |
|--------------|---------------|-----------------|----------|------------|
| 80 | IP вашего ПК | 80 | TCP | Windows + Docker |
| 443 | IP вашего ПК | 443 | TCP | Windows + Docker |
| 3478 | IP вашего ПК | 3478 | UDP/TCP | Windows + Docker |
| 5349 | IP вашего ПК | 5349 | UDP/TCP | Windows + Docker |
| 49152-49200 | IP вашего ПК | 49152-49200 | UDP | Windows + Docker |

> ⚠️ Убедитесь, что ваш ПК имеет статический локальный IP (настройте в DHCP роутера или в сетевых параметрах Windows).

## Шаг 4: Клонирование и настройка проекта

```powershell
# Клонируйте репозиторий
git clone <your-repo>
cd echo-infrastructure

# Скопируйте пример переменных окружения
Copy-Item .env.example .env

# Отредактируйте .env (заполните все секреты)
notepad .env
```

### Заполнение .env

```env
DOMAIN=echo.duckdns.org
LE_EMAIL=your-email@example.com
LIVEKIT_API_KEY=your_32_char_key
LIVEKIT_API_SECRET=your_32_char_secret
TURN_REALM=echo.livekit
TURN_USERNAME=echo
TURN_SECRET=your_32_char_turn_secret
TURN_CLI_PASSWORD=your_32_char_cli_password
CORS_ALLOWED_ORIGINS=https://echo.duckdns.org
```

### Генерация секретов

```powershell
# PowerShell - генерация случайных секретов
[System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes(32) | ForEach-Object { $_.ToString("X2") } -join ''
```

Или используйте OpenSSL (если установлен Git Bash):
```bash
openssl rand -base64 32
```

## Шаг 5: Запуск контейнеров

```powershell
# Из папки echo-infrastructure
docker compose up -d

# Проверка статуса
docker compose ps

# Просмотр логов
docker compose logs -f
```

## Шаг 6: Проверка работы

1. Откройте браузер: `https://echo.duckdns.org/healthz`
   - Должен ответить `ok` с кодом 200
2. Проверьте сертификат HTTPS (должен быть выдан Let's Encrypt)
3. Проверьте TURN: используйте `curl` или специализированные инструменты для проверки порта 3478

## Шаг 7: Автозапуск при загрузке Windows

1. В Docker Desktop настройте **Settings → General → Start Docker Desktop when you log in**
2. Для автозапуска контейнеров создайте задачу в Планировщике заданий Windows:
   - Триггер: При входе в систему
   - Действие: `docker compose -C "C:\path\to\echo-infrastructure" up -d`

## Ограничения домашнего развёртывания

| Ограничение | Описание | Решение |
|-------------|----------|---------|
| Динамический IP | IP может меняться | DDNS + автоматическое обновление |
| CGNAT | Некоторые провайдеры не дают белый IP | IPv6, туннели (Cloudflare Tunnel), или переход на VPS |
| Пропускная способность | Домашний канал ограничен | Оптимизация кодеков, ограничение количества участников |
| Электропитание | Отключение света = остановка сервера | ИБП (UPS) |
| Белый IP | Может блокироваться провайдером | Проверьте условия вашего тарифа |

## Рекомендуемое количество участников (домашний сервер)

| Участников | CPU | RAM | Канал |
|------------|-----|-----|-------|
| 1-5 | 2 ядра | 4 GB | 50 Mbit/s |
| 5-10 | 4 ядра | 8 GB | 100 Mbit/s |
| 10-20 | 6+ ядер | 16 GB | 200+ Mbit/s |
