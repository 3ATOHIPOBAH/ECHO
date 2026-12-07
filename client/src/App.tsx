import { useEffect, useState } from 'react';
import { WelcomeScreen } from './components/welcome/WelcomeScreen';
import { RoomScreen } from './components/room/RoomScreen';
import { SettingsScreen } from './components/settings/SettingsScreen';
import { AccountSettings } from './components/settings/AccountSettings';
import { DeviceTest } from './components/settings/DeviceTest';
import { apiClient, ApiError, type RoomConnection } from './services/api';
import { FullscreenButton } from './components/FullscreenButton';
import { RoomChat } from './components/room/RoomChat';
import { ChannelSettings } from './components/room/ChannelSettings';

export function App() {
  const [connection, setConnection] = useState<RoomConnection | null>(null);
  const [settings, setSettings] = useState(false);
  const [testDevices, setTestDevices] = useState(false);

  const [accountId, setAccountId] = useState('');
  const [channelSettings, setChannelSettings] = useState(false);
  const [chatVisible, setChatVisible] = useState(true);
  const [notice, setNotice] = useState('');
  const roomId = connection?.room.id;

  useEffect(() => {
    if (!roomId) return;
    let active = true;
    let pending = false;
    void apiClient.accountProfile().then(({user}) => { if (active) setAccountId(user.id); }).catch(() => undefined);
    const refresh = async () => {
      if (!active || pending) return;
      pending = true;
      try {
        const {room} = await apiClient.getRoom(roomId);
        if (active) setConnection(current => current?.room.id === roomId ? {...current, room} : current);
      } catch (reason) {
        if (active && reason instanceof ApiError && [401, 403, 404].includes(reason.status)) {
          setNotice('Канал больше недоступен');
          leave();
        }
      } finally { pending = false; }
    };
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => {active = false; window.clearInterval(timer);};
  }, [roomId]);

  function leave() {
    setConnection(null);
    setChannelSettings(false);
    setAccountId('');
  }

  if (connection) {
    const {room, livekit} = connection;
    return (
      <div className="flex h-dvh flex-col bg-[#101622] text-white">
        <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#2B3344] bg-[#192334] px-4 py-3">
          <span className="text-xs font-semibold tracking-widest text-[#B9A6FF]">ECHO</span>
          <strong className="min-w-0 flex-1 truncate">{room.name}</strong>
          <span className="text-xs text-[#A6B0C4]">Код <strong>{room.code}</strong></span>
          <button type="button" aria-pressed={chatVisible} onClick={() => setChatVisible(!chatVisible)}>
            {chatVisible ? 'Скрыть чат' : 'Открыть чат'}
          </button>
          <FullscreenButton />
          {room.is_permanent && accountId === room.owner_id &&
            <button type="button" onClick={() => setChannelSettings(true)}>Настройки канала</button>}
        </header>
        <div className="relative min-h-0 flex-1">
          <div className={chatVisible ? 'h-full lg:pr-[clamp(20rem,31vw,30rem)]' : 'h-full'}>
            <RoomScreen roomId={room.id} roomName={room.name} token={livekit.token}
              roomUrl={livekit.url} onLeave={leave} />
          </div>
          <div hidden={!chatVisible} className="absolute inset-y-0 right-0 w-full lg:w-[clamp(20rem,31vw,30rem)]">
            <RoomChat key={room.id} id={room.id} channel={room.is_permanent} />
          </div>
        </div>
        {channelSettings && <ChannelSettings room={room} onClose={() => setChannelSettings(false)}
          onUpdate={updated => setConnection(current => current ? {...current, room: updated} : current)}
          onDelete={() => {setNotice('Канал удалён'); leave();}} />}
      </div>
    );
  }

  return (
    <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-[#101622] text-white">
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#2B3344] bg-[#192334] px-4 py-3">
        <span className="font-semibold tracking-widest text-[#B9A6FF]">ECHO</span>
        <FullscreenButton />
      </header>
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <nav aria-label="Основное меню" className="flex shrink-0 gap-2 border-b border-[#2B3344] bg-[#151B26] p-3 md:w-52 md:flex-col md:border-b-0 md:border-r">
          <button type="button" aria-pressed={!settings} onClick={() => setSettings(false)}
            className={'rounded-lg px-3 py-2 text-left text-sm ' + (!settings ? 'bg-[#2F2A4D] text-[#E1D9FF]' : 'text-[#A6B0C4]')}>Общение</button>
          <button type="button" aria-pressed={settings} onClick={() => setSettings(true)}
            className={'rounded-lg px-3 py-2 text-left text-sm ' + (settings ? 'bg-[#2F2A4D] text-[#E1D9FF]' : 'text-[#A6B0C4]')}>Настройки</button>
        </nav>
        <div className="min-w-0 flex-1 overflow-y-auto">
          {notice && <p role="status" className="px-4 pt-3 text-sm text-[#C8BFED]">{notice}</p>}
          {settings ? <div className="mx-auto max-w-5xl">
            <AccountSettings /><SettingsScreen />
            <button type="button" className="m-4 rounded-lg bg-[#283247] px-3 py-2" onClick={() => setTestDevices(true)}>Проверка устройств</button>
          </div> : <WelcomeScreen onRoom={room => {setNotice(''); setChatVisible(true); setConnection(room);}} />}
        </div>
      </div>
      {testDevices && <DeviceTest onClose={() => setTestDevices(false)} />}
    </div>
  );
}