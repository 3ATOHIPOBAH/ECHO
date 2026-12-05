# ECHO — Веб-сайт и Документация на GitHub Pages (v2.0)

> **Статус:** Согласовано  
> **Версия:** 2.0  
> **Платформа:** GitHub Pages (статический хостинг, **не** голосовой сервер)

---

## 1. Общее описание

Веб-сайт проекта ECHO на GitHub Pages служит лендингом и порталом документации. Он содержит информацию о проекте, ссылки на скачивание клиента (.exe/.msi), инструкции по установке, документацию для пользователей, администраторов и разработчиков, а также changelog.

**Важно:** GitHub Pages не используется как хостинг голосового сервера. Сервер ECHO (TURN, сигнализация, медиа) разворачивается отдельно (VPS, домашний ПК, Docker).

---

## 2. Выбор статического генератора: MkDocs + Material for MkDocs

### Почему MkDocs (не Jekyll / не чистый HTML)

| Критерий | MkDocs | Jekyll | Чистый HTML |
|----------|--------|--------|-------------|
| Контент на Markdown | ✅ Да | ✅ Да | ❌ Нет |
| Встроенный поиск | ✅ (JavaScript-поиск) | ⚠️ Требуются плагины | ❌ Нет |
| Навигация из `mkdocs.yml` | ✅ Автоматически | ⚠️ Вручную / плагины | ❌ Вручную |
| Многоязычие | ✅ Плагины (mkdocs-material-i18n) | ⚠️ Плагины | ❌ Вручную |
| GitHub Actions интеграция | ✅ Прямая | ✅ Прямая | ⚠️ Вручную |
| Сборка на Actions | ✅ Быстрая (Python) | ✅ (Ruby) | ❌ Не нужна |
| SEO / Open Graph | ✅ Плагины | ⚠️ Плагины | ❌ Вручную |
| WCAG-доступность | ✅ Materialテーマ готова | ⚠️ Зависит от темы | ❌ Вручную |

**Решение:** MkDocs + тема Material for MkDocs + GitHub Actions для автоматической сборки и деплоя.

---

## 3. Структура репозитория и сайта

```
echo-website/
├── .github/
│   └── workflows/
│       └── deploy.yml              # GitHub Actions: сборка + деплой
├── docs/                           # Исходники документации (Markdown)
│   ├── index.md                    # Главная страница
│   ├── download.md                 # Скачивание
│   ├── user/
│   │   ├── index.md                # Введение для пользователя
│   │   ├── join-room.md            # Вход в комнату
│   │   ├── create-room.md          # Создание комнаты
│   │   ├── moderation.md           # Модерация
│   │   ├── screen-demo.md          # Демо экрана
│   │   └── hotkeys.md              # Горячие клавиши
│   ├── admin/
│   │   ├── index.md                # Введение для администратора
│   │   ├── deploy-server.md        # Развёртывание сервера
│   │   ├── docker-compose.md       # Docker Compose
│   │   ├── turn-stun.md            # TURN/STUN
│   │   ├── https.md                # HTTPS / SSL
│   │   └── backups.md              # Бэкапы
│   ├── dev/
│   │   ├── index.md                # Введение для разработчика
│   │   ├── stack.md                # Технологический стек
│   │   ├── architecture.md         # Архитектура
│   │   ├── api.md                  # API справочник
│   │   └── contributing.md         # Как внести вклад
│   ├── changelog.md                # История изменений
│   ├── contacts.md                 # Контакты
│   └── assets/
│       ├── images/
│       │   ├── logo.svg
│       │   ├── screenshot-1.png
│       │   └── screenshot-2.png
│       └── downloads/              # (опционально) прямые ссылки на файлы
├── mkdocs.yml                      # Конфигурация MkDocs
├── requirements.txt                # Python зависимости
└── README.md
```

### Карта навигации (mkdocs.yml)

```yaml
nav:
  - Главная: index.md
  - Скачивание: download.md
  - Руководство пользователя:
    - Введение: user/index.md
    - Вход в комнату: user/join-room.md
    - Создание комнаты: user/create-room.md
    - Модерация: user/moderation.md
    - Демо экрана: user/screen-demo.md
    - Горячие клавиши: user/hotkeys.md
  - Руководство администратора:
    - Введение: admin/index.md
    - Развёртывание сервера: admin/deploy-server.md
    - Docker Compose: admin/docker-compose.md
    - TURN/STUN: admin/turn-stun.md
    - HTTPS: admin/https.md
    - Бэкапы: admin/backups.md
  - Руководство разработчика:
    - Введение: dev/index.md
    - Стек: dev/stack.md
    - Архитектура: dev/architecture.md
    - API: dev/api.md
    - Как внести вклад: dev/contributing.md
  - Changelog: changelog.md
  - Контакты: contacts.md
```

---

## 4. Конфигурация MkDocs

### `mkdocs.yml`

```yaml
site_name: ECHO Documentation
site_description: Документация проекта ECHO — голосовая связь для команд
site_author: ECHO Team
site_url: https://echo.example.com/
repo_url: https://github.com/echo-project/echo-website
repo_name: GitHub
copyright: Copyright &copy; 2026 ECHO Team

theme:
  name: material
  language: ru
  palette:
    - media: "(prefers-color-scheme: light)"
      scheme: default
      toggle:
        icon: material/brightness-7
        name: Переключить на тёмную тему
    - media: "(prefers-color-scheme: dark)"
      scheme: slate
      toggle:
        icon: material/brightness-4
        name: Переключить на светлую тему
  features:
    - navigation.tabs
    - navigation.sections
    - toc.integrate
    - search.suggest
    - search.highlight
    - content.code.annotate
    - content.tabs.link

plugins:
  - search
  - i18n:
      default_language: ru
      languages:
        ru: Russian
        en: English
  - minify:
      minify_html: true

markdown_extensions:
  - admonition
  - codehilite:
      guess_lang: false
  - toc:
      permalink: true
  - pymdownx.details
  - pymdownx.superfences

extra:
  social:
    - icon: fontawesome/brands/github
      link: https://github.com/echo-project
    - icon: fontawesome/brands/telegram
      link: https://t.me/echo_project
```

### `.github/workflows/deploy.yml`

```yaml
name: Deploy ECHO Docs to GitHub Pages

on:
  push:
    branches: [main]
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: false

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up Python
        uses: actions/setup-python@v5
        with:
          python-version: "3.x"

      - name: Install dependencies
        run: |
          pip install mkdocs mkdocs-material mkdocs-minify-plugin

      - name: Build MkDocs site
        run: mkdocs build --clean --strict

      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: site/

  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    needs: build
    runs-on: ubuntu-latest
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```

### `CNAME` (для кастомного домена)

```
echo.example.com
```

Файл кладётся в корень `docs/` или корень репозитория (в зависимости от источника публикации).

---

## 5. Контент-план страниц

### 5.1 Главная страница (`docs/index.md`)

- Заголовок: ECHO — голосовая связь для команд
- Слоган и краткое описание
- Возможности (карточки): комнаты, модерация, демо экрана, сквозное шифрование, кроссплатформенность
- Скриншоты приложения
- Кнопка «Скачать» → ссылка на последний релиз (.exe, .msi)
- Блок «Начать использовать» → ссылка на документацию

### 5.2 Страница скачивания (`docs/download.md`)

- Последняя версия (автоматически из GitHub Releases)
- Ссылки: `.exe`, `.msi`
- SHA256 контрольные суммы для каждого файла
- Инструкция установки Windows (пошагово, со скриншотами)
- Требования к системе

### 5.3 Руководство пользователя (`docs/user/`)

| Раздел | Описание |
|--------|----------|
| Введение | Обзор возможностей ECHO |
| Вход в комнату | Как подключиться к существующей комнате (код комнаты, имя пользователя) |
| Создание комнаты | Как создать свою комнату, настройки доступа |
| Модерация | Роли администратора комнаты, кик, мут, блокировка |
| Демо экрана | Трансляция экрана участникам |
| Горячие клавиши | Таблица сочетаний клавиш (Windows/macOS) |

### 5.4 Руководство администратора (`docs/admin/`)

| Раздел | Описание |
|--------|----------|
| Введение | Обзор администрирования сервера ECHO |
| Развёртывание сервера | Системные требования, установка |
| Docker Compose | Пример `docker-compose.yml`, переменные окружения |
| TURN/STUN | Настройка серверов для обхода NAT |
| HTTPS | SSL-сертификаты, Let's Encrypt, обратный прокси (Nginx/Traefik/Caddy) |
| Бэкапы | Резервное копирование базы данных и конфигурации |

### 5.5 Руководство разработчика (`docs/dev/`)

| Раздел | Описание |
|--------|----------|
| Введение | Обзор архитектуры и стека |
| Стек | Фронтенд, бэкенд, протоколы |
| Архитектура | Диаграмма компонентов, схема взаимодействия |
| API справочник | Эндпоинты, методы, форматы запросов/ответов |
| Как внести вклад | Процесс Pull Request, правила оформления кода, лицензия |

### 5.6 Changelog (`docs/changelog.md`)

- Версии, даты, список изменений (добавлено, исправлено, удалено)
- Ссылки на GitHub Releases

### 5.7 Контакты (`docs/contacts.md`)

- Email, GitHub Issues, Discord/Telegram, ссылки на соцсети

---

## 6. Интеграция с GitHub Releases

### Автоматическое получение последних версий

GitHub Pages — статический сайт, он не может выполнять серверный код. Поэтому ссылки на релизы и контрольные суммы добавляются двумя способами:

**Способ А: Ручной этап release (рекомендуется для старта)**
1. Создаётся GitHub Release с файлами `.exe`, `.msi`.
2. В `docs/download.md` вручную прописываются прямые ссылки:
   ```
   https://github.com/OWNER/REPO/releases/download/v1.0.0/ECHO-Setup.exe
   ```
3. SHA256 суммы вычисляются локально и прописываются в таблицу.

**Способ Б: GitHub Actions (автоматизация)**
1. При создании Release в репозитории срабатывает workflow `release.yml`.
2. Action вычисляет SHA256 для каждого ассета release.
3. Action обновляет файл `docs/download.md` (или генерирует JSON с данными).
4. Срабатывает workflow деплоя сайта (`deploy.yml`).
5. На странице скачивания подтягиваются актуальные ссылки и суммы.

Пример шага в Actions:
```yaml
- name: Get release info
  id: get_release
  uses: bruvdev/action-get-latest-release@v1
  with:
    repository: ${{ github.repository }}
    token: ${{ secrets.GITHUB_TOKEN }}
- name: Update download page
  run: |
    echo "${{ steps.get_release.outputs.url }}" > docs/latest-release.txt
```

---

## 7. SEO и мета-теги

### Реализация в MkDocs

- **site_description** в `mkdocs.yml` → `<meta name="description">`
- **Open Graph** — через плагин `mkdocs-material` (поддерживает `og:title`, `og:description`, `og:image`).
- **canonical URL** — `site_url` в конфиге.
- **sitemap.xml** — генерируется автоматически (плагин `mkdocs-sitemap`).
- **robots.txt** — через `mkdocs-redirects` или статический файл в `docs/`.

Пример добавления OG-изображения:
```yaml
extra:
  social:
    - icon: fontawesome/brands/github
      link: https://github.com/echo-project
    - icon: fontawesome/brands/telegram
      link: https://t.me/echo_project
```

---

## 8. Доступность (WCAG 2.1 AA)

| Требование | Реализация |
|------------|------------|
| Альтернативный текст изображений | `alt` у всех ``, подписи к скриншотам |
| Контрастность | Темы Material для MkDocs соответствуют AA |
| Навигация с клавиатуры | Семантические HTML-теги, фокус-стили |
| Заголовки h1–h6 | Иерархия заголовков в Markdown |
| Язык страницы | `lang="ru"` в HTML (через `language: ru`) |
| Формы и кнопки | Атрибуты `aria-label`, `aria-describedby` |
| Масштабирование | Адаптивный дизайн, нет фиксированных px |

---

## 9. Многоязычие (русский основной, английский опционально)

**Вариант А (простой):** отдельные папки `docs/ru/` и `docs/en/`, настройка через `mkdocs-material-i18n`.

**Вариант Б (рекомендуемый):** плагин `mkdocs-material-i18n` с переключателем языков в заголовке.

Структура с i18n:
```
docs/
  index.md          # RU по умолчанию
  en/
    index.md        # EN версия
```

Переключатель языка добавляется в `mkdocs.yml` через плагин i18n.

---

## 10. План наполнения контентом

| Этап | Задачи | Срок |
|------|--------|------|
| 1 | Инициализация репозитория, `mkdocs.yml`, базовая тема, Actions workflow | День 1 |
| 2 | Главная страница, страница скачивания (ручные ссылки) | День 2 |
| 3 | Руководство пользователя (5 разделов) | День 3-4 |
| 4 | Руководство администратора (6 разделов) | День 5-6 |
| 5 | Руководство разработчика, API, архитектура | День 7-8 |
| 6 | Changelog, контакты, SEO, OG-теги | День 9 |
| 7 | Тестирование WCAG, многоязычие (EN) | День 10 |
| 8 | Публикация на GitHub Pages, настройка кастомного домена | День 11 |

---

## 11. Ограничения GitHub Pages

1. **Не хостинг голосового сервера.** GitHub Pages раздаёт только статические файлы (HTML/CSS/JS). Сервер ECHO (TURN, сигнализация, медиа) должен разворачиваться отдельно (VPS, сервер, Docker).
2. **Лимиты:** 1 ГБ место репозитория, мягкий лимит bandwidth 100 ГБ/месяц.
3. **Нет серверного кода:** нельзя запускать PHP, Python, Node.js на стороне GitHub Pages.
4. **Бесплатный SSL:** предоставляется GitHub автоматически для `*.github.io` и кастомных доменов.
5. **Цена:** бесплатно для публичных репозиториев.

---

## 12. Источники и ссылки

| # | Ресурс | Ссылка |
|---|--------|--------|
| 1 | GitHub Pages — настройка источника публикации | https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site |
| 2 | GitHub Pages — кастомный домен | https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site |
| 3 | GitHub Pages — Actions деплой | https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-custom-github-actions-workflow-to-publish-your-site |
| 4 | MkDocs — конфигурация | https://www.mkdocs.org/user-guide/configuration/ |
| 5 | MkDocs — деплой на GitHub Pages | https://www.mkdocs.org/user-guide/deploying-your-docs/ |
| 6 | Material for MkDocs — тема и плагины | https://squidfunk.github.io/mkdocs-material/ |
| 7 | GitHub Releases API | https://docs.github.com/en/rest/releases |

---

## 13. Итоговая рекомендация

**Стек:** MkDocs + Material for MkDocs + GitHub Actions + GitHub Pages.  
**Языки:** русский (основной), английский (опционально через i18n).  
**Деплой:** автоматический при пуше в `main` через `actions/deploy-pages`.  
**Домен:** кастомный домен через DNS-записи + файл `CNAME`.  
**Скачивание:** ссылки на GitHub Releases с SHA256 суммами (ручное заполнение или Actions-автоматизация).  
**Важное уточнение:** сайт — только документация и лендинг; голосовой сервер ECHO не размещается на GitHub Pages.