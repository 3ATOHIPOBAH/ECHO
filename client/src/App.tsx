import { useState } from 'react';
import { WelcomeScreen } from './components/welcome/WelcomeScreen';
import { RoomListScreen } from './components/rooms/RoomListScreen';
import { RoomScreen } from './components/room/RoomScreen';
import { SettingsScreen } from './components/settings/SettingsScreen';
import { BottomControlBar } from './components/calls/BottomControlBar';

export function App() {
  const [currentScreen, setCurrentScreen] = useState<'welcome' | 'rooms' | 'room' | 'settings'>('welcome');
  const [appReady, setAppReady] = useState(false);
  const [version, setVersion] = useState<string | null>(null);

  // Инициализация приложения
  const initializeApp = async () => {
    try {
      const response = await fetch('http://localhost:3000/health');
      if (response.ok) {
        setAppReady(true);
      }
    } catch {
      // Сервер может быть недоступен в режиме разработки
      setAppReady(true);
    }
  };

  if (!appReady) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#0F1115] text-white">
        <div className="animate-pulse">Запуск ECHO...</div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-[#0F1115] text-white">
      {currentScreen === 'welcome' && (
        <WelcomeScreen
          onCreateRoom={() => setCurrentScreen('rooms')}
          onJoinByCode={() => setCurrentScreen('rooms')}
        />
      )}
      {currentScreen === 'rooms' && (
        <div className="flex h-full overflow-hidden">
          <div className="w-64 bg-[#1A1D23] border-r border-[#2E333B] flex flex-col">
            <div className="p-4 flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-[#6C5CE7]/20 flex items-center justify-center text-[#6C5CE7]">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                </svg>
              </div>
              <h1 className="text-xl font-bold">ECHO</h1>
            </div>
            <nav className="flex-1 p-4 space-y-2">
              <button
                onClick={() => setCurrentScreen('rooms')}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg bg-[#2E333B] text-white hover:bg-[#3E4450] transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
                </svg>
                Комнаты
              </button>
              <button
                onClick={() => setCurrentScreen('settings')}
                className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[#A0A4A8] hover:bg-[#2E333B] hover:text-white transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.546-.84 3.118.847 2.07 2.494c-1.053 1.65-2.76 1.65-3.813 0a1.724 1.724 0 00-2.573-1.066zM15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                Настройки
              </button>
            </nav>
            <div className="p-4 border-t border-[#2E333B]">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-full bg-[#6C5CE7]/20 flex items-center justify-center text-[#6C5CE7]">
                  <span className="text-sm font-bold">{'U'}</span>
                </div>
                <div>
                  <p className="text-sm font-medium">Пользователь</p>
                  <p className="text-xs text-[#6C7078"]>user@example.com</p>
                </div>
              </div>
            </div>
          </div>
          <div className="flex-1 bg-[#0F1115] overflow-y-auto">
            <RoomListScreen />
          </div>
        </div>
      )}
      {currentScreen === 'room' && (
        <RoomScreen
          roomId="room-1"
          roomName="Тестовая комната"
          token="mock-token"
          roomUrl="ws://localhost:7880"
          onLeave={() => setCurrentScreen('rooms')}
        />
      )}
      {currentScreen === 'settings' && (
        <div className="flex h-full overflow-hidden">
          <div className="w-64 bg-[#1A1D23] border-r border-[#2E333B] flex flex-col">
            <div className="p-4 flex items-center gap-2">
              <button
                onClick={() => setCurrentScreen('rooms')}
                className="text-[#A0A4A8] hover:text-white transition-colors"
              >
                <svg xmlns="http://www.w3.org/2000/svg" className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                </svg>
              </button>
            </div>
            <div className="flex-1 p-4">
              <SettingsScreen />
            </div>
          </div>
          <div className="flex-1 bg-[#0F1115]">
            <div className="p-8">
              <h1 className="text-2xl font-bold mb-6">Настройки</h1>
              <p className="text-[#6C7078"]>Настройки приложения ECHO</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}