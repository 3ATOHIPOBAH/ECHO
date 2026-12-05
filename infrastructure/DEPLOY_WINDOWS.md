# ECHO — Развёртывание на домашнем Windows сервере (Этап 2)

> **Статус:** Готово к развёртыванию  
> **Целевая среда:** Windows 10/11 Pro/Enterprise с Docker Desktop + WSL2  
> **Время:** 1–2 часа

---

## 📋 Содержание

1. [Предварительные требования](#1-предварительные-требования)
2. [Шаг 1: Установка Docker Desktop с WSL2](#2-шаг-1-установка-docker-desktop-с-wsl2)
3. [Шаг 2: Подготовка домена и DDNS](#3-шаг-2-подготовка домена-и-ddns)
4. [Шаг 3: Клонирование репозитория и настройка .env](#4-шаг-3-клонирование-репозитория-и-настройка-env)
5. [Шаг 4: Проброс портов на роутере](#5-шаг-4-проброс-портов-на-роутере)
6. [Шаг 5: Запуск сервисов](#6-шаг-5-запуск-сервисов)
7. [Шаг 6: Проверка работоспособности](#7-шаг-6-проверка-работоспособности)
8. [Устранение неполадок](#8-устранение-неполадок)

---

## 1. Предварительные требования

| Компонент | Требование |
|-----------|------------|
| ОС | Windows 10/11 Pro, Enterprise или Education (для WSL2) |
| Оперативная память | 8+ GB RAM |
| Диск | 50+ GB свободного места |
| Процессор | 4+ ядер (рекомендуется) |
| Интернет | Публичный IP или возможность DDNS, канал 100+ Mbit/s |

---

## 2. Шаг 1: Установка Docker Desktop с WSL2

### 2.1 Включите WSL2

Откройте PowerShell от имени администратора и выполните:

```powershell
dism.exe /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart
dism.exe /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart
```

Перезагрузите компьютер.

Установите WSL2 ядро: https://aka.ms/wsl2kernel

Затем установите дистрибутив Ubuntu из Microsoft Store.

### 2.2 Установите Docker Desktop

1. Скачайте Docker Desktop для Windows: https://www.docker.com/products/docker-desktop/
2. Установите с настройкой **WSL2 backend** (по умолчанию)
3. После установки перезагрузите компьютер
4. Запустите Docker Desktop и дождитесь статуса "Docker running"

Проверьте установку:
```powershell
docker --version
docker compose version
```

---

## 3. Шаг 2: Подготовка домена и DDNS

ECHO требует доменное имя для HTTPS сертификатов Let's Encrypt.

### Вариант А: Купленный домен (рекомендуется)

Купите домен у любого регистратора и настройте A-запись на IP вашего домашнего сервера.

### Вариант Б: Бесплатный DDNS (DuckDNS, No-IP)

1. Зарегистрируйтесь на https://www.duckdns.org/
2. Создайте домен, например: `echo-home.duckdns.org`
3. Установите DuckDNS клиент на Windows или настройте обновление через роутер

**Пример:** `DOMAIN=echo-home.duckdns.org`

---

## 4. Шаг 3: Клонирование репозитория и настройка .env

### 4.1 Клонируйте репозиторий

```powershell
git clone https://github.com/ВАШ_АККАУНТ/ECHO.git
cd ECHO/infrastructure
```

### 4.2 Настройте переменные окружения

```powershell
cp .env.example .env
```

Откройте `.env` в любом текстовом редакторе (Notepad, VS Code) и заполните:

```env
DOMAIN=echo-home.duckdns.org
LE_EMAIL=ваша-почта@example.com

LIVEKIT_API_KEY=ваш_ключ_32_символа
LIVEKIT_API_SECRET=ваш_секрет_32_символов

TURN_REALM=echo-home.duckdns.org
TURN_SECRET=ваш_turn_секрет_32_символа

ECHO_JWT_SECRET=ваш_jwt_секрет_32_символа

REDIS_PASSWORD=ваш_redis_пароль_32_символов
```

**Генерация секретов** (PowerShell):
```powershell
# Генерирует случайную строку 32 символа
-join ((48..57) + (65..90) + (97..122) | Get-Random -Count 32 | ForEach-Object { [char]$_ })
```

**Важно:** `TURN_REALM` должен совпадать с `DOMAIN`.

---

## 5. Шаг 4: Проброс портов на роутере

Войдите в веб-интерфейс вашего роутера (обычно `192.168.1.1` или `192.168.0.1`) и настройте проброс портов:

| Внешний порт | Внутренний порт | Протокол | Назначение |
|--------------|-----------------|----------|------------|
| 80 | 80 | TCP | HTTP → Caddy (редирект на HTTPS) |
| 443 | 443 | TCP | HTTPS → Caddy |
| 3478 | 3478 | UDP/TCP | TURN (coturn) |
| 5349 | 5349 | TCP | TURN over TLS (coturn) |
| 49152-65535 | 49152-65535 | UDP | TURN relay медиа-потоков |

Также настройте **статический IP** для вашего Windows компьютера в настройках роутера, чтобы проброс не сбивался.

---

## 6. Шаг 5: Запуск сервисов

```powershell
cd infrastructure

# Создайте папку для сертификатов (если не существует)
New-Item -ItemType Directory -Path certs -Force

# Запустите все сервисы
docker compose up -d
```

Проверьте статус контейнеров:
```powershell
docker compose ps
```

Все контейнеры должны быть в статусе `running`:
- `echo-caddy`
- `echo-livekit`
- `echo-turn`
- `echo-backend`
- `echo-redis`

---

## 7. Шаг 6: Проверка работоспособности

### 7.1 Проверка health endpoints

Откройте в браузере:

| URL | Ожидаемый результат |
|-----|---------------------|
| `https://echo-home.duckdns.org/healthz` | `{"status":"healthy","service":"echo-backend","version":"0.1.0"}` |
| `https://echo-home.duckdns.org/` | Caddy приветственная страница или редирект |

### 7.2 Проверка WebSocket

```powershell
# Установите wscat если нужно
npm install -g wscat

wscat -c wss://echo-home.duckdns.org/api/v1/ws/rooms/test-room/signal
```

Должно установиться соединение.

---

## 8. Устранение неполадок

### 8.1 Контейнер не запускается

```powershell
docker compose logs echo-backend
docker compose logs echo-caddy
docker compose logs echo-turn
```

### 8.2 Сертификат не выдан Let's Encrypt

Проверьте:
- Домен резолвится на ваш публичный IP
- Порты 80 и 443 открыты на роутере
- Файрвол Windows не блокирует подключения

### 8.3 WebRTC не подключается (TURN не работает)

Проверьте:
- Порты 3478, 5349, 49152-65535 открыты на роутере
- `TURN_REALM` совпадает с `DOMAIN` в `.env`
- Сертификаты в папке `certs/` существуют

### 8.4 Очистка и перезапуск

```powershell
docker compose down
docker compose up -d
```

---

## 🔄 Следующий шаг

После успешного развёртывания на домашнем сервере:
1. Протестируйте подключение клиентов через интернет
2. Пройдите к Этапу 3 — тестирование с 10-20 участниками
3. Затем Этап 4 — первый релиз (GitHub Releases, автообновление)

---