# ECHO — UX/UI Дизайн голосового мессенджера для Windows (v2.0)

> **Статус:** Согласовано  
> **Версия:** 2.0  
> **Платформа:** Windows (Tauri 2 + React + Tailwind)

---

## 1. Персоны и сценарии использования

### Персона 1: Alex, 24 года — геймер и стример
- **Цель:** Быстро собрать друзей в комнату для совместной игры
- **Поведение:** Создаёт комнату за 2 клика, отправляет код друзьям, использует Push-to-Talk во время игры
- **Боли:** Долгий вход, сложность найти активную комнату, случайное включение микрофона

### Персона 2: Maria, 31 года — координатор удалённой команды
- **Цель:** Проводить еженедельные созвоны с демонстрацией экрана
- **Поведение:** Использует комнату по коду, демонстрирует презентацию, управляет правами участников
- **Боли:** Нет индикатора кто говорит, сложно замутить всех сразу, отсутствие модераторской панели

### Персона 3: Dmitry, 19 года — студент, участник communauté
- **Цель:** Общаться в тематических комнатах по интересам
- **Поведение:** Входит по коду из приглашения, читает список активных комнат, настраивает горячие клавиши
- **Боли:** Недоступность горячих клавиш, плохая читаемость интерфейса, нет скринридер-поддержки

### Сценарии

| # | Сценарий | Шаги |
|---|----------|------|
| S1 | **Вход в приложение** | Запуск → Приветственный экран → Вход/регистрация → Главный экран со списком комнат |
| S2 | **Создание комнаты** | Кнопка «Создать комнату» → Название → Приватная/публичная → Код доступа → Комната готова |
| S3 | **Вход по коду** | Кнопка «Войти по коду» → Ввод 6-значного кода → Подтверждение → Вход в комнату |
| S4 | **Голосовой чат** | Присоединение к комнате → Настройка микрофона → Разговор → Визуализация говорящего |
| S5 | **Демонстрация экрана** | Кнопка «Экран» → Выбор окна/экрана → Превью → Трансляция → Остановка |
| S6 | **Модерация** | Панель модератора → Список участников → Кик/Мут/Бан → Уведомление участнику |

---

## 2. Структура навигации

```
ECHO (окно приложения)
├── Sidebar (левая панель, фиксированная)
│   ├── Логотип ECHO
│   ├── Список комнат (активные/архивные)
│   ├── Кнопка "+ Создать комнату"
│   ├── Кнопка "Войти по коду"
│   └── Профиль пользователя (нижняя часть)
├── Main Content (центральная область)
│   ├── Приветственный экран (если нет активной комнаты)
│   ├── Список комнат с участниками
│   └── Активная комната (видео/голосовой чат)
├── Right Panel (правая панель, скрываемая)
│   ├── Участники комнаты
│   ├── Статусы микрофонов
│   ├── Индикатор говорящего
│   └── Кнопки управления (если модератор)
├── Bottom Control Bar (нижняя панель управления)
│   ├── Микрофон (вкл/выкл + Push-to-Talk)
│   ├── Наушники/динамик
│   ├── Демонстрация экрана
│   ├── Настройки
│   └── Выход из комнаты
└── Moderator Panel (overlay, только для модератора)
    ├── Список всех участников
    ├── Действия: Кик, Мут, Бан, права голоса
    └── Лог действий
```

---

## 3. Описание экранов

### 3.1 Приветственный экран / вход

- Логотип ECHO по центру верхней части
- Две основные кнопки: «Войти» и «Регистрация»
- Ссылка «Войти по коду комнаты» (альтернативный вход)
- Поле ввода кода (6 цифр, автофокус, автопереход между полями)
- Статус подключения к серверам (зеленый/красный индикатор)
- Версия приложения внизу

### 3.2 Список комнат (главный экран)

- Заголовок: «Мои комнаты»
- Поиск комнат по названию
- Список карточек комнат:
  - Название комнаты
  - Количество участников / 20 (макс.)
  - Статус: активна/пуста
  - Иконка блокировки (если приватная)
  - Время последней активности
- Кнопка «+ Создать комнату» плавающая или внизу списка
- Кнопка «Войти по коду» в шапке

### 3.3 Комната (основной экран общения)

**Левая часть (участники):**
- Аватары участников в сетке или списке
- Имя пользователя под аватаром
- Индикатор микрофона (вкл/выкл/блокировано модератором)
- Аудио-визуализация (кто говорит в данный момент)
- Статус подключения (зеленый/желтый/красныйポイント)

**Центральная часть (основное содержимое):**
- Если есть демонстрация экрана: превью экрана с возможностью развернуть
- Если нет экрана: пустое состояние с подсказкой «Присоединяйтесь к разговору»
- Кнопка управления демонстрацией (если пользователь транслирует)

**Правая часть (информационная панель):**
- Информация о комнате (название, код, создатель)
- Список участников с ролями
- Кнопки модерации (если пользователь модератор)

### 3.4 Панель модератора (overlay / правая панель)

- Заголовок: «Модераторская панель»
- Таблица участников:
  - Аватар + имя
  - Роль (участник / модератор / владелец)
  - Статус микрофона
  - Кнопки действий:
    - 🔇 Мут (временный/перманентный)
    - 👢 Кик из комнаты
    - 🚫 Бан (на указанное время или перманентно)
    - 🎤 Дать права слова
- Лог модераторских действий в реальном времени
- Кнопка «Закрыть панель»

### 3.5 Настройки

- Звук: входной/выходной устройство, громкость, тест микрофона
- Горячие клавиши: настройка Push-to-Talk, мут, démontrage экрана
- Видео: камера (если будет), разрешение экрана
- Уведомления: звуки входа/выхода, сообщения moderator
- Внешний вид: тёмная/светлая тема, масштаб интерфейса
- Аккаунт: профиль, аватар, выход

---

## 4. Дизайн-система

### 4.1 Цветовая палитра

| Название | HEX | Использование |
|----------|-----|---------------|
| **Primary** | #6C5CE7 | Акцентные элементы, активные кнопки |
| **Primary Hover** | #5B4BCC | Наведение на интерактивные элементы |
| **Background** | #0F1115 | Фон приложения (тёмная тема по умолчанию) |
| **Surface** | #1A1D23 | Карточки, панели, модальные окна |
| **Surface Elevated** | #252A33 | Поднятые элементы, выбранные комнаты |
| **Text Primary** | #FFFFFF | Основной текст |
| **Text Secondary** | #A0A4A8 | Вспомогательный текст, подписи |
| **Text Muted** | #6C7078 | Заглушки, неактивные элементы |
| **Success** | #00D084 | Подключение активно, микрофон включён |
| **Warning** | #FFAB00 | Предупреждения, плохое соединение |
| **Error** | #FF4757 | Ошибки, отключён микрофон, бан |
| **Border** | #2E333B | Границы карточек, полей ввода |
| **Focus Ring** | #6C5CE7 | Обводка фокуса для доступности |

**Светлая тема:**
- Background: #F8F9FA
- Surface: #FFFFFF
- Text Primary: #1A1D23

### 4.2 Типографика

| Элемент | Шрифт | Размер | Вес | Линейная высота |
|---------|-------|--------|-----|-----------------|
| Заголовок H1 | Inter / Roboto | 24px | 600 | 1.2 |
| Заголовок H2 | Inter / Roboto | 20px | 600 | 1.3 |
| Заголовок H3 | Inter / Roboto | 16px | 600 | 1.4 |
| Основной текст | Inter / Roboto | 14px | 400 | 1.5 |
| Мелкий текст | Inter / Roboto | 12px | 400 | 1.4 |
| Подписи | Inter / Roboto | 11px | 400 | 1.3 |
| Моноширинный (коды) | JetBrains Mono | 12px | 500 | 1.4 |

**WCAG 1.4.8:** Увеличение текста до 200% без потери функциональности

### 4.3 Иконки

- Набор: Lucide React или Heroicons (outline + filled состояния)
- Размеры: 16px, 20px, 24px, 32px
- Ключевые иконки: микрофон, наушники, экран, пользователь, замок, +
- Состояния: активный (Primary), неактивный (Text Muted), ошибка (Error)

### 4.4 Компоненты (общие принципы)

- Border radius: 8px (маленькие), 12px (карточки), 16px (модальные окна)
- Тень: 0 4px 6px rgba(0,0,0,0.1)
- Анимации: transition 200ms ease-in-out
- Focus ring: 2px solid Primary + offset 2px

---

## 5. Компоненты React с Tailwind CSS

### 5.1 Кнопка микрофона (MicrophoneButton)

```tsx
interface MicrophoneButtonProps {
  isMuted: boolean;
  isModeratorMuted: boolean;
  isSpeaking: boolean;
  onToggle: () => void;
  isPushToTalk: boolean;
}

export const MicrophoneButton: React.FC<MicrophoneButtonProps> = ({
  isMuted,
  isModeratorMuted,
  isSpeaking,
  onToggle,
  isPushToTalk = false,
}) => {
  const isDisabled = isModeratorMuted;
  const baseClasses = "w-14 h-14 rounded-full flex items-center justify-center transition-all duration-200 border-2";

  let bgColor, textColor, borderColor, shadow;

  if (isDisabled) {
    bgColor = "bg-gray-700";
    textColor = "text-gray-500";
    borderColor = "border-gray-600";
    shadow = "shadow-none";
  } else if (isMuted) {
    bgColor = "bg-red-600/20";
    textColor = "text-red-500";
    borderColor = "border-red-500";
    shadow = "shadow-[0_0_0_0_rgba(239,68,68,0.4)]";
  } else if (isSpeaking) {
    bgColor = "bg-emerald-500";
    textColor = "text-white";
    borderColor = "border-emerald-400";
    shadow = "shadow-[0_0_15px_rgba(16,185,129,0.6)] animate-pulse";
  } else {
    bgColor = "bg-primary-600";
    textColor = "text-white";
    borderColor = "border-primary-500";
    shadow = "shadow-lg";
  }

  return (
    <button
      onClick={onToggle}
      disabled={isDisabled}
      aria-label={isMuted ? "Включить микрофон" : "Выключить микрофон"}
      aria-pressed={!isMuted}
      aria-disabled={isDisabled}
      className={`${baseClasses} ${bgColor} ${textColor} ${borderColor} ${shadow} focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2`}
    >
      {isDisabled ? (
        <MicOff className="w-6 h-6 text-gray-400" />
      ) : isMuted ? (
        <MicOff className="w-6 h-6" />
      ) : (
        <Mic className="w-6 h-6" />
      )}
      {isPushToTalk && (
        <span className="absolute -top-2 -right-2 w-4 h-4 bg-primary-500 rounded-full flex items-center justify-center text-[10px] font-bold">
          PTT
        </span>
      )}
    </button>
  );
};
```

### 5.2 Индикатор говорящего (SpeakingIndicator)

```tsx
interface SpeakingIndicatorProps {
  isSpeaking: boolean;
  userName: string;
  audioLevel: number; // 0-1
}

export const SpeakingIndicator: React.FC<SpeakingIndicatorProps> = ({
  isSpeaking,
  userName,
  audioLevel,
}) => {
  const barHeight = Math.max(2, audioLevel * 100);

  return (
    <div className="flex flex-col items-center gap-2 p-3 rounded-lg bg-surface border border-border transition-colors duration-200">
      <div className="w-full h-12 bg-gray-700 rounded overflow-hidden relative">
        <div
          className="absolute bottom-0 left-0 w-full bg-emerald-500 transition-all duration-100"
          style={{ height: `${barHeight}%` }}
        />
      </div>
      <span className="text-xs font-medium text-text-primary truncate" title={userName}>
        {userName}
      </span>
      {isSpeaking && (
        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" aria-hidden="true" />
      )}
    </div>
  );
};
```

### 5.3 Карточка комнаты (RoomCard)

```tsx
interface RoomCardProps {
  id: string;
  name: string;
  participantCount: number;
  maxParticipants: number;
  isPrivate: boolean;
  isActive: boolean;
  lastActivity: string;
  onJoin: () => void;
}

export const RoomCard: React.FC<RoomCardProps> = ({
  id, name, participantCount, maxParticipants, isPrivate, isActive, lastActivity, onJoin,
}) => {
  return (
    <button
      onClick={onJoin}
      className="flex flex-col gap-3 p-4 rounded-12 border border-border hover:bg-surface-elevated hover:border-primary-500/50 transition-all duration-200 group cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-1"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-8 bg-primary-100/20 flex items-center justify-center text-primary-500">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-text-primary">{name}</h3>
            <p className="text-xs text-text-muted">
              {participantCount}/{maxParticipants} • {lastActivity}
            </p>
          </div>
        </div>
        {isPrivate && (
          <div className="w-6 h-6 rounded-full bg-gray-700 flex items-center justify-center text-[10px]">
            <Lock className="w-3 h-3 text-gray-400" />
          </div>
        )}
      </div>
      <div className="flex items-center justify-between w-full mt-1">
        <span className={`text-xs font-medium ${isActive ? "text-emerald-400" : "text-text-muted"}`}>
          {isActive ? "● Активна" : "Пуста"}
        </span>
        <span className="text-[10px] text-text-muted">Войти</span>
      </div>
    </button>
  );
};
```

### 5.4 Список участников с модерацией (ParticipantList)

```tsx
interface Participant {
  id: string;
  name: string;
  avatar?: string;
  isMuted: boolean;
  isSpeaking: boolean;
  isModeratorMuted: boolean;
  role: 'member' | 'moderator' | 'owner';
  connectionQuality: 'good' | 'medium' | 'poor';
}

interface ParticipantListProps {
  participants: Participant[];
  isModerator: boolean;
  onKick: (id: string) => void;
  onMute: (id: string) => void;
  onBan: (id: string) => void;
}

export const ParticipantList: React.FC<ParticipantListProps> = ({
  participants, isModerator, onKick, onMute, onBan,
}) => {
  return (
    <div className="flex flex-col gap-2 p-3">
      {participants.map((p) => (
        <div key={p.id} className="flex items-center gap-3 p-2.5 rounded-8 bg-surface border border-transparent hover:bg-surface-elevated transition-colors">
          <div className="w-8 h-8 rounded-full bg-primary-100/20 flex items-center justify-center text-primary-500 relative">
            {p.avatar ? (
              <img src={p.avatar} alt={p.name} className="w-8 h-8 rounded-full object-cover" />
            ) : (
              <User className="w-4 h-4" />
            )}
            <span className={`absolute -bottom-1 -right-1 w-2 h-2 rounded-full ${p.connectionQuality === 'good' ? 'bg-emerald-500' : p.connectionQuality === 'medium' ? 'bg-warning-500' : 'bg-error-500'}`} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1">
              <span className="text-sm text-text-primary truncate">{p.name}</span>
              {p.role === 'owner' && <span className="text-[10px] bg-primary-500/20 text-primary-400 px-1.5 py-0.5 rounded">Владелец</span>}
              {p.role === 'moderator' && <span className="text-[10px] bg-primary-500/20 text-primary-400 px-1.5 py-0.5 rounded">Модератор</span>}
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className={`text-[10px] ${p.isMuted ? 'text-text-muted' : 'text-emerald-400'}`}>
                {p.isModeratorMuted ? 'Замучен модератором' : p.isMuted ? 'Микрофон выкл' : 'Микрофон вкл'}
              </span>
            </div>
          </div>
          {isModerator && p.role !== 'owner' && (
            <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
              <button
                onClick={() => onMute(p.id)}
                aria-label={`Замутить ${p.name}`}
                className="w-7 h-7 rounded-full bg-gray-700 hover:bg-gray-600 flex items-center justify-center text-xs"
                title="Мут"
              >
                <MicOff className="w-3 h-3" />
              </button>
              <button
                onClick={() => onKick(p.id)}
                aria-label={`Кикнуть ${p.name}`}
                className="w-7 h-7 rounded-full bg-red-600/20 hover:bg-red-600/30 flex items-center justify-center text-xs text-red-500"
                title="Кик"
              >
                <UserMinus className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
```

### 5.5 Горячие клавиши (HotkeyIndicator)

```tsx
export const HotkeyIndicator: React.FC<{ key: string; label: string }> = ({ key, label }) => {
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-1 rounded-6 border border-border bg-surface text-xs font-mono text-text-secondary">
      <kbd className="border border-border bg-gray-800 rounded px-1 py-0.5 text-[10px]">{key}</kbd>
      <span className="text-text-muted">{label}</span>
    </span>
  );
};
```

### 5.6 Индикатор сети (ConnectionStatus)

```tsx
interface ConnectionStatusProps {
  status: 'connected' | 'connecting' | 'disconnected' | 'poor';
}

export const ConnectionStatus: React.FC<ConnectionStatusProps> = ({ status }) => {
  const configs = {
    connected: { color: 'bg-emerald-500', dot: 'w-2 h-2', text: 'text-emerald-400', label: 'Подключено' },
    connecting: { color: 'bg-warning-500', dot: 'w-2 h-2 animate-pulse', text: 'text-warning-400', label: 'Подключение...' },
    disconnected: { color: 'bg-error-500', dot: 'w-2 h-2', text: 'text-error-400', label: 'Отключено' },
    poor: { color: 'bg-warning-500', dot: 'w-2 h-2', text: 'text-warning-400', label: 'Плохое соединение' },
  };

  const config = configs[status];

  return (
    <div className="flex items-center gap-2 px-2.5 py-1 rounded-full border border-border bg-surface/80 backdrop-blur-sm">
      <span className={`${config.dot} ${config.color} rounded-full`} />
      <span className={`text-[11px] font-medium ${config.text}`}>{config.label}</span>
    </div>
  );
};
```

---

## 6. Горячие клавиши (доступность)

| Действие | Горячая клавиша | Описание |
|----------|-----------------|----------|
| Push-to-Talk | `X` (зажатие) | Говорит только пока зажата клавиша |
| Переключить микрофон | `M` | Вкл/выкл микрофон |
| Переключить звук (динамик) | `V` | Вкл/выкл воспроизведение |
| Показать/скрыть панель участников | `P` | Панель справа |
| Открыть настройки | `Ctrl + ,` | Настройки приложения |
| Демонстрация экрана | `Ctrl + S` | Начать/остановить трансляцию |
| Вход по коду | `Ctrl + K` | Быстрый вход в комнату |
| Создать комнату | `Ctrl + N` | Новая комната |
| Мут всех (только модератор) | `Ctrl + Shift + M` | Замутить всех участников |
| Кик выбранного | `Delete` | Удалить участника из комнаты |
| Закрыть панель модерации | `Esc` | Закрыть overlay |

**WCAG 2.1.4:** Горячие клавиши можно переназначать в настройках.

---

## 7. Визуальная обратная связь для аудио

### 7.1 Аудио-визуализация (Audio Waveform)

```tsx
interface AudioVisualizerProps {
  isActive: boolean;
  level: number; // 0-1
}

export const AudioVisualizer: React.FC<AudioVisualizerProps> = ({ isActive, level }) => {
  const bars = Array.from({ length: 20 }, (_, i) => i);

  return (
    <div className="flex items-end gap-1 h-12 w-full">
      {bars.map((i) => (
        <div
          key={i}
          className="w-1.5 bg-emerald-500 rounded-full transition-all duration-100"
          style={{
            height: isActive ? `${Math.max(2, Math.random() * 100 * level)}%` : '2%',
            opacity: isActive ? 1 : 0.3,
          }}
        />
      ))}
    </div>
  );
};
```

### 7.2 Индикатор кто говорит

- Аватар участника обрамляется кольцом Primary (#6C5CE7) с анимацией пульса
- Под аватаром появляется надпись «Говорит»
- Audio-бары поднимаются пропорционально громкости голоса

### 7.3 Индикатор сети

- Зеленый: стабильное подключение
- Желтый: потери пакетов, задержка
- Красный: отключение, попытка переподключения
- Выводится в правом нижнем углу и в списке участников

---

## 8. Доступность (WCAG 2.1 AA)

| Требование | Реализация |
|------------|------------|
| **Контрастность 4.5:1** | Текст на фоне: #FFFFFF на #0F1115 (соотношение ~17:1) |
| **Контрастность элементов 3:1** | Границы, кнопки, индикаторы |
| **Масштабирование текста** | Поддержка до 200% без горизонтальной прокрутки |
| **Фокус клавиатуры** | Видимый focus ring 2px Primary на всех интерактивных элементах |
| **ARIA-метки** | Все кнопки имеют aria-label, aria-pressed для переключателей |
| **Скринридеры** | Сообщения о входе/выходе участников, смене статуса микрофона |
| **Цвет не единственный код** | Индикаторы speaking имеют и цвет, и анимацию, и текст |
| **Целевые размеры** | Минимальный размер области нажатия 44x44px |

---

## 9. Модераторская панель

### Функции модератора:

1. **Просмотр списка участников** с ролями и статусами
2. **Мут участника** — временный или перманентный (вкл/выкл микрофон)
3. **Кик** — удаление из комнаты с уведомлением
4. **Бан** — блокировка на указанное время или навсегда
5. **Права слова** — предоставление права говорить выборочным участникам
6. **Лог действий** — история модераторских действий в реальном времени

### UI панель модератора:

- Открывается через правую боковую панель или горячую клавишу
- Таблица с участниками и кнопками действий
- Подтверждение критических действий (бан, кик)
- Уведомления участнику о действии модератора

---

## 10. Демонстрация экрана

### Состояния:

1. **Пре-трансляция:** выбор окна/экрана, превью, кнопка «Начать»
2. **Трансляция:** превью экрана в центре, индикатор «Транслируете», кнопка «Остановить»
3. **Просмотр:** другие участники видят превью, могут развернуть на весь экран

### Режимы просмотра:

- Окно в комнате (маленькое превью)
- Полноэкранный режим (растянуто на всё окно)
- Picture-in-Picture (плавающее окно поверх всего)

---

## 11. Адаптивность окна приложения

| Размер окна | Макет |
|-------------|-------|
| **Полноэкранный (1920x1080+)** | Sidebar + Main + Right Panel + Bottom Bar |
| **Средний (1024x768)** | Sidebar скрывается в гамбургер-меню, Main + Right Panel |
| **Маленький (640x480)** | Только Main + Bottom Bar, sidebar по клику |
| **Мини-режим (320x240)** | Только микрофон, кто говорит, выход |

**Breakpoints Tailwind:** `sm` (640px), `md` (768px), `lg` (1024px), `xl` (1280px)

---

## 12. Макеты экранов (описание прототипов)

### Экран 1: Приветствие / вход

```
┌─────────────────────────────────┐
│  ECHO                           │
│                                 │
│         [ Логотип ]             │
│                                 │
│   Добро пожаловать в ECHO       │
│   Голосовые комнаты для Windows │
│                                 │
│  [ Войти ]    [ Регистрация ]   │
│                                 │
│  ┌─────────────────────────┐   │
│  │ Код комнаты: □□□□□□     │   │
│  │ [ Войти по коду ]       │   │
│  └─────────────────────────┘   │
│                                 │
│  ● Серверы онлайн               │
│  v1.0.0 • Windows               │
└─────────────────────────────────┘
```

### Экран 2: Список комнат

```
┌─────────┬──────────────────────┬──────────────┐
│ ECHO    │ Мои комнаты           │ Настройки    │
│         │                       │              │
│ + Создать│ ┌─────────────────┐ │ [ Профиль ]  │
│ Войти по │ │ Gaming Night    │ │              │
│ коду     │ │ 4/20 • Активна  │ │              │
│         │ │ [Войти]         │ │              │
│         │ ├─────────────────┤ │              │
│         │ │ Study Group     │ │              │
│         │ │ 2/20 • Пуста    │ │              │
│         │ │ [Войти]         │ │              │
│         │ └─────────────────┘ │              │
│         │                     │              │
│         └─────────────────────┘              │
└─────────┴──────────────────────┴──────────────┘
```

### Экран 3: Комната с голосом

```
┌─────────┬──────────────────────┬──────────────┐
│ ECHO    │  General Chat        │ Участники    │
│         │                      │              │
│ Rooms   │   ┌─────────────┐   │ 👤 Alex      │
│         │   │   [Экран]   │   │ 🎤 speaking  │
│ +       │   │             │   │ 👤 Maria     │
│ Код     │   │             │   │ 🔇 muted     │
│         │   └─────────────┘   │ 👤 Dmitry    │
│         │                     │ 🎤            │
│         │  👥 4/20            │ 🔇            │
│         │                     │              │
│         │                     │ [ Модерация ]│
└─────────┴──────────────────────┴──────────────┘
┌────────────────────────────────────────────────┐
│  🔇 Микрофон  🔊 Звук  🖥️ Экран  ⚙️ Настройки  │
└────────────────────────────────────────────────┘
```

### Экран 4: Панель модератора

```
┌─────────────────────────────────┐
│       Модераторская панель       │
├─────────────────────────────────┤
│                                 │
│  👤 Alex      [Мут] [Кик] [Бан] │
│     Владелец   (недоступно)     │
│                                 │
│  👤 Maria     [🔇] [Кик] [Бан]  │
│     Модератор          [Забанен]│
│                                 │
│  👤 Dmitry    [🔇] [Кик] [Бан]  │
│     Участник                      │
│                                 │
│  ┌─────────────────────────┐    │
│  │ Лог действий:           │    │
│  │ • 14:32 Alex замкнул    │    │
│  │   Maria                 │    │
│  │ • 14:35 Дмитрий кикнут  │    │
│  └─────────────────────────┘    │
│                                 │
│       [ Закрыть панель ]        │
└─────────────────────────────────┘
```

---

## 13. Источники и референсы

### Основные референсы для вдохновения:

1. **Discord** — структура серверов/комнат, голосовые каналы, панель участников, оверлей
2. **TeamSpeak** — иерархия комнат, права модератора, Push-to-Talk
3. **Mumble** — позиционный аудио, простой интерфейс, горячие клавиши
4. **Slack** — huddle режимы, простой вход, интеграция с рабочим процессом

### Стандарты доступности:

- **WCAG 2.1 AA** — https://www.w3.org/WAI/WCAG21/quickref/
- **Section 508** — требования к federal приложениям США
- **EN 301 549** — европейский стандарт доступности

### Технологический стек:

- **React 18+** с TypeScript
- **Tailwind CSS v4** — утилитарный CSS
- **Lucide React** — иконки
- **Electron** — десктоп-обёртка для Windows (альтернатива, но Tauri выбран как основной)
- **WebRTC / WebSocket** — голосовая связь в реальном времени
- **React Aria** — доступные компоненты (опционально)

---

## 14. Итоговая сводка

ECHO — голосовой мессенджер с акцентом на:

- **Простоту входа** (комната по коду за 3 клика)
- **Чёткую аудио-обратную связь** (кто говорит, индикатор сети)
- **Модерацию для 10-20 человек** (мут, кик, бан, права слова)
- **Доступность** (горячие клавиши, скринридеры, контрастность WCAG AA)
- **Адаптивность** (от полноэкрана до мини-режима)

Дизайн следует принципам десктоп-UX: минимальные клики, быстрый доступ к основным действиям, чёткая визуальная иерархия, тёмная тема по умолчанию (комфорт для длительных сессий).