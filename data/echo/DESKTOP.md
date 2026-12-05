# ECHO — Десктоп-клиент: Tauri 2 для Windows (v2.0)

> **Статус:** Согласовано  
> **Версия:** 2.0  
> **Платформа:** Windows 10/11 (64-bit)  
> **Стек:** Tauri 2, Rust, React 18, TypeScript, Tailwind CSS, WebView2, SQLite, LiveKit Client SDK

---

## 1. Общее описание

Клиент ECHO — десктопное приложение для Windows, построенное на **Tauri 2**. Оно обеспечивает голосовую связь в комнатах по коду, демонстрацию экрана, модерацию и уведомления. Клиент подключается к сигнальному серверу (Rust/Axum) через WebSocket для бизнес-логики и к LiveKit SFU через WebRTC для медиапотоков.

---

## 2. Архитектура приложения

```
Пользователь
    ↓
React UI (Vite dev / Production build)
    ↓  IPC (invoke / listen)
Tauri Core (Rust)
    ↓  Функциональные команды
SQLite / Файловая система / Сеть / WebView2 API
    ↓
ОС Windows (трей, уведомления, устройства ввода/вывода)
```

| Слой | Технологии | Ответственность |
|------|-----------|-----------------|
| **Core** | Rust + `tauri` crate | Бизнес-логика, системный доступ, безопасность, IPC, автообновление |
| **Frontend** | React 18+, TypeScript, Tailwind CSS, Vite | UI, пользовательский опыт, медиа-стек (WebRTC/LiveKit) |
| **Renderer** | WebView2 (Edge Chromium) | Отображение веб-интерфейса, изоляция процесса |
| **Хранилище** | SQLite, IndexedDB | Локальные настройки, кэш, логи, сообщения |
| **Медиа** | LiveKit Client SDK (JS), WebRTC | Звонки, видео, экран |

---

## 3. Структура проекта

```
echo-client/
├── src-tauri/                     # Rust бэкенд
│   ├── Cargo.toml                 # Зависимости Rust
│   ├── Cargo.lock
│   ├── build.rs                   # Сборка (опционально)
│   ├── src/
│   │   ├── main.rs                # Точка входа Tauri
│   │   ├── commands/              # IPC команды (модули)
│   │   │   ├── app.rs             # Управление приложением
│   │   │   ├── updater.rs         # Автообновление
│   │   │   ├── storage.rs         # SQLite, настройки, логи
│   │   │   ├── media.rs           # WebRTC/LiveKit управление
│   │   │   ├── permissions.rs     # Разрешения (микрофон, камера, экран)
│   │   │   ├── tray.rs            # Системный трей
│   │   │   └── notifications.rs   # Уведомления Windows
│   │   ├── events/                # События Tauri → Frontend
│   │   ├── state/                 # Shared state (Arc<Mutex<...>>)
│   │   ├── capabilities/          # Capabilities JSON (разрешения)
│   │   └── error.rs               # Единая обработка ошибок
│   └── capabilities/              # Capabilities конфиги
│       ├── default.capabilities.json
│       ├── media.capabilities.json
│       └── updater.capabilities.json
├── src/                           # React фронтенд
│   ├── main.tsx                   # Точка входа React
│   ├── App.tsx
│   ├── vite-env.d.ts
│   ├── components/                # UI компоненты
│   │   ├── layout/                # Shell, Sidebar, Header
│   │   ├── calls/                 # Звонки, медиа- controls
│   │   ├── settings/              # Настройки
│   │   └── common/                # Кнопки, инпуты, модалки
│   ├── hooks/                     # Кастомные хуки
│   │   ├── useTauri.ts            # Обёртка над invoke/listen
│   │   ├── useUpdater.ts          # Проверка обновлений
│   │   ├── useMedia.ts            # WebRTC/LiveKit
│   │   └── useStorage.ts          # Локальное хранилище
│   ├── services/                  # Сервисный слой
│   │   ├── ipc.ts                 # Типизированные IPC вызовы
│   │   ├── livekit.ts             # LiveKit клиент
│   │   ├── storage.ts             # SQLite обёртка
│   │   └── updater.ts             # Логика автообновления
│   ├── stores/                    # Zustand / Redux состояние
│   ├── types/                     # TypeScript типы (shared с Rust через serde)
│   ├── styles/                    # Tailwind, глобальные стили
│   └── assets/                    # Иконки, изображения
├── tests/                         # E2E, интеграционные тесты
├── dist/                          # Сборка фронтенда (Vite)
├── tauri.conf.json                # Конфигурация Tauri
├── package.json                   # Node зависимости
├── vite.config.ts                 # Конфиг Vite
├── tailwind.config.js             # Tailwind конфиг
├── tsconfig.json                  # TypeScript конфиг
└── .github/
    └── workflows/
        └── release.yml            # CI/CD для GitHub Releases
```

### Пример `tauri.conf.json`

```json
{
  "$schema": "https://schemas.tauri.app/v2/tauri-config.schema.json",
  "productName": "ECHO",
  "version": "1.0.0",
  "identifier": "com.echo.client",
  "build": {
    "frontendDist": "../dist",
    "devUrl": "http://localhost:5173",
    "beforeBuildCommand": "npm run build",
    "beforeDevCommand": "npm run dev"
  },
  "package": {
    "productName": "ECHO",
    "version": "1.0.0"
  },
  "app": {
    "windows": [
      {
        "title": "ECHO",
        "width": 1200,
        "height": 800,
        "resizable": true,
        "fullscreen": false,
        "decorations": false,
        "transparent": true,
        "alwaysOnTop": false,
        "minimizable": true,
        "maximizable": true,
        "closable": true,
        "skipTaskbar": false,
        "focus": true,
        "center": true
      }
    ],
    "security": {
      "csp": "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: ws: wss: http: https:;",
      "capabilities": [
        "capabilities/default.capabilities.json"
      ]
    }
  },
  "tauri": {
    "allowlist": {
      "all": false,
      "window": {
        "all": true,
        "startDragging": true
      },
      "tray": {
        "all": true,
        "showIcon": true,
        "setIcon": true,
        "setMenu": true
      },
      "notification": {
        "all": true
      },
      "shell": {
        "open": true,
        "execute": false,
        "sidecar": false,
        "scope": []
      },
      "dialog": {
        "all": true
      },
      "fs": {
        "readFile": true,
        "writeFile": true,
        "readDir": true,
        "createDir": true,
        "removeDir": true,
        "removeFile": true,
        "renameFile": true,
        "copyFile": true,
        "scope": [
          {
            "path": "$APPDATA/echo/*",
            "recursive": true
          }
        ]
      },
      "path": {
        "all": true
      },
      "updater": {
        "all": false,
        "check": true,
        "download": true,
        "install": true
      }
    },
    "updater": {
      "active": true,
      "endpoints": [
        "https://api.github.com/repos/echo-project/echo-client/releases/latest"
      ],
      "timeout": 0,
      "pubkey": "base64-encoded-public-key",
      "windows": {
        "installerArgs": [
          "/quiet",
          "/norestart"
        ]
      }
    },
    "bundle": {
      "active": true,
      "targets": "msi",
      "identifier": "com.echo.client",
      "icon": [
        "icons/32x32.png",
        "icons/128x128.png",
        "icons/128x128@2x.png",
        "icons/icon.icns",
        "icons/icon.ico"
      ],
      "resources": [],
      "externalBin": [],
      "copyright": "© ECHO Team",
      "category": "Communication",
      "shortDescription": "ECHO Desktop Client",
      "longDescription": "Secure communication desktop client built with Tauri 2",
      "debounce": false,
      "windows": {
        "certificateThumbprint": "",
        "digestAlgorithm": "sha256",
        "timestampUrl": "http://timestamp.digicert.com"
      }
    }
  }
}
```

---

## 4. Окно приложения: Frameless + Трей + Уведомления

### Frameless окно

- `decorations: false` — убираем стандартную рамку Windows
- Кастомная заголовокная панель на React/Tailwind
- Кнопки: свернуть, развернуть, закрыть (через `window` IPC команды)
- Перетаскивание окна: `window.startDragging()` через Tauri

### Системный трей

- Иконка в трее Windows (`tray` API)
- Контекстное меню: "Открыть", "Настройки", "Выход"
- Клик по иконке — показать/скрыть окно
- Minimize to tray вместо полного закрытия

### Уведомления Windows

- `notification` API Tauri
- Push-уведомления о входящих звонках, сообщениях, обновлениях
- Действия в уведомлениях (например, "Принять звонок")

---

## 5. IPC команды и события

### Команды (Frontend → Rust)

| Команда | Описание | Параметры | Возврат |
|---------|----------|-----------|---------|
| `app.get_version` | Версия приложения | — | `{ version: String }` |
| `app.minimize_window` | Свернуть окно | — | `Result<(), String>` |
| `app.maximize_window` | Развернуть окно | — | `Result<(), String>` |
| `app.close_window` | Закрыть окно | — | `Result<(), String>` |
| `app.toggle_always_on_top` | Поверх всех окон | `boolean` | `Result<(), String>` |
| `storage.get_settings` | Получить настройки | — | `Settings` |
| `storage.save_settings` | Сохранить настройки | `Settings` | `Result<(), String>` |
| `storage.get_logs` | Получить логи | `limit?: number` | `LogEntry[]` |
| `media.init_call` | Инициализация звонка | `CallConfig` | `CallSession` |
| `media.join_room` | Подключение к LiveKit комнате | `roomUrl, token` | `Result<RoomState, String>` |
| `media.leave_room` | Выход из комнаты | `roomId` | `Result<(), String>` |
| `media.toggle_microphone` | Вкл/выкл микрофон | `boolean` | `Result<(), String>` |
| `media.toggle_camera` | Вкл/выкл камеру | `boolean` | `Result<(), String>` |
| `media.share_screen` | Трансляция экрана | `displayId?` | `Result<StreamId, String>` |
| `updater.check_for_updates` | Проверить обновления | — | `UpdateInfo \| null` |
| `updater.download_update` | Скачать обновление | `url` | `ProgressEvent` |
| `updater.install_update` | Установить обновление | `path` | `Result<(), String>` |
| `tray.show` | Показать иконку трея | — | `Result<(), String>` |
| `tray.hide` | Скрыть иконку трея | — | `Result<(), String>` |

### События (Rust → Frontend)

| Событие | Описание | Полезная нагрузка |
|---------|----------|-------------------|
| `app:ready` | Приложение готово | `AppInfo` |
| `app:window-focus` | Фокус окна | `boolean` |
| `media:call-state-changed` | Изменение состояния звонка | `CallState` |
| `media:participant-joined` | Участник присоединился | `Participant` |
| `media:participant-left` | Участник покинул | `ParticipantId` |
| `media:track-muted` | Трек отключён | `{ trackType, muted }` |
| `updater:update-available` | Доступно обновление | `UpdateInfo` |
| `updater:download-progress` | Прогресс скачивания | `{ percent, downloaded, total }` |
| `updater:update-downloaded` | Обновление скачано | `filePath` |
| `notification:received` | Новое уведомление | `NotificationPayload` |
| `tray:click` | Клик по трею | `TrayClickEvent` |
| `system:media-key` | Нажатие медиа-кнопки | `MediaKeyType` |

---

## 6. Схема автообновления (Updater)

### Поток обновления

```
1. При запуске приложения → проверка версии
2. Tauri Updater опрашивает GitHub Releases API:
   GET https://api.github.com/repos/{owner}/{repo}/releases/latest
3. Сравнивается semver версия текущего релиза с latest
4. Если версия новее:
   - Событие `updater:update-available` → Frontend показывает уведомление
   - Пользователь может скачать и установить
5. Скачивание .msi/.exe инсталлятора через Tauri Updater
6. Проверка подписи (Ed25519 pubkey из tauri.conf.json)
7. Запуск инсталлятора с аргументами /quiet /norestart
8. Приложение перезапускается
```

### Требования к подписи обновлений

- Генерируется пара ключей Ed25519 через `cargo tauri signer generate`
- Публичный ключ прописывается в `tauri.conf.json` → `tauri.updater.pubkey`
- Приватный ключ подписывает релизные артефакты в CI/CD
- Tauri Updater проверяет подпись перед установкой

### GitHub Releases как источник

- Репозиторий: `echo-project/echo-client`
- Релизы с тегами (например, `v1.0.1`)
- Артефакты: `ECHO-1.0.1-x64-en-US.msi`, `ECHO-1.0.1-x64-en-US.exe`
- API endpoint: `https://api.github.com/repos/echo-project/echo-client/releases/latest`

### Пример реализации команды `updater.check_for_updates`

```rust
use tauri::Updater;

#[tauri::command]
async fn check_for_updates(app: tauri::AppHandle) -> Result<Option<UpdateInfo>, String> {
    let updater = app.updater_builder().build()?;
    let update_info = updater.check().await.map_err(|e| e.to_string())?;
    Ok(update_info.map(|info| UpdateInfo {
        version: info.version.to_string(),
        date: info.date.map(|d| d.to_rfc3339()),
        body: info.body,
        url: info.url,
    }))
}
```

---

## 7. Code Signing для Windows

### Сертификат

| Тип | Назначение |
|-----|-----------|
| EV Code Signing Certificate | Рекомендуется для мгновенного доверия SmartScreen |
| OV Code Signing Certificate | Базовый уровень доверия |
| Самоподписанный | Только для разработки/тестирования |

### Процесс подписи

1. **Сертификат** от Доверенного Удостоверяющего Центра (DigiCert, Sectigo, GlobalSign)
2. **Формат**: PFX/PKCS#12 с приватным ключом
3. **Инструменты**: `signtool.exe` (Windows SDK), `osslsigncode` (альтернатива)
4. **Подписываемые файлы**: `ECHO.exe`, `ECHO.msi`, `.dll` зависимости

### Пример команды подписи (MSI)

```cmd
signtool sign /f certificate.pfx /p <password> /tr http://timestamp.digicert.com /td sha256 /fd sha256 ECHO-x64.msi
```

### SmartScreen

- Неподписанные или подписанные неизвестным сертификатом приложения блокируются Windows SmartScreen
- EV-сертификат даёт немедленную репутацию
- Репутация накапливается со временем (количество установок)

### Требования в `tauri.conf.json`

```json
"windows": {
  "certificateThumbprint": "ABC123...",
  "digestAlgorithm": "sha256",
  "timestampUrl": "http://timestamp.digicert.com"
}
```

---

## 8. Интеграция с медиа-стеком (WebRTC / LiveKit)

### Архитектура медиа

```
React Frontend
    ↓
LiveKit Client SDK (JavaScript/TypeScript)
    ↓  WebRTC over WebSocket
LiveKit Server (SFU)
    ↓
Удалённые участники
```

### WebView2 и WebRTC

- **WebView2** поддерживает WebRTC (getUserMedia, RTCPeerConnection) нативно
- Нет необходимости в нативных Rust модулях для базового WebRTC
- Для продвинутых функций (кодирование, аппаратное ускорение) можно использовать Tauri sidecar

### LiveKit интеграция

```typescript
// services/livekit.ts
import { createRoom, LocalParticipant, RemoteParticipant } from 'livekit-client'

export async function connectToRoom(url: string, token: string) {
  const room = createRoom({
    adaptiveStream: true,
    dynacast: true,
  })
 
  room.on('participantConnected', (participant) => {
    // обработка подключения участника
  })
 
  await room.connect(url, token)
  return room
}
```

### Разрешения медиа-устройств

| Устройство | Capability | Tauri API |
|------------|-----------|-----------|
| Микрофон | `media.capabilities.json` | `window.navigator.mediaDevices.getUserMedia({ audio: true })` |
| Камера | `media.capabilities.json` | `window.navigator.mediaDevices.getUserMedia({ video: true })` |
| Экран | `media.capabilities.json` | `window.navigator.mediaDevices.getDisplayMedia()` |

### `media.capabilities.json`

```json
{
  "identifier": "media-capability",
  "description": "Разрешение на доступ к медиа-устройствам",
  "capabilities": [
    "media-core::get-user-media",
    "media-core::get-display-media"
  ]
}
```

---

## 9. Локальное хранилище (SQLite)

### SQLite на клиенте

- **Библиотека**: `rusqlite` (Rust) или `better-sqlite3` (через sidecar)
- **Расположение**: `%APPDATA%/ECHO/data.db`
- **Шифрование**: SQLCipher (опционально, для чувствительных данных)

### Схема базы данных

```sql
CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    content TEXT,
    message_type TEXT DEFAULT 'text',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    status TEXT DEFAULT 'sent'
);

CREATE TABLE IF NOT EXISTS call_logs (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    start_time DATETIME NOT NULL,
    end_time DATETIME,
    duration INTEGER,
    participants TEXT
);

CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    level TEXT NOT NULL,
    message TEXT NOT NULL,
    module TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### Хранение настроений и кэша

- Настройки приложения: ключ-значение в SQLite
- Кэш аватаров, медиа: файловая система в `%APPDATA%/ECHO/cache/`
- Логи: ротация по размеру (например, 10 MB), хранение 30 дней

---

## 10. Модель безопасности

### Capabilities (Tauri 2)

Tauri 2 использует capabilities для детального контроля доступа:

```
capabilities/
├── default.capabilities.json   # Базовые разрешения (чтение настроек, UI)
├── media.capabilities.json     # Микрофон, камера, экран
├── updater.capabilities.json   # Проверка и установка обновлений
└── storage.capabilities.json   # SQLite, файловая система
```

### Пример `default.capabilities.json`

```json
{
  "identifier": "default-capability",
  "description": "Базовые возможности приложения ECHO",
  "capabilities": [
    "window::all",
    "dialog::all",
    "path::all",
    "fs::read-file",
    "fs::read-dir",
    "notification::all"
  ]
}
```

### Безопасность WebView2

- **CSP (Content Security Policy)**: строгая политика в `tauri.conf.json`
- **Изоляция**: WebView2 процесс изолирован от основного процесса Tauri
- **Нет `eval` в продакшене**: отключить `unsafe-eval` в CSP
- **Исходный код**: не открыт для инъекций (все через IPC)

### Разрешения Windows

| Разрешение | Когда запрашивается | Как |
|-----------|-------------------|-----|
| Микрофон | При первом звонке | `getUserMedia` + системное диалоговое окно Windows |
| Камера | При видеозвонке | `getUserMedia` + системное диалоговое окно Windows |
| Экран | При共享 экрана | `getDisplayMedia` |
| Уведомления | При запуске | `Notification.requestPermission()` |

---

## 11. Процесс сборки под Windows

### Предварительные требования

| Инструмент | Версия | Назначение |
|------------|--------|-----------|
| Rust | 1.75+ | Компиляция бэкенда |
| Node.js | 18+ | Фронтенд сборка |
| Visual Studio Build Tools | 2022 | MSVC компилятор |
| Windows SDK | 10.0.19041+ | signtool, заголовки |
| WebView2 Runtime | Последняя | Runtime для приложения |

### Команда сборки

```bash
# Development
npm run tauri dev

# Production build
cargo tauri build

# Сборка только MSI
cargo tauri build --targets msi

# Сборка только EXE (NSIS)
cargo tauri build --targets nsis
```

### CI/CD (GitHub Actions)

```yaml
# .github/workflows/release.yml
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
        run: cargo install tauri-cli --version 1.6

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

### Целевые архитектуры

- **x64 (AMD64)** — основная цель для Windows
- **x86 (IA32)** — опционально, для старых систем
- **ARM64** — для устройств на Snapdragon (опционально)

---

## 12. Установщик (.msi или .exe)

### Варианты

| Тип | Преимущества | Недостатки |
|-----|-------------|-----------|
| **MSI** | Стандарт Windows, групповые политики, чистое удаление | Сложнее кастомизация UI |
| **EXE (NSIS)** | Гибкий UI, проще создание | Требует дополнительной настройки |

### Рекомендация для ECHO

Использовать **MSI** как основной формат (поддержка корпоративного развёртывания, групповые политики, чистая деинсталляция), с возможностью EXE для индивидуальных пользователей.

### Параметры установки

- Установка для всех пользователей или только текущего
- Ярлык на рабочем столе и в меню Пуск
- Ассоциация файлов (если необходимо)
- Запуск при входе в Windows (опционально)
- Silent install: `msiexec /i ECHO.msi /quiet /norestart`

---

## 13. Ограничения и соображения

### Технические ограничения Tauri 2

1. **WebView2 обязателен на Windows** — нет встроенного варианта без системного WebView2
2. **Не все Node.js API доступны** — только через IPC или sidecar
3. **Инициализация WebView2 требует времени** — экран загрузки при старте
4. **Размер приложения** — ок. 600 КБ ядра + фронтенд + зависимости (итого 30-80 МБ)
5. **Обновления требуют перезапуска** — MSI инсталлятор заменяет файлы приложения

### Ограничения WebRTC в WebView2

1. **Не все кодеки доступны** — зависит от системы и WebView2 версии
2. **Ограничения на共享 экрана** — требует разрешения пользователя каждый раз
3. **Производительность на старых системах** — WebView2 basé на Edge может быть тяжеловесным

### Ограничения автообновления

1. **Требуется интернет** — проверка обновлений нуждается в доступе к GitHub API
2. **Подпись обновлений** — без подписи обновления могут быть заблокированы SmartScreen
3. **GitHub rate limits** — 60 запросов/час для неаутентифицированных запросов к API

---

## 14. Источники и ссылки

| Ресурс | URL | Описание |
|--------|-----|----------|
| Tauri 2 Documentation | https://tauri.app/v2/ | Официальная документация Tauri 2 |
| Tauri Updater Guide | https://tauri.app/v2/guides/building/updater/ | Настройка автообновления |
| Tauri Code Signing | https://tauri.app/v2/guides/building/signing/ | Подпись приложений |
| Tauri Capabilities | https://tauri.app/v2/guides/security/capabilities/ | Система разрешений |
| Tauri Security | https://tauri.app/v2/guides/security/ | Модель безопасности |
| WebView2 Documentation | https://learn.microsoft.com/en-us/microsoft-edge/webview2/ | WebView2 для Windows |
| LiveKit Documentation | https://docs.livekit.io/ | Интеграция LiveKit |
| GitHub Releases API | https://docs.github.com/en/rest/releases | API для автообновлений |
| Windows Code Signing | https://learn.microsoft.com/en-us/windows/win32/seccrypto/code-signing | Подпись кода Windows |

---

## 15. Итоговое резюме

Клиент ECHO на Tauri 2 для Windows должен представлять собой:

1. **Безопасное приложение** с capabilities-моделью, строгой CSP и изоляцией WebView2
2. **Современный UI** на React + Tailwind с frameless окном и треем
3. **Медиа-функциональность** через LiveKit/WebRTC с запросом разрешений на микрофон/камеру/экран
4. **Автообновление** через GitHub Releases с Ed25519 подписью
5. **Локальное хранилище** SQLite для настроек, сообщений и логов
6. **Корпоративная готовность** — MSI установщик, code signing с EV-сертификатом, поддержка SmartScreen
7. **Сборка под Windows x64** с MSVC, CI/CD через GitHub Actions

Эта архитектура обеспечивает баланс между производительностью, безопасностью и удобством разработки, используя сильные стороны Tauri 2 и веб-технологий.