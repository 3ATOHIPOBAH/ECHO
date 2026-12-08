import { useEffect, useState } from 'react';
import { WelcomeScreen } from './components/welcome/WelcomeScreen';
import { RoomScreen } from './components/room/RoomScreen';
import { SettingsScreen } from './components/settings/SettingsScreen';
import { AccountSettings } from './components/settings/AccountSettings';
import { DeviceTest } from './components/settings/DeviceTest';
import { apiClient, ApiError, type RoomConnection, type RoomEntry, type ChannelUnread } from './services/api';
import { FullscreenButton } from './components/FullscreenButton';
import { RoomChat } from './components/room/RoomChat';
import { ChannelNotifications } from './components/room/ChannelNotifications';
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
  const [roomView, setRoomView] = useState<RoomView>('chat');
  const [joiningCall, setJoiningCall] = useState(false);
  const [callError, setCallError] = useState('');
  const layoutClass = compact ? ' echo-compact' : '';
  const [connection, setConnection] = useState<(RoomEntry & {livekit?: RoomConnection['livekit']}) | null>(null);
  const [settings, setSettings] = useState(false);
  const [testDevices, setTestDevices] = useState(false);

  const [accountId, setAccountId] = useState('');
  const [channelSettings, setChannelSettings] = useState(false);
  const [chatVisible, setChatVisible] = useState(true);
  const [notice, setNotice] = useState('');
  const roomId = connection?.room.id;
  const [unread, setUnread] = useState<ChannelUnread[]>([]);
  useEffect(() => {
    let active = true;
    let pending = false;
    async function refresh() {
      if (!apiClient.isSignedIn()) { setUnread([]); return; }
      if (pending) return;
      pending = true;
      try {
        const channels = await apiClient.channelUnread();
        if (active) setUnread(channels);
      } catch {
        if (active && !apiClient.isSignedIn()) setUnread([]);
      } finally { pending = false; }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    return () => {active = false; window.clearInterval(timer);};
  }, []);
  const chatOpen = compact ? roomView === 'chat' : chatVisible;
  const unreadHere = unread.find(channel => channel.id === roomId)?.unread ?? 0;
  const [jump, setJump] = useState<{id: number; sequence: number} | null>(null);
  const notifications = unread.filter(channel => channel.notifications > 0 &&
    channel.notification_message_id !== null && (channel.id !== roomId || !chatOpen));
  function openRoom(entry: RoomEntry) {
    setNotice('');
    setCallError('');
    setChatVisible(true);
    setRoomView('chat');
    setConnection({room: entry.room});
  }
  async function openNotification(channel: ChannelUnread) {
    if (channel.notification_message_id === null) return;
    if (channel.id !== roomId && connection?.livekit && !window.confirm('Выйти из звонка и открыть другой канал?')) return;
    try {
      if (channel.id !== roomId) openRoom(await apiClient.enterRoom(channel.id));
      else {setChatVisible(true); setRoomView('chat');}
      const id = channel.notification_message_id;
      setJump(previous => ({id, sequence: (previous?.sequence ?? 0) + 1}));
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Не удалось открыть сообщение');
    }
  }
  const mentionNotice = notifications.length > 0 && <div role="region" aria-label="Уведомления каналов"
    className="flex shrink-0 gap-2 overflow-x-auto border-b border-[#443963] bg-[#2F2A4D] px-4 py-2 text-sm text-[#E1D9FF]">
    {notifications.map(channel => <button key={channel.id} type="button" className="shrink-0"
      onClick={() => void openNotification(channel)}>{channel.name} · новых: {channel.notifications}</button>)}
  </div>;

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
    setRoomView('chat');
    setCallError('');
    setJump(null);
  }

  async function joinCall() {
    if (!roomId || joiningCall) return;
    setJoiningCall(true);
    setCallError('');
    try {
      const joined = await apiClient.joinRoom(roomId);
      setConnection(current => current?.room.id === roomId ? joined : current);
      setRoomView('call');
    } catch (reason) {
      setCallError(reason instanceof Error ? reason.message : 'Не удалось подключиться к звонку');
    } finally { setJoiningCall(false); }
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
              {!chatVisible && unreadHere > 0 &&
                <span className="ml-1 rounded bg-[#443963] px-1">{unreadHere}</span>}
            </button>
            <FullscreenButton />
          </>}
          {room.is_permanent && <ChannelNotifications key={room.id} id={room.id} />}
          {room.is_permanent && accountId === room.owner_id &&
            <button type="button" aria-label="Настройки канала" onClick={() => setChannelSettings(true)}>
              {compact ? 'Настроить' : 'Настройки канала'}
            </button>}
        </header>
        {compact && roomView === 'chat' && !livekit &&
          <div className="shrink-0 border-b border-[#2B3344] bg-[#192334] px-4 py-2">
            <button type="button" disabled={joiningCall} onClick={() => void joinCall()}
              className="w-full rounded-lg bg-[#7056C8] px-4 py-2 disabled:opacity-50">
              {joiningCall ? 'Подключение…' : 'Присоединиться к звонку'}
            </button>
          </div>}
        {mentionNotice}
        {notice && <p role="status" className="px-4 py-2 text-sm text-[#C8BFED]">{notice}</p>}
        {callError && <p role="alert" className="shrink-0 px-4 py-2 text-sm text-red-300">{callError}</p>}
        <div className="relative min-h-0 flex-1">
          <div hidden={compact && roomView === 'chat'}
            className={!compact && chatVisible ? 'h-full pr-[clamp(18rem,31vw,30rem)]' : 'h-full'}>
            <RoomScreen roomId={room.id} roomName={room.name} call={livekit}
              compact={compact} showPeople={roomView === 'people'} joiningCall={joiningCall}
              onPauseCall={() => {
                setConnection(current => current ? {room: current.room} : current);
                setRoomView('chat');
                setChatVisible(true);
              }}
              onJoinCall={() => void joinCall()} onLeave={leave} />
          </div>
          <div hidden={compact ? roomView !== 'chat' : !chatVisible}
            className={compact ? 'h-full' : 'absolute inset-y-0 right-0 w-[clamp(18rem,31vw,30rem)]'}>
            <RoomChat key={room.id} id={room.id} channel={room.is_permanent} accountId={accountId}
              visible={chatOpen} jump={jump} />
          </div>
        </div>
        {compact && <nav aria-label="Разделы комнаты" className="grid shrink-0 grid-cols-3 gap-1 border-t border-[#2B3344] bg-[#151B26] px-2 py-1">
          {roomViews.map(({id, label}) => <button key={id} type="button" aria-pressed={roomView === id}
            onClick={() => setRoomView(id)}
            className={'rounded-lg px-2 text-sm font-medium ' +
              (roomView === id ? 'bg-[#2F2A4D] text-[#E1D9FF]' : 'text-[#A6B0C4]')}>{label}{id === 'chat' && !chatOpen && unreadHere > 0 &&
                <span className="ml-1 rounded bg-[#443963] px-1">{unreadHere}</span>}</button>)}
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
      {mentionNotice}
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
          </div> : <WelcomeScreen unread={unread} onSignOut={() => setUnread([])} onRoom={entry => {setJump(null); openRoom(entry);}} />}
        </div>
      </div>
      {testDevices && <DeviceTest onClose={() => setTestDevices(false)} />}
    </div>
  );
}