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
import { useCompactLayout } from './hooks/useCompactLayout';

const roomViews = [
  { id: 'call', label: 'Звонок' },
  { id: 'chat', label: 'Чат' },
  { id: 'people', label: 'Участники' },
] as const;

type RoomView = typeof roomViews[number]['id'];

export function App() {
  const compact = useCompactLayout();
  const [roomView, setRoomView] = useState<RoomView>('call');
  const [callActive, setCallActive] = useState(true);
  const layoutClass = compact ? ' echo-compact' : '';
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
    setRoomView('call');
    setCallActive(true);
  }

  if (connection) {
    const {room, livekit} = connection;
    return (
      <div className={'flex h-dvh flex-col overflow-hidden bg-[#101622] text-white' + layoutClass}>
        <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#2B3344] bg-[#192334] px-4 py-2">
          {!compact && <span className="text-xs font-semibold tracking-widest text-[#B9A6FF]">ECHO</span>}
          <strong className="min-w-0 flex-1 truncate">{room.name}</strong>
          <span className="shrink-0 text-xs text-[#A6B0C4]">Код <strong>{room.code}</strong></span>
          {!compact && <>
            <button type="button" aria-pressed={chatVisible} onClick={() => setChatVisible(!chatVisible)}>
              {chatVisible ? 'Скрыть чат' : 'Открыть чат'}
            </button>
            <FullscreenButton />
          </>}
          {room.is_permanent && accountId === room.owner_id &&
            <button type="button" aria-label="Настройки канала" onClick={() => setChannelSettings(true)}>
              {compact ? 'Настроить' : 'Настройки канала'}
            </button>}
        </header>
        <div className="relative min-h-0 flex-1">
          <div hidden={compact && roomView === 'chat'}
            className={!compact && chatVisible ? 'h-full pr-[clamp(18rem,31vw,30rem)]' : 'h-full'}>
            <RoomScreen roomId={room.id} roomName={room.name} token={livekit.token}
              roomUrl={livekit.url} compact={compact} showPeople={roomView === 'people'} callActive={callActive}
              onPauseCall={() => {setCallActive(false); setRoomView('chat'); setChatVisible(true);}}
              onResumeCall={async () => {
                const joined = await apiClient.joinRoom(room.id);
                setConnection(current => current?.room.id === room.id ? joined : current);
                setCallActive(true);
                setRoomView('call');
              }} onLeave={leave} />
          </div>
          <div hidden={compact ? roomView !== 'chat' : !chatVisible}
            className={compact ? 'h-full' : 'absolute inset-y-0 right-0 w-[clamp(18rem,31vw,30rem)]'}>
            <RoomChat key={room.id} id={room.id} channel={room.is_permanent} accountId={accountId}
              visible={compact ? roomView === 'chat' : chatVisible} />
          </div>
        </div>
        {compact && <nav aria-label="Разделы комнаты" className="grid shrink-0 grid-cols-3 gap-1 border-t border-[#2B3344] bg-[#151B26] px-2 py-1">
          {roomViews.map(({id, label}) => <button key={id} type="button" aria-pressed={roomView === id}
            onClick={() => setRoomView(id)}
            className={'rounded-lg px-2 text-sm font-medium ' +
              (roomView === id ? 'bg-[#2F2A4D] text-[#E1D9FF]' : 'text-[#A6B0C4]')}>{label}</button>)}
        </nav>}
        {channelSettings && <ChannelSettings room={room} onClose={() => setChannelSettings(false)}
          onUpdate={updated => setConnection(current => current ? {...current, room: updated} : current)}
          onDelete={() => {setNotice('Канал удалён'); leave();}} />}
      </div>
    );
  }

  return (
    <div className={'flex h-dvh min-h-0 flex-col overflow-hidden bg-[#101622] text-white' + layoutClass}>
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#2B3344] bg-[#192334] px-4 py-3">
        <span className="font-semibold tracking-widest text-[#B9A6FF]">ECHO</span>
        {!compact && <FullscreenButton />}
      </header>
      <div className={'flex min-h-0 flex-1 ' + (compact ? 'flex-col-reverse' : 'flex-row')}>
        <nav aria-label="Основное меню" className={'shrink-0 gap-2 border-[#2B3344] bg-[#151B26] ' +
          (compact ? 'grid grid-cols-2 border-t px-2 py-1' : 'flex w-52 flex-col border-r p-3')}>
          <button type="button" aria-pressed={!settings} onClick={() => setSettings(false)}
            className={'rounded-lg px-3 py-2 text-sm ' + (compact ? 'text-center ' : 'text-left ') + (!settings ? 'bg-[#2F2A4D] text-[#E1D9FF]' : 'text-[#A6B0C4]')}>Общение</button>
          <button type="button" aria-pressed={settings} onClick={() => setSettings(true)}
            className={'rounded-lg px-3 py-2 text-sm ' + (compact ? 'text-center ' : 'text-left ') + (settings ? 'bg-[#2F2A4D] text-[#E1D9FF]' : 'text-[#A6B0C4]')}>Настройки</button>
        </nav>
        <div className="min-w-0 flex-1 overflow-y-auto">
          {notice && <p role="status" className="px-4 pt-3 text-sm text-[#C8BFED]">{notice}</p>}
          {settings ? <div className="mx-auto max-w-5xl">
            <AccountSettings /><SettingsScreen />
            <button type="button" className="m-4 rounded-lg bg-[#283247] px-3 py-2" onClick={() => setTestDevices(true)}>Проверка устройств</button>
          </div> : <WelcomeScreen onRoom={room => {setNotice(''); setChatVisible(true); setRoomView('call'); setCallActive(true); setConnection(room);}} />}
        </div>
      </div>
      {testDevices && <DeviceTest onClose={() => setTestDevices(false)} />}
    </div>
  );
}