import { useCallback, useEffect, useRef, useState } from 'react';
import { WelcomeScreen } from './components/welcome/WelcomeScreen';
import { RoomScreen } from './components/room/RoomScreen';
import { SettingsScreen } from './components/settings/SettingsScreen';
import { AccountSettings } from './components/settings/AccountSettings';
import { DeviceTest } from './components/settings/DeviceTest';
import { apiClient, ApiError, type RoomConnection, type RoomEntry, type ChannelUnread, type RoomMessage } from './services/api';
import { FullscreenButton } from './components/FullscreenButton';
import { RoomChat } from './components/room/RoomChat';
import { ChannelNotifications } from './components/room/ChannelNotifications';
import { ChannelSettings } from './components/room/ChannelSettings';
import { useCompactLayout } from './hooks/useCompactLayout';
import { isTauri } from '@tauri-apps/api/core';
import { VersionFooter } from './components/VersionFooter';
import legalDocuments from './assets/echo-legal-documents.zip?url';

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
  const [signedIn, setSignedIn] = useState(() => apiClient.isSignedIn());
  const [accountRevision, setAccountRevision] = useState(0);
  const [savedAccounts, setSavedAccounts] = useState(() => apiClient.savedAccounts());
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [welcomeBusy, setWelcomeBusy] = useState(false);
  const [testDevices, setTestDevices] = useState(false);

  const [accountId, setAccountId] = useState('');
  const [channelSettings, setChannelSettings] = useState(false);
  const [chatVisible, setChatVisible] = useState(true);
  const [tileMessages, setTileMessages] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const roomId = connection?.room.id;
  const activeChatRoom = useRef(roomId);
  activeChatRoom.current = roomId;
  const [unread, setUnread] = useState<ChannelUnread[]>([]);
  useEffect(() => {
    if (!signedIn) { setUnread([]); return; }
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
  }, [signedIn, accountRevision]);
  const chatOpen = compact ? roomView === 'chat' : chatVisible;
  const unreadHere = unread.find(channel => channel.id === roomId)?.unread ?? 0;
  const [jump, setJump] = useState<{id: number; sequence: number} | null>(null);
  const notifications = unread.filter(channel => channel.notifications > 0 &&
    channel.notification_message_id !== null && (channel.id !== roomId || !chatOpen));
  function openRoom(entry: RoomEntry) {
    setTileMessages({});
    setNotice('');
    setCallError('');
    setChatVisible(true);
    setRoomView('chat');
    setConnection({room: entry.room});
  }
  const updateTileMessages = useCallback((messageRoom: string, messages: RoomMessage[]) => {
    if (activeChatRoom.current !== messageRoom) return;
    setTileMessages(previous => {
      const next = {...previous};
      for (const message of messages) {
        if (!message.user_id) continue;
        const text = message.body.trim().replace(/\s+/gu, ' ');
        if (!text) continue;
        const characters = Array.from(text);
        next[message.user_id] = characters.length > 110 ? characters.slice(0, 109).join('') + '…' : text;
      }
      return next;
    });
  }, []);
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
    setTileMessages({});
    setChannelSettings(false);
    setAccountId('');
    setRoomView('chat');
    setCallError('');
    setJump(null);
  }

  const refreshSavedAccounts = useCallback(() => setSavedAccounts(apiClient.savedAccounts()), []);
  const onSessionChange = useCallback((active: boolean) => {
    setSignedIn(active);
    refreshSavedAccounts();
  }, [refreshSavedAccounts]);

  function resetAccountView() {
    onSessionChange(apiClient.isSignedIn());
    setUnread([]);
    setNotice('');
    setSettings(false);
    setTestDevices(false);
    leave();
    setAccountRevision(current => current + 1);
  }

  async function switchSavedAccount(id: string) {
    setSwitchingAccount(true);
    setNotice('');
    try {
      await apiClient.switchAccount(id);
      resetAccountView();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Не удалось переключить аккаунт.');
    } finally { setSwitchingAccount(false); }
  }

  function forgetSavedAccount(id: string) {
    try {
      apiClient.forgetAccount(id);
      refreshSavedAccounts();
    } catch {
      setNotice('Не удалось удалить сохранённый аккаунт с устройства.');
    }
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
            <RoomScreen key={room.id} roomId={room.id} roomName={room.name} call={livekit} tileMessages={tileMessages}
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
              visible={chatOpen} jump={jump} onNewMessages={updateTileMessages} />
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
          (compact ? 'flex flex-wrap justify-evenly border-t px-2 py-1' : 'flex w-52 flex-col overflow-y-auto border-r p-3')}>
          <button type="button" aria-pressed={!settings} onClick={() => setSettings(false)}
            className={'rounded-lg px-3 py-2 text-sm ' + (compact ? 'text-center ' : 'text-left ') + (!settings ? 'bg-[#2F2A4D] text-[#E1D9FF]' : 'text-[#A6B0C4]')}>Общение</button>
          <button type="button" aria-pressed={settings} onClick={() => setSettings(true)}
            className={'rounded-lg px-3 py-2 text-sm ' + (compact ? 'text-center ' : 'text-left ') + (settings ? 'bg-[#2F2A4D] text-[#E1D9FF]' : 'text-[#A6B0C4]')}>Настройки</button>
          {signedIn && <button type="button" disabled={switchingAccount || welcomeBusy} className="rounded-lg px-3 py-2 text-start text-sm text-[#C3B9FF] hover:bg-[#2F2A4D]"
            onClick={() => {
              apiClient.clearToken();
              resetAccountView();
            }}>Сменить аккаунт</button>}
          {savedAccounts.length > 0 && <section aria-label="Сохранённые аккаунты"
            className={'min-w-0 border-t border-[#323a51] pt-2 ' + (compact ? 'w-full' : '')}>
            <h2 className="px-2 text-xs font-medium text-[#A6B0C4]">Сохранённые аккаунты</h2>
            <ul className={'mt-1 flex gap-1 ' + (compact ? 'overflow-x-auto' : 'flex-col')}>
              {savedAccounts.map(account => {
                const active = signedIn && apiClient.getActiveAccount() === account.id;
                return <li key={account.id} className={'flex min-w-0 items-center rounded-lg ' + (compact ? 'shrink-0 ' : '') +
                  (active ? 'bg-[#2F2A4D]' : 'bg-[#192334]')}>
                  <button type="button" aria-current={active ? 'true' : undefined}
                    className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-start text-sm hover:bg-[#383056]"
                    disabled={switchingAccount || welcomeBusy || active} onClick={() => void switchSavedAccount(account.id)}>
                    <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-[#4A3C82] text-xs font-bold">
                      {account.avatar ? <img src={account.avatar} alt="" className="h-full w-full object-cover" /> : Array.from(account.username)[0]?.toUpperCase()}
                    </span>
                    <span className="max-w-32 truncate">{account.username}</span>
                  </button>
                  <button type="button" aria-label={`Забыть аккаунт ${account.username}`}
                    className="px-2 text-[#C3B9FF] hover:text-white" disabled={switchingAccount || welcomeBusy}
                    onClick={() => forgetSavedAccount(account.id)}>×</button>
                </li>;
              })}
            </ul>
          </section>}
          {!compact && isTauri() && <VersionFooter />}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
          <div className="flex-1">
          {notice && <p role="status" className="px-4 pt-3 text-sm text-[#C8BFED]">{notice}</p>}
          {settings ? <div className="echo-settings-scene flex min-h-full flex-col items-center gap-4 p-4 sm:p-8">
            <AccountSettings onProfileSaved={refreshSavedAccounts} /><SettingsScreen />
            <button type="button" className="m-4 rounded-lg bg-[#283247] px-3 py-2" onClick={() => setTestDevices(true)}>Проверка устройств</button>
          </div> : <WelcomeScreen key={accountRevision} unread={unread} onSessionChange={onSessionChange}
            switchingAccount={switchingAccount} onBusyChange={setWelcomeBusy}
            onRoom={entry => {setJump(null); openRoom(entry);}} />}
          </div>
          {!settings && <footer className="border-t border-[#2b3344] bg-[#151b26] px-4 py-3 text-center text-xs text-[#a6b0c4]">
            <a href={legalDocuments} download="ECHO-documents.zip"
              className="underline decoration-[#716789] underline-offset-2 hover:text-[#e1d9ff]">
              Документы ECHO для согласования · скачать ZIP
            </a>
          </footer>}
        </div>
      </div>
      {testDevices && <DeviceTest onClose={() => setTestDevices(false)} />}
    </div>
  );
}
