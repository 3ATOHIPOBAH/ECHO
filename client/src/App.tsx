import { useState } from 'react';
import { WelcomeScreen } from './components/welcome/WelcomeScreen';
import { RoomScreen } from './components/room/RoomScreen';
import { SettingsScreen } from './components/settings/SettingsScreen';
import { AccountSettings } from './components/settings/AccountSettings';
import { DeviceTest } from './components/settings/DeviceTest';
import type { RoomConnection } from './services/api';

export function App() {
  const [connection, setConnection] = useState<RoomConnection | null>(null);
  const [settings, setSettings] = useState(false);
  const [testDevices, setTestDevices] = useState(false);

  if (connection) {
    return (
      <div className="flex h-screen flex-col bg-[#0F1115] text-white">
        <div className="px-4 py-2 text-sm">Код комнаты: <strong>{connection.room.code}</strong></div>
        <div className="min-h-0 flex-1">
          <RoomScreen
            roomId={connection.room.id}
            roomName={connection.room.name}
            token={connection.livekit.token}
            roomUrl={connection.livekit.url}
            onLeave={() => setConnection(null)}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen overflow-y-auto bg-[#0F1115] text-white">
      <button type="button" className="absolute right-4 top-4 text-sm text-[#A0A4A8]"
        onClick={() => setSettings(!settings)}>{settings ? 'Назад' : 'Настройки'}</button>
      {settings ? <><AccountSettings /><SettingsScreen /><button className="m-4" onClick={() => setTestDevices(true)}>Проверка устройств</button></> : <WelcomeScreen onRoom={setConnection} />}
      {testDevices && <DeviceTest onClose={() => setTestDevices(false)} />}
    </div>
  );
}