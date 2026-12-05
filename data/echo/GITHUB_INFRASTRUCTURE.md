# ECHO — GitHub Инфраструктура: Репозиторий, Releases, Pages (v2.0)

> **Статус:** Согласовано  
> **Версия:** 2.0  
> **Цель:** Детальное проектирование инфраструктуры GitHub для ECHO: репозиторий, GitHub Pages, Releases, Actions

---

## 1. Структура репозитория

```
ECHO/
├── .github/
│   ├── workflows/
│   │   ├── ci-rust.yml           # Проверка Rust (clippy, test, fmt)
│   │   ├── ci-typescript.yml     # Проверка TypeScript (tsc, eslint)
│   │   ├── ci-tests.yml          # Общие тесты
│   │   ├── release-windows.yml   # Сборка Windows релиза (.exe/.msi через Tauri)
│   │   ├── release-publish.yml   # Публикация Releases, SHA256, changelog
│   │   ├── pages.yml             # Обновление GitHub Pages
│   │   └── versioning.yml        # Версионирование и changelog
│   ├── ISSUE_TEMPLATE/
│   │   ├── bug_report.md
│   │   ├── feature_request.md
│   │   └── security_report.md
│   ├── PULL_REQUEST_TEMPLATE.md
│   └── CODEOWNERS
├── src-tauri/                    # Rust исходники (Tauri backend клиента)
│   ├── src/
│   ├── Cargo.toml
│   ├── Cargo.lock
│   ├── tauri.conf.json
│   ├── build.rs
│   └── certificates/             # Ключи подписи автообновления (только публичный ключ)
│       └── public-key.pem
├── backend/                      # Rust сигнальный сервер
│   ├── src/
│   ├── Cargo.toml
│   ├── Cargo.lock
│   ├── migrations/
│   ├── .env.example
│   └── docker/
│       ├── Dockerfile
│       └── docker-compose.yml
├── src/                          # TypeScript исходники (frontend клиента)
│   ├── components/
│   ├── pages/
│   ├── services/
│   ├── utils/
│   ├── App.tsx
│   ├── main.tsx
│   └── vite.config.ts
├── docs/                         # Документация (источник для GitHub Pages)
│   ├── index.md
│   ├── download.md
│   ├── user/
│   ├── admin/
│   ├── dev/
│   ├── changelog.md
│   ├── contacts.md
│   └── assets/
│       ├── images/
│       └── downloads/
├── website/                      # Статический сайт (MkDocs конфиг)
│   ├── mkdocs.yml
│   └── requirements.txt
├── tests/                        # Интеграционные тесты
│   ├── e2e/
│   └── unit/
├── infrastructure/               # DevOps конфиги
│   ├── docker-compose.yml
│   ├── Caddyfile
│   ├── coturn/
│   └── .env.example
├── CODEOWNERS
├── CONTRIBUTING.md
├── LICENSE
├── README.md
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
└── .gitignore
```

### .gitignore (основные записи)

```
# OS
.DS_Store
Thumbs.db

# Node
node_modules/
dist/
build/
*.log
npm-debug.log*

# Rust
target/
Cargo.lock

# Tauri
src-tauri/target/
src-tauri/gen/
*.rs.bak

# Environment
.env
.env.local
.env.production.local

# IDE
.idea/
.vscode/
*.swp
*.swo

# Certificates (только публичный ключ в репозитории)
src-tauri/certificates/*.pem
!src-tauri/certificates/public-key.pem

# macOS
__MACOSX/

# Windows
*.exe
*.msi
```

---

## 2. Список GitHub Actions workflows

| Workflow | Триггер | Основные шаги |
|----------|---------|---------------|
| `ci-rust.yml` | `push`, `pull_request` на `main` | checkout → setup Rust → clippy → fmt --check → cargo test → cargo build --release |
| `ci-typescript.yml` | `push`, `pull_request` на `main` | checkout → setup Node → pnpm install → tsc --noEmit → eslint . → pnpm build |
| `ci-tests.yml` | `push`, `pull_request` на `main` | checkout → setup Rust + Node → unit tests → e2e tests (headless) |
| `release-windows.yml` | `push` на теги `v*` | checkout → setup Rust + Node → Tauri build Windows → .exe + .msi → SHA256 → upload artifacts |
| `release-publish.yml` | `release` published | generate changelog → upload checksums → create release notes → trigger Pages update |
| `pages.yml` | `push` на `main` (для docs) | checkout → build docs → upload-pages-artifact → deploy-pages |
| `versioning.yml` | `workflow_dispatch` | bump version → create tag → create release draft → conventional commits check |

---

## 3. Пример ключевого workflow: Сборка Windows релиза

### `.github/workflows/release-windows.yml`

```yaml
name: Release Windows

on:
  push:
    tags:
      - 'v*'

env:
  TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}
  TAURI_SIGNING_PRIVATE_KEY_PASSWORD: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}

jobs:
  build-windows:
    runs-on: windows-latest
    permissions:
      contents: write
      id-token: write

    strategy:
      matrix:
        rust: ['1.75', 'stable']
        node: ['20']

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Setup Rust
        uses: dtolnay/rust-toolchain@master
        with:
          toolchain: ${{ matrix.rust }}
          components: clippy, rustfmt

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: ${{ matrix.node }}
          cache: 'pnpm'

      - name: Install pnpm
        run: corepack enable && corepack prepare pnpm@latest --activate

      - name: Install frontend dependencies
        working-directory: .
        run: pnpm install --frozen-lockfile

      - name: Cache Rust dependencies
        uses: Swatinem/rust-cache@v2
        with:
          shared-key: "tauri-windows-${{ matrix.rust }}-${{ matrix.node }}"

      - name: Install Tauri CLI
        working-directory: src-tauri
        run: cargo install tauri-cli --version 2.x

      - name: Build Tauri app (Windows)
        working-directory: src-tauri
        env:
          TAURI_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}
          TAURI_PRIVATE_KEY_PASSWORD: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY_PASSWORD }}
        run: cargo tauri build

      - name: Generate SHA256 checksums
        shell: pwsh
        run: |
          Get-ChildItem -Path "src-tauri/target/release/bundle/msi/*.msi" | ForEach-Object {
            $hash = Get-FileHash -Path $_.FullName -Algorithm SHA256
            Write-Output "$($hash.Hash)  $($_.Name)"
          } | Out-File -FilePath "checksums-windows.txt"
          Get-ChildItem -Path "src-tauri/target/release/bundle/nsis/*.exe" | ForEach-Object {
            $hash = Get-FileHash -Path $_.FullName -Algorithm SHA256
            Write-Output "$($hash.Hash)  $($_.Name)"
          } | Out-File -FilePath "checksums-windows.txt" -Append

      - name: Upload .exe artifact
        uses: actions/upload-release-asset@v1
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          upload_url: ${{ github.event.release.upload_url }}
          asset_path: src-tauri/target/release/bundle/nsis/ECHO_setup_x64.exe
          asset_name: ECHO-${{ github.ref_name }}-windows-x64.exe
          asset_content_type: application/vnd.microsoft.portable-executable

      - name: Upload .msi artifact
        uses: actions/upload-release-asset@v1
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          upload_url: ${{ github.event.release.upload_url }}
          asset_path: src-tauri/target/release/bundle/msi/ECHO_setup_x64.msi
          asset_name: ECHO-${{ github.ref_name }}-windows-x64.msi
          asset_content_type: application/octet-stream

      - name: Upload checksums file
        uses: actions/upload-release-asset@v1
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          upload_url: ${{ github.event.release.upload_url }}
          asset_path: checksums-windows.txt
          asset_name: ECHO-${{ github.ref_name }}-SHA256SUMS.txt
          asset_content_type: text/plain
```

---

## 4. Схема версионирования и changelog

### Версионирование: Semantic Versioning (SemVer)

```
MAJOR.MINOR.PATCH
```

- **MAJOR** — несовместимые изменения API
- **MINOR** — новые функции обратно совместимые
- **PATCH** — исправления ошибок обратно совместимые

### Conventional Commits

```
<type>[optional scope]: <description>

[optional body]

[optional footer(s)]
```

Типы: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`

### Пример changelog (автогенерируемый)

```markdown
# Changelog

## [1.2.0] - 2024-01-15

### ✨ Features
- Add dark mode support (#123)
- Windows installer improvements (#124)

### 🐛 Bug Fixes
- Fix crash on startup on Windows 11 (#125)

### 🔧 Chores
- Update Tauri to v2.x (#126)
```

### Автогенерация changelog

Используйте `actions/github-script` или `conventional-changelog` acción для автоматической генерации из conventional commits.

---

## 5. Настройка GitHub Secrets

| Секрет | Назначение | Как получить |
|--------|------------|--------------|
| `TAURI_SIGNING_PRIVATE_KEY` | Приватный ключ для подписи автообновления Tauri | `tauri signature generate-key` |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Пароль от приватного ключа | При генерации ключа |
| `GITHUB_TOKEN` | Автоматически提供 GitHub (не настраивается вручную) | GitHub Actions встроенный |

### Добавление секретов

1. Repository Settings → Secrets and variables → Actions
2. New repository secret
3. Ввести имя и значение
4. Never commit secrets to repository (добавить в `.gitignore`)

---

## 6. GitHub Pages конфигурация

### Конфигурация в `.github/workflows/pages.yml`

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

      - name: Build documentation
        run: |
          # Если используется MkDocs
          pip install mkdocs mkdocs-material
          mkdocs build --clean --strict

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

## 7. Защита веток

### main branch protection rules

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

## 8. Процесс релиза

```
1. Разработчик создаёт ветку feature/xxx из main
2. Вносит изменения с conventional commits
3. Создаёт PR → main
4. CI.run: clippy, test, fmt, tsc, eslint, unit tests
5. Code review (1+ approval)
6. Merge → main (версия не меняется)
7.>Maintainer создаёт Release (workflow_dispatch или тег v*)
8. release-windows.yml: сборка .exe/.msi + SHA256
9. release-publish.yml: публикация Release + changelog
10. Tauri автообновление доступно для пользователей
11. pages.yml: обновление документации на GitHub Pages
```

---

## 9. Стратегия автообновления Tauri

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
      "pubkey": "YOUR_PUBLIC_KEY_HERE"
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
- Публичный ключ → в `tauri.conf.json` (pubkey) и в репозитории

### Проверка подписи

1. Tauri приложение загружает информацию о релизе из GitHub API
2. Скачивает обновление (.msi или .exe)
3. Проверяет подпись с помощью публичного ключа
4. Если подпись валидная — предлагает установку

---

## 10. Ограничения GitHub Actions

| Ограничение | Значение | Решение |
|-------------|----------|---------|
| Временные раннеры | GitHub-hosted раннеры уничтожаются после джобы | Кеширование через `actions/cache`, `Swatinem/rust-cache` |
| Время выполнения | 6 часов на джобу (public repos) | Разбивать на более мелкие джобы |
| Размер артефактов | 2 GiB на файл в Releases | Разбивать large assets или использовать Git LFS |
| Наビル время Windows | ~30-60 минут на Tauriビル | Кеширование зависимостей Rust и Node |
| Стоимость minutes | 2000 минут/месяц бесплатно (public) | Оптимизация матрицы сборок |
| Нет постоянного сервера | Нельзя запускать долгие процессы | Использовать только для CI/CD, не для хостинга |

---

## 11. Матрица сборок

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

## 12. Источники и ссылки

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

## 13. Чек-лист внедрения

- [ ] Создать репозиторий с предложенной структурой
- [ ] Настроить GitHub Secrets (TAURI_SIGNING_PRIVATE_KEY, пароль)
- [ ] Создать все workflow файлы
- [ ] Настроить защиту ветки main
- [ ] Сгенерировать ключи подписи Tauri
- [ ] Добавить публичный ключ в tauri.conf.json
- [ ] Настроить GitHub Pages источник
- [ ] Создать первый релиз и протестировать автообновление
- [ ] Настроить автогенерацию changelog

---

## 14. Резюме

GitHub инфраструктура ECHO включает репозиторий с исходным кодом, документацией и конфигурацией инфраструктуры; GitHub Actions для CI/CD (проверка Rust/TypeScript, тесты, сборка Windows релиза); GitHub Releases для распространения .exe/.msi с SHA256 контрольными суммами; GitHub Pages для статического сайта и документации. Все секреты хранятся в GitHub Secrets, не в репозитории. GitHub не используется как постоянный хостинг голосового сервера.