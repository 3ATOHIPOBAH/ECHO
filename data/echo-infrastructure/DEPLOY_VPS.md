# Инструкция перехода ECHO на VPS

## Рекомендуемые провайдеры VPS

| Провайдер | Расположение | Цена (примерно) | Особенности |
|-----------|-------------|-----------------|-------------|
| Hetzner | Германия, Финляндия, США | от €4.50/месяц | Хорошее соотношение цена/качество |
| DigitalOcean | Мировой | от $4/месяц | Простой интерфейс, много дата-центров |
| Yandex Cloud | Россия | от 300 руб/месяц | Поддержка на русском, локальные дата-центры |
| Selectel | Россия | от 200 руб/месяц | Российский провайдер |
| Vultr | Мировой | от $2.50/месяц | Много локаций |

## Характеристики VPS для 10-20 участников

| Компонент | Минимально | Рекомендуется |
|-----------|------------|---------------|
| CPU | 2 vCPU | 4 vCPU |
| RAM | 4 GB | 8 GB |
| SSD | 50 GB NVMe | 100 GB NVMe |
| Канал | 100 Mbit/s | 1 Gbit/s |
| IP | 1 белый IPv4 | 1 белый IPv4 + IPv6 |
| ОС | Ubuntu 22.04 LTS / Debian 12 | Ubuntu 22.04 LTS |

## Шаг 1: Заказ и настройка VPS

1. Зарегистрируйтесь у провайдера
2. Создайте VPS с Ubuntu 22.04 LTS
3. Запишите IP адрес, пароль root, SSH ключ

## Шаг 2: Первичная настройка сервера

```bash
# Подключение по SSH
ssh root@your_vps_ip

# Создание пользователя с правами sudo
adduser echoadmin
usermod -aG sudo echoadmin

# Копирование SSH ключа (с вашего компьютера)
ssh-copy-id echoadmin@your_vps_ip

# Отключение входа по паролю для root
nano /etc/ssh/sshd_config
# PermitRootLogin no
# PasswordAuthentication no

systemctl restart sshd
```

## Шаг 3: Настройка фаервола (UFW)

```bash
# Установка UFW
apt update && apt install -y ufw

# Политика по умолчанию
ufw default deny incoming
ufw default allow outgoing

# Разрешить SSH (только с вашего IP, опционально)
ufw allow 22/tcp

# Разрешить HTTP/HTTPS
ufw allow 80/tcp
ufw allow 443/tcp

# Разрешить COTURN
ufw allow 3478/tcp
ufw allow 3478/udp
ufw allow 5349/tcp
ufw allow 5349/udp
ufw allow 49152:49200/udp

# Активировать фаервол
ufw enable

# Проверка
ufw status verbose
```

## Шаг 4: Установка Docker и Docker Compose

```bash
# Установка Docker
curl -fsSL https://get.docker.com -o get-docker.sh
sh get-docker.sh

# Добавление пользователя в группу docker
usermod -aG docker echoadmin

# Установка Docker Compose плагина (включено в Docker Engine)
# Проверка
docker --version
docker compose version

# Перелогин для применения прав группы docker
# Или: newgrp docker
```

## Шаг 5: Развёртывание ECHO на VPS

```bash
# Переключиться на пользователя echoadmin
su - echoadmin

# Клонирование репозитория
git clone <your-repo>
cd echo-infrastructure

# Настройка переменных окружения
cp .env.example .env
nano .env

# Заполните:
# DOMAIN=echo.example.com (ваш домен)
# LE_EMAIL=admin@example.com
# Все секреты

# Запуск
docker compose up -d

# Проверка
docker compose ps
```

## Шаг 6: Настройка DNS

1. У вашего регистратора домена создайте A-запись:
   - `@` → IP вашего VPS
   - `*` → IP вашего VPS (для поддоменов)

2. Подождите распространения DNS (до 24 часов, обычно 15-60 минут)

3. Проверьте: `nslookup echo.example.com` или `dig echo.example.com`

## Шаг 7: Проверка HTTPS

Caddy автоматически запросит сертификат Let's Encrypt при первом запуске.

```bash
# Проверка логов Caddy
docker compose logs caddy

# Проверка сертификата в браузере
# https://echo.example.com/healthz
```

## Шаг 8: Настройка автозапуска

```bash
# Создание systemd сервиса для docker compose
sudo nano /etc/systemd/system/echo.service
```

```ini
[Unit]
Description=ECHO Infrastructure
Requires=docker.service
After=docker.service

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/home/echoadmin/echo-infrastructure
ExecStart=/usr/bin/docker compose up -d
ExecStop=/usr/bin/docker compose down
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable echo.service
sudo systemctl start echo.service
```

## Миграция с Windows на VPS

1. Остановите контейнеры на Windows: `docker compose down`
2. Сделайте бэкап SQLite: `docker cp echo-backend:/app/data/echo.db ./echo.db`
3. Перенесите `echo.db` на VPS: `scp echo.db echoadmin@vps_ip:/home/echoadmin/echo-infrastructure/`
4. Скопируйте `.env` и конфигурационные файлы
5. На VPS запустите: `docker compose up -d`
6. Проверьте работу всех сервисов

## Ограничения и соображения

| Фактор | Рекомендация |
|--------|--------------|
| Резервное копирование | Настройте автоматическое копирование бэкапов во внешнее хранилище |
| Мониторинг | Установите мониторинг ресурсов VPS (CPU, RAM, диск) |
| Обновления ОС | Настройте unattended-upgrades для патчей безопасности |
| SSL сертификаты | Caddy automatisches продление (проверяйте каждые 3 месяца) |
