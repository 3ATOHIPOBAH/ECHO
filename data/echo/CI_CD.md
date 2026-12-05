# ECHO — CI/CD, Версионирование и Релизы (v2.0)

> **Статус:** Согласовано  
> **Версия:** 2.0  
> **Целевые среды:** GitHub Actions, GitHub Releases, GitHub Pages

---

## 1. Общее описание

CI/CD пайплайн ECHO обеспечивает автоматическую проверку кода, тестирование, сборку Windows релиза (.exe/.msi), публикацию на GitHub Releases, обновление GitHub Pages и автообновление клиента Tauri через подписанные обновления.

**Важно:** GitHub Actions используется только для CI/CD (временные раннеры), **не** как постоянный хостинг голосового сервера.

---

## 2. Матрица workflow

| Workflow | Тригфер | Окружение | Основные задачи |
|----------|---------|-----------|-----------------|
| `ci-rust.yml` | push, PR на `main` | Ubuntu latest | clippy, fmt --check, cargo test, cargo build --release |
| `ci-typescript.yml` | push, PR на `main` | Ubuntu latest | pnpm install, tsc --noEmit, eslint, pnpm build |
| `ci-tests.yml` | push, PR на `main` | Ubuntu latest | unit tests, e2e tests (headless) |
| `release-windows.yml` | push теги `v*` | Windows latest | Tauri build Windows (.exe + .msi), SHA256 checksums, upload artifacts |
| `release-publish.yml` | release published | Ubuntu latest | generate changelog, upload checksums, release notes, trigger Pages |
| `pages.yml` | push на `main` (docs) | Ubuntu latest | MkDocs build, deploy to GitHub Pages |
| `versioning.yml` | workflow_dispatch | Ubuntu latest | bump version, create tag, create release draft |

---

## 3. Подробная конфигурация workflow

### 3.1 ci-rust.yml — Проверка Rust

```yaml
name: CI Rust

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        rust: ['1.75', 'stable']
    steps:
      - uses: actions/checkout@v4

      - name: Setup Rust
        uses: dtolnay/rust-toolchain@master
        with:
          toolchain: ${{ matrix.rust }}
          components: clippy, rustfmt

      - name: Cache dependencies
        uses: Swatinem/rust-cache@v2

      - name: Run clippy
        working-directory: backend
        run: cargo clippy --all-targets -- -D warnings

      - name: Check formatting
        working-directory: backend
        run: cargo fmt --check

      - name: Run tests
        working-directory: backend
        run: cargo test --all-targets

      - name: Build release
        working-directory: backend
        run: cargo build --release
```

### 3.2 ci-typescript.yml — Проверка TypeScript

```yaml
name: CI TypeScript

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'pnpm'

      - name: Install pnpm
        run: corepack enable && corepack prepare pnpm@latest --activate

      - name: Install dependencies
        run: pnpm install --frozen-lockfile

      - name: Type check
        run: pnpm exec tsc --noEmit

      - name: Lint
        run: pnpm exec eslint .

      - name: Build frontend
        run: pnpm run build
```

### 3.3 ci-tests.yml — Интеграционные тесты

```yaml
name: CI Tests

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  e2e:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Rust and Node
        uses: actions/setup-node@v4
        with:
          node-version: '20'

      - name: Install dependencies
        run: |
          pnpm install --frozen-lockfile
          cd backend && cargo fetch

      - name: Run unit tests
        run: |
          pnpm run test:unit
          cd backend && cargo test --all-targets

      - name: Run e2e tests (headless)
        run: pnpm run test:e2e
```

---

## 4. Сборка Windows релиза (release-windows.yml)

Полный пример уже приведён в `GITHUB_INFRASTRUCTURE.md`. Ключевые моменты:

1. **Windows runner** — `windows-latest` для сборки под Windows
2. **Tauri CLI** — установка через `cargo install tauri-cli`
3. **Code signing** — приватный ключ из GitHub Secrets `TAURI_SIGNING_PRIVATE_KEY`
4. **Артефакты:** `.exe`, `.msi`, `SHA256SUMS.txt`
5. **Загрузка:** `actions/upload-release-asset@v1`

### Артефакты релиза

| Файл | Описание | MIME-тип |
|------|----------|----------|
| `ECHO-v1.0.0-windows-x64.exe` | NSIS установщик | application/vnd.microsoft.portable-executable |
| `ECHO-v1.0.0-windows-x64.msi` | MSI установщик | application/octet-stream |
| `ECHO-v1.0.0-SHA256SUMS.txt` | Контрольные суммы | text/plain |

---

## 5. Публикация релиза (release-publish.yml)

```yaml
name: Release Publish

on:
  release:
    types: [published]

jobs:
  publish:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Generate changelog
        id: changelog
        uses: github-forks/action-generate-release-notes@v1
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}

      - name: Update release notes
        run: |
          # Обновить описание релиза с changelog
          echo "${{ steps.changelog.outputs.release_notes }}" > release_notes.md

      - name: Trigger Pages update
        run: |
          gh workflow run pages.yml --ref main
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

---

## 6. Версионирование и changelog

### Semantic Versioning (SemVer)

```
MAJOR.MINOR.PATCH
```

| Компонент | Когда увеличивать | Пример |
|-----------|------------------|--------|
| MAJOR | Несовместимые изменения API, breaking changes | 1.0.0 → 2.0.0 |
| MINOR | Новые функции, обратно совместимые | 1.0.0 → 1.1.0 |
| PATCH | Исправления ошибок, обратно совместимые | 1.0.0 → 1.0.1 |

### Conventional Commits

```
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

**Типы:**
- `feat` — новая функция
- `fix` — исправление ошибки
- `docs` — документация
- `style` — форматирование, отсутствие точек с запятой и т.д.
- `refactor` — рефакторинг кода
- `perf` — улучшение производительности
- `test` — добавление тестов
- `build` — изменения в системе сборки или внешних зависимостях
- `ci` — изменения в CI конфигурации
- `chore` — другие изменения, не изменяющие исходный код или тесты
- `revert` — откат коммита

**Пример:**
```
feat(rooms): add room code validation
fix(auth): handle expired JWT token
docs(api): update rooms endpoint documentation
```

### Автогенерация changelog

Используйте `github-forks/action-generate-release-notes` или `conventional-changelog` acción для автоматической генерации из conventional commits.

---

## 7. GitHub Secrets

| Секрет | Назначение | Как получить |
|--------|------------|--------------|
| `TAURI_SIGNING_PRIVATE_KEY` | Приватный ключ для подписи автообновления Tauri | `tauri signature generate-key` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Пароль от приватного ключа | При генерации ключа |
| `GITHUB_TOKEN` | Автоматически提供 GitHub | GitHub Actions встроенный |

### Добавление секретов

1. Repository Settings → Secrets and variables → Actions
2. New repository secret
3. Ввести имя и значение
4. Never commit secrets to repository (добавить в `.gitignore`)

---

## 8. Автообновление Tauri

### Конфигурация `tauri.conf.json`

```json
{
  "tauri": {
    "updater": {
      "active": true,
      "endpoints": [
        "https://api.github.com/repos/OWNER/ECHO/releases/latest"
      ],
      "dialog": true,
      "pubkey": "YOUR_PUBLIC_KEY_HERE",
      "windows": {
        "installerArgs": [
          "/quiet",
          "/norestart"
        ]
      }
    }
  }
}
```

### Генерация ключей подписи

```bash
# Установка tauri CLI
cargo install tauri-cli

# Генерация ключей
tauri signature generate-key
```

Результат:
- Приватный ключ → хранится в GitHub Secrets (`TAURI_SIGNING_PRIVATE_KEY`)
- Публичный ключ → в `tauri.conf.json` (pubkey) и в репозитории (только публичная часть)

### Проверка подписи

1. Tauri приложение загружает информацию о релизе из GitHub API
2. Скачивает обновление (.msi или .exe)
3. Проверяет подпись с помощью публичного ключа
4. Если подпись валидная — предлагает установку

---

## 9. GitHub Pages деплой

### `.github/workflows/pages.yml`

```yaml
name: Deploy GitHub Pages

on:
  push:
    branches: ['main']
    paths: ['docs/**', '.github/workflows/pages.yml']

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: false

jobs:
  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Setup Python
        uses: actions/setup-python@v5
        with:
          python-version: "3.x"

      - name: Install MkDocs
        run: pip install mkdocs mkdocs-material mkdocs-minify-plugin

      - name: Build MkDocs site
        run: mkdocs build --clean --strict

      - uses: actions/upload-pages-artifact@v3
        with:
          path: 'site/'

      - uses: actions/deploy-pages@v4
        id: deployment
```

### Настройка в репозитории

Settings → Pages → Build and deployment → Source: GitHub Actions

Сайт будет доступен по адресу: `https://<username>.github.io/ECHO/`

---

## 10. Защита веток (main)

```
Settings → Branches → Branch protection rules → Add rule
```

**Настройки:**
- [x] Require a pull request before merging
- [x] Require approvals: 1
- [x] Dismiss stale pull request approvals when new commits are pushed
- [x] Require review from Code Owners
- [x] Require status checks to pass before merging
  - `ci-rust` / clippy, test, fmt
  - `ci-typescript` / tsc, eslint
  - `ci-tests` / unit, e2e
- [x] Require branches to be up to date before merging
- [x] Require conversation resolution before merging

### PATTERN: `main`

---

## 11. Процесс релиза ( end-to-end )

```
1. Разработчик создаёт ветку feature/xxx из main
2. Вносит изменения с conventional commits
3. Создаёт PR → main
4. CI.run: clippy, test, fmt, tsc, eslint, unit tests
5. Code review (1+ approval)
6. Merge → main (версия не меняется)
7.>Maintainer создаёт Release (тег v* или workflow_dispatch)
8. release-windows.yml: сборка .exe/.msi + SHA256
9. release-publish.yml: публикация Release + changelog
10. Tauri автообновление доступно для пользователей
11. pages.yml: обновление документации на GitHub Pages
```

---

## 12. Ограничения GitHub Actions

| Ограничение | Значение | Решение |
|-------------|----------|---------|
| Временные раннеры | GitHub-hosted раннеры уничтожаются после джобы | Кеширование через `actions/cache`, `Swatinem/rust-cache` |
| Время выполнения | 6 часов на джобу (public repos) | Разбивать на более мелкие джобы |
| Размер артефактов | 2 GiB на файл в Releases | Разбивать large assets или использовать Git LFS |
| Наビル время Windows | ~30-60 минут на Tauriビル | Кеширование зависимостей Rust и Node |
| Стоимость minutes | 2000 минут/месяц бесплатно (public) | Оптимизация матрицы сборок |
| Нет постоянного сервера | Нельзя запускать долгие процессы | Использовать только для CI/CD, не для хостинга |

---

## 13. Матрица сборок

Пример матрицы для `release-windows.yml`:

```yaml
strategy:
  matrix:
    rust: ['1.70', '1.75', 'stable']
    node: ['18', '20']
    exclude:
      - rust: '1.70'
        node: '20'  # несовместимая комбинация, если таковая есть
    fail-fast: false
```

---

## 14. Контрольные суммы (SHA256)

После сборки Windows релиза генерируются контрольные суммы для каждого артефакта:

```
SHA256 (ECHO-v1.0.0-windows-x64.exe) = a1b2c3d4...
SHA256 (ECHO-v1.0.0-windows-x64.msi) = e5f6g7h8...
```

Эти суммы загружаются как отдельный артефакт `SHA256SUMS.txt` и публикуются на странице скачивания веб-сайта.

---

## 15. Источники и ссылки

| Тема | Источник | Ссылка |
|------|----------|--------|
| GitHub Actions Events | GitHub Docs | https://docs.github.com/en/actions/using-workflows/events-that-trigger-workflows |
| GitHub Pages Publishing | GitHub Docs | https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site |
| GitHub Releases | GitHub Docs | https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases |
| Branch Protection | GitHub Docs | https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches |
| Rust in GitHub Actions | GitHub Docs | https://docs.github.com/en/actions/automating-builds-and-tests/building-and-testing-rust |
| Tauri CI/CD | Tauri Docs | https://tauri.app/v2/guides/building/cicd/ |
| Tauri Auto-updater | Tauri Docs | https://tauri.app/v2/guides/building/autoupdater/ |
| Conventional Commits | conventionalcommits.org | https://www.conventionalcommits.org/ |
| Semantic Versioning | semver.org | https://semver.org/ |

---

## 16. Чек-лист внедрения CI/CD

- [ ] Создать все workflow файлы (.github/workflows/)
- [ ] Настроить GitHub Secrets (TAURI_SIGNING_PRIVATE_KEY, пароль)
- [ ] Настроить защиту ветки main
- [ ] Сгенерировать ключи подписи Tauri
- [ ] Добавить публичный ключ в tauri.conf.json
- [ ] Настроить GitHub Pages источник
- [ ] Создать первый релиз и протестировать автообновление
- [ ] Настроить автогенерацию changelog
- [ ] Протестировать сборку .exe и .msi на Windows runner
- [ ] Проверить SHA256 контрольные суммы

---

## 17. Резюме

CI/CD пайплайн ECHO обеспечивает полный цикл от коммита до публикации релиза: проверка Rust и TypeScript, тестирование, сборка Windows (.exe/.msi через Tauri), публикация на GitHub Releases с SHA256 контрольными суммами, автообновление клиента через подписанные обновления и деплой документации на GitHub Pages. Все секреты хранятся в GitHub Secrets. GitHub Actions используется только для CI/CD, не как постоянный сервер.