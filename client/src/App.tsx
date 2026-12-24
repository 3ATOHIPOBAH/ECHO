import {OpenConversation} from './components/Community';
import {EmojiFilters} from './components/EmojiStyle';
import {usePreferences,shortcutMatches} from './hooks/preferences';
import { SocialDialog, labels, useSocial } from './components/Social';
import { AutoUpdate } from './components/AutoUpdate';
import type { Presence } from './services/api';
import { useWallpaper, wallpaperStyle } from './hooks/useWallpaper';
import { useCallback, useEffect, useRef, useState } from 'react';
import { WelcomeScreen } from './components/welcome/WelcomeScreen';
import { RoomScreen } from './components/room/RoomScreen';
import { SettingsScreen } from './components/settings/SettingsScreen';
import { AccountSettings } from './components/settings/AccountSettings';
import { DeviceTest } from './components/settings/DeviceTest';
import { apiClient, ApiError, type BirthdayStatus, type RoomConnection, type RoomEntry, type ChannelUnread, type RoomMessage, type PublicProfile } from './services/api';
import { BirthDateFields, readBirthDate } from './components/BirthDateFields';
import { FullscreenButton } from './components/FullscreenButton';
import { RoomChat } from './components/room/RoomChat';
import { PanelResizer, usePanelWidth } from './components/room/PanelResizer';
import { CallIcon } from './components/room/CallIcon';
import {useAlerts} from './components/Personal';
import { ChannelNotifications } from './components/room/ChannelNotifications';
import { ChannelSettings } from './components/room/ChannelSettings';
import { useCompactLayout } from './hooks/useCompactLayout';
import { isTauri } from '@tauri-apps/api/core';
import { VersionFooter } from './components/VersionFooter';
import { microphoneOnJoin } from './services/microphonePreferences';
import legalDocuments from './assets/echo-legal-documents.zip?url';
import echoIcon from '../../docs/brand/echo-mark.png';

function HomeButton({ onClick }: { onClick: () => void }) {
  return <button type="button" onClick={onClick} aria-label="ECHO — на главную"
    className="flex shrink-0 items-center gap-2 rounded-lg px-1 text-xs font-semibold tracking-widest text-[#B9A6FF]">
    <img src={echoIcon} alt="" width="24" height="24" className="rounded-md" /> ECHO
  </button>;
}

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
  const [connection, setConnection] = useState<(RoomEntry & {
    livekit?: RoomConnection['livekit']; startWithMicrophone?: boolean;
  }) | null>(null);
  const [showRoom, setShowRoom] = useState(false);
  const [settings, setSettings] = useState(false);
  const [light, setLight] = useState(() => localStorage.getItem('echo.theme') === 'light');
  useEffect(() => { localStorage.setItem('echo.theme', light ? 'light' : 'dark'); }, [light]);
  const chatPanel = usePanelWidth('chat', 360, 248, 600, 0.44);
  const participantsPanel = usePanelWidth('participants', 230, 160, 420, 0.29);
  const [signedIn, setSignedIn] = useState(() => apiClient.isSignedIn());
  const [birthday, setBirthday] = useState<BirthdayStatus | null>(null);
  const [birthdayDismissed, setBirthdayDismissed] = useState(false);
  const [birthError, setBirthError] = useState('');
  const [birthBusy, setBirthBusy] = useState(false);
  const [birthRetry, setBirthRetry] = useState(0);
  const [restoringSignIn, setRestoringSignIn] = useState(() => apiClient.hasSavedSignIn());
  const [accountRevision, setAccountRevision] = useState(0);
  const social = useSocial(signedIn && !!birthday?.has_birth_date, accountRevision);
  const [peer,setPeer] = useState<[string,string] | 'admin' | null>(null);
  const quiet = social.data?.presence === 'dnd';
  const [savedAccounts, setSavedAccounts] = useState(() => apiClient.savedAccounts());
  const [switchingAccount, setSwitchingAccount] = useState(false);
  const [welcomeBusy, setWelcomeBusy] = useState(false);
  const [testDevices, setTestDevices] = useState(false);

  const [accountId, setAccountId] = useState('');
  const [roomProfiles, setRoomProfiles] = useState<Record<string, PublicProfile>>({});
  const [channelSettings, setChannelSettings] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const profileDialog = useRef<HTMLDialogElement>(null);
  const codeDialog = useRef<HTMLDialogElement>(null);
  const [callAttempt, setCallAttempt] = useState(0);
  const [peopleVisible, setPeopleVisible] = useState(false);
  const [chatVisible, setChatVisible] = useState(true);
  const [tileMessages, setTileMessages] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState('');
  const roomId = connection?.room.id;
  const settingsRevision = useRef(0);
  const wallpaper = useWallpaper(roomId, connection?.room.background);
  const activeChatRoom = useRef(roomId);
  activeChatRoom.current = roomId;
  const [unread, setUnread] = useState<ChannelUnread[]>([]);
  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    void apiClient.birthdayStatus().then(result => {
      if (active) setBirthday(result);
    }).catch(error => {
      if (active) setBirthError(error instanceof Error ? error.message : 'Не удалось проверить дату рождения');
    });
    return () => {active = false;};
  }, [signedIn, accountRevision, birthRetry]);
  useEffect(() => {
    if (!restoringSignIn) return;
    let active = true;
    void apiClient.restoreSignIn().catch(reason => {
      if (active) setNotice(reason instanceof Error ? reason.message : 'Не удалось восстановить вход');
    }).finally(() => {
      if (!active) return;
      setSignedIn(apiClient.isSignedIn());
      setSavedAccounts(apiClient.savedAccounts());
      setRestoringSignIn(false);
    });
    return () => { active = false; };
  }, [restoringSignIn]);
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
  const chatOpen = showRoom && (compact ? roomView === 'chat' : chatVisible);
  useAlerts(social.data,unread,chatOpen ? roomId : undefined,Array.isArray(peer) ? peer[0] : undefined);
  const unreadHere = unread.find(channel => channel.id === roomId)?.unread ?? 0;
  const [jump, setJump] = useState<{id: number; sequence: number} | null>(null);
  const notifications = unread.filter(channel => channel.notifications > 0 &&
    channel.notification_message_id !== null && (channel.id !== roomId || !chatOpen));
  function openRoom(entry: RoomEntry) {
    if (entry.room.id === roomId) {
      setShowRoom(true);
      return;
    }
    setProfileOpen(false);
    setTileMessages({});
    setRoomProfiles({});
    setNotice('');
    setCallError('');
    setChatVisible(true);
    setRoomView('chat');
    setConnection({room: entry.room});
    setShowRoom(true);
  }
  function goHome() {
    setSettings(false);
    setShowRoom(false);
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
      else {setShowRoom(true); setChatVisible(true); setRoomView('chat');}
      const id = channel.notification_message_id;
      setJump(previous => ({id, sequence: (previous?.sequence ?? 0) + 1}));
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Не удалось открыть сообщение');
    }
  }
  const mentionNotice = !quiet && notifications.length > 0 && <div role="region" aria-label="Уведомления каналов"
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
        const revision = settingsRevision.current;
        const {room} = await apiClient.getRoom(roomId);
        if (revision !== settingsRevision.current) return;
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
    setShowRoom(false);
    setTileMessages({});
    setRoomProfiles({});
    setChannelSettings(false);
    setProfileOpen(false);
    setAccountId('');
    setRoomView('chat');
    setCallError('');
    setJump(null);
  }

  const refreshSavedAccounts = useCallback(() => setSavedAccounts(apiClient.savedAccounts()), []);
  function openRoomProfile() {
    setProfileOpen(true);
    profileDialog.current?.showModal();
  }
  const onSessionChange = useCallback((active: boolean) => {
    setSignedIn(active);
    refreshSavedAccounts();
  }, [refreshSavedAccounts]);

  function resetAccountView() {
    setPeer(null);
    setBirthday(null);
    setBirthdayDismissed(false);
    setBirthError('');
    onSessionChange(apiClient.isSignedIn());
    setUnread([]);
    setNotice('');
    setSettings(false);
    setTestDevices(false);
    leave();
    setAccountRevision(current => current + 1);
  }

  useEffect(() => {
    const end = () => {profileDialog.current?.close();setProfileOpen(false);resetAccountView();};
    window.addEventListener('echo-session-ended',end);
    return () => window.removeEventListener('echo-session-ended',end);
  });

  async function switchSavedAccount(id: string) {
    if (connection?.livekit && !window.confirm('Выйти из звонка и сменить аккаунт?')) return;
    setSwitchingAccount(true);
    setNotice('');
    try {
      await apiClient.switchAccount(id);
      resetAccountView();
    } catch (reason) {
      setNotice(reason instanceof Error ? reason.message : 'Не удалось переключить аккаунт.');
    } finally { setSwitchingAccount(false); }
  }

  const currentProfile = signedIn ? apiClient.getActiveProfile() : null;
  const preferenceId=social.data?.id || accountId || apiClient.getActiveAccount() || 'guest';
  const {values}=usePreferences(preferenceId);
  useEffect(()=>{
    const root=document.documentElement;
    root.style.setProperty('--personal-accent',values.accent);
    root.style.setProperty('--personal-surface',values.surface);
    root.toggleAttribute('data-personal',!!values.accent);
    root.toggleAttribute('data-surface',!!values.surface);
  },[values.accent,values.surface]);
  const logoutDialog=useRef<HTMLDialogElement>(null);
  const [logoutTarget,setLogoutTarget]=useState<{id:string;username:string}|null>(null);
  useEffect(()=>{
    function key(event:KeyboardEvent){
      if(!signedIn || !shortcutMatches(event,values.settings)) return;
      event.preventDefault();
      setShowRoom(false);
      setSettings(true);
    }
    window.addEventListener('keydown',key);
    return ()=>window.removeEventListener('keydown',key);
  },[signedIn,values.settings]);

  async function forgetSavedAccount(id: string) {
    setSwitchingAccount(true);
    try {
      const active=apiClient.getActiveAccount()===id;
      await apiClient.logoutSaved(id);
      if(active){
        apiClient.clearToken();
        resetAccountView();
      }
      refreshSavedAccounts();
    } catch {
      setNotice('Не удалось завершить сеанс. Проверьте подключение и повторите попытку.');
    } finally {setSwitchingAccount(false);}
  }

  async function joinCall() {
    if (!roomId || joiningCall) return;
    setJoiningCall(true);
    setCallError('');
    try {
      const currentAccount = accountId || apiClient.getActiveAccount() ||
        await apiClient.accountProfile().then(({user}) => user.id).catch(() => '');
      const joined = await apiClient.joinRoom(roomId);
      if (activeChatRoom.current !== roomId) return;
      if (currentAccount) setAccountId(currentAccount);
      const retry = !!connection?.livekit;
      if (retry) setCallAttempt(value => value + 1);
      setConnection(current => current?.room.id === roomId ? {
        ...joined, startWithMicrophone: Boolean(!retry && currentAccount && microphoneOnJoin(currentAccount)),
      } : current);
      setPeopleVisible(false);
      setChatVisible(false);
      setRoomView('call');
    } catch (reason) {
      setCallError(reason instanceof Error ? reason.message : 'Не удалось подключиться к звонку');
    } finally { setJoiningCall(false); }
  }

  if (restoringSignIn) return <main className={'grid min-h-dvh place-items-center bg-[#101622] text-[#c8bfed]' + (light ? ' echo-light' : '')}>
    <p role="status">Восстанавливаем вход в ECHO…</p>
  </main>;

  if (signedIn && (!birthday?.has_birth_date || (birthday.is_birthday && !birthdayDismissed))) {
    return <div className={light ? 'echo-light' : undefined}>
      <main className="echo-settings-scene echo-voice-scene grid min-h-dvh place-items-center p-4 text-white">
        <div className="echo-wave-clip" aria-hidden="true" />
        <section className="echo-glass-settings w-full max-w-md space-y-4 p-6 sm:p-8">
          {!birthday ? <>
            <p role={birthError ? 'alert' : 'status'}>{birthError || 'Проверяем профиль…'}</p>
            {birthError && <button type="button" onClick={() => {setBirthError(''); setBirthRetry(value => value + 1);}}>Повторить</button>}
          </> : !birthday.has_birth_date ? <>
            <h1 className="text-2xl font-bold">Укажите дату рождения</h1>
            <p className="text-sm text-[#A6B0C4]">ECHO доступен с 16 лет. Дата рождения скрыта от других участников.</p>
            <form className="space-y-4" onSubmit={event => {
              event.preventDefault();
              if (birthBusy) return;
              const date = readBirthDate(new FormData(event.currentTarget));
              setBirthBusy(true);
              setBirthError('');
              void apiClient.setBirthDate(date).then(setBirthday).catch(error =>
                setBirthError(error instanceof Error ? error.message : 'Не удалось сохранить дату рождения')
              ).finally(() => setBirthBusy(false));
            }}>
              <BirthDateFields />
              {birthError && <p role="alert" className="text-sm text-red-300">{birthError}</p>}
              <button type="submit" className="w-full" disabled={birthBusy}>{birthBusy ? 'Сохраняем…' : 'Продолжить'}</button>
            </form>
          </> : <div className="space-y-4 text-center">
            <span aria-hidden="true" className="block text-5xl">🎉</span>
            <h1 className="break-words text-3xl font-bold">С днём рождения, {birthday.username}!</h1>
            <p className="text-[#A6B0C4]">Пусть сегодня будет больше поводов улыбнуться и услышать своих.</p>
            <button type="button" autoFocus className="w-full font-bold"
              onClick={() => setBirthdayDismissed(true)}>СПАСИБО!</button>
          </div>}
          {!birthday?.has_birth_date && <button type="button" disabled={birthBusy}
            onClick={() => {apiClient.clearToken(); resetAccountView();}}>Сменить аккаунт</button>}
        </section>
      </main>
    </div>;
  }

  let roomScreen = null;
  if (connection) {
    const {room, livekit} = connection;
    roomScreen = (
      <div className={(showRoom ? 'flex' : 'hidden') + ' h-dvh flex-col overflow-hidden bg-[#101622] text-white' + layoutClass}>
        <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#2B3344] bg-[#192334] px-4 py-2">
          <HomeButton onClick={goHome} />
          <strong className="min-w-0 flex-1 truncate">{room.name}</strong>
          <div className="flex items-center gap-1" role="group" aria-label="Действия канала">
            <button type="button" className="echo-room-action" title="Код комнаты" aria-label="Код комнаты"
              onClick={() => codeDialog.current?.showModal()}><CallIcon name="code" /></button>
            <dialog ref={codeDialog} className="echo-glass-settings echo-room-code m-auto rounded-2xl p-5 text-center" aria-label="Код комнаты">
              <p>Код комнаты</p>
              <strong className="my-4 block select-all text-2xl tracking-widest">{room.code}</strong>
              <form method="dialog"><button type="submit" className="rounded-xl bg-[#7056C8] px-5 py-2 text-white">Закрыть</button></form>
            </dialog>
            {!compact && <>
              {livekit && <button type="button" className="echo-room-action" aria-pressed={peopleVisible}
                aria-label={peopleVisible ? 'Скрыть участников' : 'Показать участников'}
                title={peopleVisible ? 'Скрыть участников' : 'Показать участников'}
                onClick={() => setPeopleVisible(value => !value)}><CallIcon name="people" /></button>}
              <button type="button" className="echo-room-action" aria-pressed={chatVisible}
                aria-label={chatVisible ? 'Скрыть чат' : 'Открыть чат'} title={chatVisible ? 'Скрыть чат' : 'Открыть чат'}
                onClick={() => setChatVisible(value => !value)}>
                <CallIcon name="chat" />
                {!chatVisible && unreadHere > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-[#7056C8] px-1 text-xs text-white">{unreadHere > 99 ? '99+' : unreadHere}</span>}
              </button>
              <FullscreenButton icon />
            </>}
            {room.is_permanent && <ChannelNotifications key={room.id} id={room.id} />}
            {room.is_permanent && accountId === room.owner_id &&
              <button type="button" className="echo-room-action" aria-label="Настройки канала" title="Настройки канала"
                onClick={() => setChannelSettings(true)}><CallIcon name="settings" /></button>}
          </div>
        </header>
        {compact && roomView === 'chat' && !livekit &&
          <div className="shrink-0 border-b border-[#2B3344] bg-[#192334] px-4 py-2">
            <button type="button" disabled={joiningCall} onClick={() => void joinCall()}
              className="w-full rounded-lg bg-[#7056C8] px-4 py-2 disabled:opacity-50">
              {joiningCall ? 'Подключение…' : 'Присоединиться к звонку'}
            </button>
          </div>}
        {showRoom && mentionNotice}
        {notice && <p role="status" className="px-4 py-2 text-sm text-[#C8BFED]">{notice}</p>}
        {callError && <p role="alert" className="shrink-0 px-4 py-2 text-sm text-red-300">{callError}</p>}
        <div className="flex min-h-0 flex-1" data-channel-background={room.background} data-photo={wallpaper ? "yes" : undefined} style={wallpaperStyle(wallpaper)}>
          <div hidden={compact && roomView === 'chat'}
            className="min-w-0 flex-1">
            <RoomScreen key={room.id} callAttempt={callAttempt} roomId={room.id} roomName={room.name} background={room.background}
              participantsWidth={participantsPanel.width}
              participantsSeparator={<PanelResizer label="Ширина списка участников" panel={participantsPanel} direction={1} />}
              quiet={quiet} call={livekit} startWithMicrophone={connection.startWithMicrophone} accountId={accountId} tileMessages={tileMessages}
              profiles={roomProfiles} onProfiles={setRoomProfiles}
              onOpenProfile={openRoomProfile}
              compact={compact} showPeople={compact ? roomView === 'people' : !livekit || peopleVisible} joiningCall={joiningCall}
              onPauseCall={() => {
                setConnection(current => current ? {room: current.room} : current);
                setRoomView('chat');
                setChatVisible(true);
              }}
              onJoinCall={() => void joinCall()} onLeave={leave} />
          </div>
          {!compact && chatVisible && <PanelResizer label="Ширина чата" panel={chatPanel} direction={-1} />}
          <div hidden={compact ? roomView !== 'chat' : !chatVisible}
            className={compact ? 'min-w-0 flex-1' : 'shrink-0'} style={compact ? undefined : {width: chatPanel.width}}>
            <RoomChat key={room.id} id={room.id} channel={room.is_permanent} accountId={accountId}
              visible={chatOpen} jump={jump} onNewMessages={updateTileMessages} profiles={roomProfiles}
              onOpenProfile={openRoomProfile} />
          </div>
        </div>
        {compact && <nav aria-label="Разделы комнаты" className="grid shrink-0 grid-cols-3 gap-1 border-t border-[#2B3344] bg-[#151B26] px-2 py-1">
          {roomViews.map(({id, label}) => <button key={id} type="button" aria-pressed={roomView === id}
            onClick={() => setRoomView(id)}
            className={'rounded-lg px-2 text-sm font-medium ' +
              (roomView === id ? 'bg-[#2F2A4D] text-[#E1D9FF]' : 'text-[#A6B0C4]')}>{label}{id === 'chat' && !chatOpen && unreadHere > 0 &&
                <span className="ml-1 rounded bg-[#443963] px-1">{unreadHere}</span>}</button>)}
        </nav>}
        {channelSettings && <ChannelSettings room={room} wallpaper={wallpaper} onClose={() => setChannelSettings(false)}
          onUpdate={updated => {
            settingsRevision.current++;
            setConnection(current => current?.room.id === updated.id ? {...current, room: updated} : current);
          }}
          onDelete={() => {setNotice('Канал удалён'); leave();}} />}
        <dialog ref={profileDialog} aria-label="Настройки профиля" onClose={() => setProfileOpen(false)}
          className="echo-glass-settings max-h-[85dvh] w-[calc(100%-2rem)] max-w-xl overflow-auto p-4 text-white backdrop:bg-black/50">
          <div className="mb-3 flex justify-end">
            <button type="button" autoFocus onClick={() => profileDialog.current?.close()}>Закрыть</button>
          </div>
          {profileOpen && <AccountSettings onProfileSaved={refreshSavedAccounts} />}
        </dialog>
      </div>
    );
  }

  return (
    <OpenConversation.Provider value={setPeer}>
    <div className={light ? 'echo-light' : undefined}>
      <EmojiFilters/>
      <dialog ref={logoutDialog} className="echo-glass-settings m-auto w-[min(92vw,24rem)] rounded-3xl bg-slate-900 p-6 text-white backdrop:bg-black/60" aria-label="Выход из аккаунта">
        <p className="break-words">Выйти из аккаунта «{logoutTarget?.username}» на этом устройстве?</p>
        {connection?.livekit && logoutTarget?.id===apiClient.getActiveAccount() && <p>Вы также покинете звонок.</p>}
        <div className="mt-5 flex justify-end gap-3">
          <button className="rounded-xl px-4 py-2" onClick={()=>logoutDialog.current?.close()}>Отмена</button>
          <button className="rounded-xl bg-red-700 px-4 py-2 text-white" onClick={()=>{
            logoutDialog.current?.close();
            if(logoutTarget) void forgetSavedAccount(logoutTarget.id);
          }}>Выйти</button>
        </div>
      </dialog>
      <AutoUpdate paused={!!connection || joiningCall || !!peer || welcomeBusy || settings || !signedIn}/>
      {social.data && peer && <SocialDialog select={setPeer} peer={peer} social={social.data}
        close={()=>{setPeer(null); void social.refresh();}}
        profile={()=>{setPeer(null);setShowRoom(false);setSettings(true);}}/>}
      {roomScreen}
      <div className={(showRoom ? 'hidden' : 'flex') + ' h-dvh min-h-0 flex-col overflow-hidden bg-[#101622] text-white' + layoutClass}>
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#2B3344] bg-[#192334] px-4 py-3">
          <HomeButton onClick={goHome} />
          {!compact && <FullscreenButton />}
        </header>
        {!showRoom && mentionNotice}
        {social.data && !quiet && !showRoom && social.data.unread.length > 0 &&
          <div className="flex shrink-0 gap-2 overflow-auto px-3 py-2">
            {social.data.unread.map(([id,name,count])=><button key={id} className="shrink-0 rounded-xl bg-violet-500/20 px-3 py-2 text-sm" onClick={()=>setPeer([id,name])}>
              {name} · {count} новых
            </button>)}
          </div>}
        <div className={'flex min-h-0 flex-1 ' + (compact ? 'flex-col-reverse' : 'flex-row')}>
          <nav aria-label="Основное меню" className={'shrink-0 gap-2 border-[#2B3344] bg-[#151B26] ' +
            (compact ? 'flex flex-wrap justify-evenly border-t px-2 py-1' : 'flex w-52 flex-col overflow-y-auto border-r p-3')}>
            <button type="button" aria-pressed={!settings} onClick={() => setSettings(false)}
              className={'rounded-lg px-3 py-2 text-sm ' + (compact ? 'text-center ' : 'text-left ') + (!settings ? 'bg-[#2F2A4D] text-[#E1D9FF]' : 'text-[#A6B0C4]')}>Общение</button>
            <button type="button" aria-pressed={settings} onClick={() => setSettings(true)}
              className={'rounded-lg px-3 py-2 text-sm ' + (compact ? 'text-center ' : 'text-left ') + (settings ? 'bg-[#2F2A4D] text-[#E1D9FF]' : 'text-[#A6B0C4]')}>Настройки</button>
            {social.data && <>
              <span className="flex items-center gap-2 px-3 text-xs opacity-80"><span className="h-2 w-2 rounded-full bg-emerald-400"/>Онлайн · {social.data.online_count}</span>
              {social.data.custom_status && <span className="max-w-full truncate px-3 text-sm" title={social.data.custom_status}>{social.data.custom_status}</span>}
              <select aria-label="Статус" className="max-w-full rounded-xl bg-[#283247] px-3 py-2 text-sm"
                value={social.data.presence} onChange={e=>void social.refresh(e.target.value as Presence)}>
                {(['online','away','dnd','invisible'] as const).map(v=><option key={v} value={v}>{labels[v]}</option>)}
              </select>
              {social.error && <small role="alert">{social.error}</small>}
              {social.data.admin && <button className="rounded-xl bg-violet-500/20 p-2 text-sm" onClick={()=>setPeer('admin')}>Управление ECHO</button>}
            </>}
            {connection && <button type="button" className="rounded-lg bg-[#2F2A4D] px-3 py-2 text-start text-sm text-[#E1D9FF]"
              onClick={() => setShowRoom(true)}>{connection.livekit ? 'Вернуться в звонок' : 'Вернуться в канал'}</button>}
            {signedIn && <button type="button" disabled={switchingAccount || welcomeBusy} className="rounded-lg px-3 py-2 text-start text-sm text-[#C3B9FF] hover:bg-[#2F2A4D]"
              onClick={() => {
                if (connection?.livekit && !window.confirm('Выйти из звонка и сменить аккаунт?')) return;
                apiClient.clearToken();
                resetAccountView();
              }}>Сменить аккаунт</button>}
            {currentProfile && !savedAccounts.some(item => item.id === currentProfile.id) &&
              <button type="button" className="flex min-w-0 items-center gap-2 rounded-lg bg-[#192334] p-2 text-sm hover:bg-[#383056]"
                title="Открыть свой профиль" onClick={() => setSettings(true)}>
                {currentProfile.avatar && <img src={currentProfile.avatar} alt="" className="h-8 w-8 shrink-0 rounded-full object-cover" />}
                <span className="truncate">Мой профиль · {currentProfile.username}</span>
              </button>}
            {savedAccounts.length > 0 && <section aria-label="Сохранённые аккаунты"
              className={'min-w-0 border-t border-[#323a51] pt-2 ' + (compact ? 'w-full' : '')}>
              <h2 className="px-2 text-xs font-medium text-[#A6B0C4]">Сохранённые аккаунты</h2>
              <ul className={'mt-1 flex gap-1 ' + (compact ? 'overflow-x-auto' : 'flex-col')}>
                {savedAccounts.map(account => {
                  const active = signedIn && apiClient.getActiveAccount() === account.id;
                  return <li key={account.id} className={'flex min-w-0 items-center rounded-lg ' + (compact ? 'shrink-0 ' : '') +
                    (active ? 'bg-[#2F2A4D]' : 'bg-[#192334]')}>
                    <button type="button" aria-current={active ? 'true' : undefined}
                      title={active ? 'Открыть свой профиль' : undefined}
                      className="flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-2 text-start text-sm hover:bg-[#383056]"
                      disabled={switchingAccount || welcomeBusy} onClick={() => {
                        if (active) setSettings(true);
                        else void switchSavedAccount(account.id);
                      }}>
                      <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-[#4A3C82] text-xs font-bold">
                        {account.avatar ? <img src={account.avatar} alt="" className="h-full w-full object-cover" /> : Array.from(account.username)[0]?.toUpperCase()}
                      </span>
                      <span className="max-w-32 truncate">{account.username}</span>
                    </button>
                    <button type="button" title="Выйти из аккаунта" aria-label={`Выйти из аккаунта ${account.username}`}
                      className="px-2 text-[#C3B9FF] hover:text-white" disabled={switchingAccount || welcomeBusy}
                      onClick={() => {setLogoutTarget(account);logoutDialog.current?.showModal();}}>×</button>
                  </li>;
                })}
              </ul>
            </section>}
            {!compact && isTauri() && <VersionFooter />}
            {!isTauri() && (
              <div className={'flex shrink-0 items-center gap-2 text-sm ' + (compact ? 'w-full justify-center' : 'mt-auto flex-col pt-4')}>
                <a href="https://github.com/3ATOHIPOBAH/ECHO/releases/latest/download/ECHO-x64-setup.exe?build=1.1.7"
                  title="Скачать ECHO для Windows x64 (.exe)"
                  className="flex items-center justify-center gap-2 self-stretch rounded-xl bg-[#6451d6] px-3 py-2.5 font-semibold text-white hover:brightness-110">
                  <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4" />
                  </svg>
                  Скачать приложение
                </a>
                <a href="https://github.com/3ATOHIPOBAH/ECHO" target="_blank" rel="noopener noreferrer"
                  className="px-2 py-1 text-xs text-[#b8bfd3] hover:underline">GitHub ↗</a>
              </div>
            )}
          </nav>
          <div className="flex min-w-0 flex-1 flex-col overflow-y-auto">
            <div className="flex-1">
            {notice && <p role="status" className="px-4 pt-3 text-sm text-[#C8BFED]">{notice}</p>}
            {settings ? <div className="echo-settings-scene echo-voice-scene flex min-h-full flex-col items-center gap-4 p-4 sm:p-8">
              <div className="echo-wave-clip" aria-hidden="true" />
              {signedIn && <AccountSettings key={currentProfile?.id} onProfileSaved={refreshSavedAccounts} />}<SettingsScreen id={preferenceId} light={light} onThemeChange={setLight} />
              <button type="button" className="m-4 rounded-lg bg-[#283247] px-3 py-2" onClick={() => setTestDevices(true)}>Проверка устройств</button>
            </div> : <WelcomeScreen key={accountRevision} onDirect={social.data ? (id,name)=>setPeer([id,name]) : undefined} directUnread={social.data?.unread} unread={unread} onSessionChange={onSessionChange}
              switchingAccount={switchingAccount} onBusyChange={setWelcomeBusy}
              onRoom={entry => {
                if (entry.room.id !== roomId && connection?.livekit && !window.confirm('Выйти из звонка и открыть другой канал?')) return;
                setJump(null);
                openRoom(entry);
              }} />}
            </div>
            {!settings && <footer className="border-t border-[#2b3344] bg-[#151b26] px-4 py-3 text-center text-xs text-[#a6b0c4]">
              <a href={legalDocuments} download="ECHO-documents.zip"
                className="underline decoration-[#716789] underline-offset-2 hover:text-[#e1d9ff]">
                Пользовательское соглашение и документы ECHO · скачать ZIP
              </a>
            </footer>}
          </div>
        </div>
        {testDevices && <DeviceTest microphoneId={values.audioinput==='default'?undefined:values.audioinput} onClose={() => setTestDevices(false)} />}
      </div>
    </div>
    </OpenConversation.Provider>
  );
}
