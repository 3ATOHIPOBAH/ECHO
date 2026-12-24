import { EmailAction } from '../EmailAction';
import {ProfileButton} from '../Community';
import {SafetyActions} from '../Safety';
import { Agreement } from '../Agreement';
import { labels } from '../Social';
import { DiscoveryBadge, ProfileTag } from '../ProfileTag';
import { BirthDateFields, readBirthDate } from '../BirthDateFields';
import { useEffect, useState, type FormEvent } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import echoIcon from '../../../../docs/brand/echo-mark.png';
import './web-sign-in.css';
import { apiClient, serverAddress, saveServerAddress, usesHostedServer, type Friend, type RoomEntry, type RoomInfo, type ChannelInvitation, type ChannelUnread } from '../../services/api';

const field = 'w-full min-w-0 rounded-lg border border-[#2E333B] bg-[#1A1D23] px-4 py-3';
const button = 'rounded-lg bg-[#6C5CE7] px-4 py-3 font-semibold disabled:opacity-50';

function ChatAvatar({id,name}:{id:string;name:string}){
  const [avatar,setAvatar]=useState<string|null>(null);
  useEffect(()=>{
    let active=true;
    apiClient.card(id).then(card=>{if(active)setAvatar(card.avatar);}).catch(()=>undefined);
    return ()=>{active=false;};
  },[id]);
  return <span className="echo-channel-avatar" aria-hidden="true">
    {avatar?<img src={avatar} alt=""/>:Array.from(name)[0]?.toUpperCase()}
  </span>;
}

export function WelcomeScreen({ onDirect, directUnread, onRoom, unread, onSessionChange, switchingAccount, onBusyChange }: {
  onDirect?: (id:string,name:string)=>void;
  directUnread?: [string,string,number][];
  onRoom: (room: RoomEntry) => void; unread: ChannelUnread[]; onSessionChange: (signedIn: boolean) => void;
  switchingAccount: boolean;
  onBusyChange: (busy: boolean) => void;
}) {
  const [server, setServer] = useState(serverAddress);
  const [serverReachable, setServerReachable] = useState(false);
  const [signedIn, setSignedIn] = useState(apiClient.isSignedIn());
  const [registering, setRegistering] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [chatsOpen,setChatsOpen]=useState(false);
  const [friendsReady,setFriendsReady]=useState(false);
  const unreadByFriend=new Map(directUnread?.map(([id,,count])=>[id,count]));
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [invitations, setInvitations] = useState<ChannelInvitation[]>([]);
  const [channels, setChannels] = useState<RoomInfo[]>([]);
  const [inviteLink, setInviteLink] = useState(() => new URLSearchParams(location.hash.slice(1)).get('invite') ?? '');
  const [invitePending, setInvitePending] = useState(false);
  const [friends, setFriends] = useState<Friend[]>([]);

  const chats=friends.filter(friend=>friend.status==='friend')
    .sort((a,b)=>Number(unreadByFriend.has(b.id))-Number(unreadByFriend.has(a.id)));
  useEffect(() => { onSessionChange(signedIn); }, [signedIn, onSessionChange]);

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    const refresh = async () => {
      try {
        const { rooms } = await apiClient.listRooms();
        if (active) setChannels(rooms.filter(room => room.is_permanent));
        const pending = await apiClient.channelInvitations();
        if (active) setInvitations(pending);
        if (friendsOpen || chatsOpen) {
          const list = await apiClient.listFriends();
          if (active) {setFriends(list);setFriendsReady(true);}
        }
      } catch {
        if (active && !apiClient.isSignedIn()) setSignedIn(false);
      }
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [signedIn, friendsOpen, chatsOpen]);

  async function run(action: () => Promise<void>) {
    if (busy || switchingAccount) return;
    setBusy(true);
    onBusyChange(true);
    setError('');
    try { await action(); }
    catch (reason) {
      const timedOut = reason instanceof DOMException && reason.name === 'TimeoutError';
      if (timedOut || reason instanceof TypeError) {
        const hint = serverAddress().startsWith('http://26.')
          ? ' Проверьте подключение к сети Radmin VPN и адрес сервера.'
          : ' Проверьте адрес сервера и подключение к интернету.';
        setError((timedOut ? 'Сервер ECHO не ответил за 10 секунд.' : 'Сервер ECHO недоступен.') + hint);
      } else {
        setError(reason instanceof Error ? reason.message : 'Запрос не выполнен');
      }
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>, action: (fields: FormData) => Promise<void>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void run(() => action(fields));
  }

  async function respond(id: string, accepted: boolean) {
    await apiClient.respondToFriend(id, accepted);
    setFriends(await apiClient.listFriends());
  }

  const webSignIn = !signedIn && !isTauri();

  return (
    <main className={'echo-welcome flex min-h-full items-center justify-center bg-[#101622] p-6 text-white' + (webSignIn ? ' echo-web-sign-in' : signedIn ? ' echo-home' : '')}>
      {signedIn && !webSignIn && <div className="echo-wave-clip" aria-hidden="true" />}
      {webSignIn && <aside className="echo-sign-in-intro">
        <div className="echo-sign-in-brand"><img className="rounded-lg" src={echoIcon} alt="" width="40" height="40" /> ECHO</div>
        <div>
          <p className="echo-sign-in-headline">На связи<br />со своими.</p>
          <p className="echo-sign-in-summary">Голосовые комнаты, чат и демонстрация экрана прямо в браузере.</p>
        </div>
        <div className="echo-sign-in-wave" aria-hidden="true">
          {[18, 30, 22, 46, 34, 60, 84, 56, 106, 72, 48, 68, 34, 46, 26, 34, 18].map((height, index) =>
            <span key={index} style={{ height }} />)}
        </div>
      </aside>}
      <div className={'w-full max-w-md space-y-5' + (webSignIn ? ' echo-sign-in-card' : signedIn ? ' echo-home-card' : '')}>
        <header className="text-center">
          <h1 className="text-3xl font-bold">{webSignIn ? (registering ? 'Создать аккаунт' : 'Войти в ECHO') : signedIn ? 'Общение' : 'ECHO'}</h1>
          <p className="mt-2 text-[#A0A4A8]">{webSignIn ? (registering ? 'Укажите почту, ник и пароль.' : 'Введите почту и пароль.') : signedIn ? null : 'Голосовые комнаты'}</p>
        </header>
        {signedIn ? <>
            {registering && <EmailAction auto />}
            <details open={inviteLink ? true : undefined} className="rounded-lg bg-[#192334] p-3">
              <summary>Приглашение по ссылке</summary>
              <form className="mt-2 flex flex-wrap gap-2" onSubmit={event => submit(event, async () => {
                const entered = inviteLink.trim();
                const token = entered.includes('#invite=')
                  ? new URLSearchParams(new URL(entered).hash.slice(1)).get('invite') : entered;
                if (!token) throw new Error('Вставьте ссылку приглашения ECHO');
                const result = await apiClient.joinChannelLink(token);
                if ('pending' in result) { setInvitePending(true); return; }
                if (location.hash.startsWith('#invite=')) history.replaceState(null, '', location.pathname + location.search);
                onRoom(result);
              })}>
                <input aria-label="Ссылка приглашения" className={field} required value={inviteLink}
                  onChange={event => { setInviteLink(event.target.value); setInvitePending(false); }} />
                <button type="submit" disabled={busy}>Принять приглашение</button>
              </form>
              {invitePending && <p role="status" className="mt-2 text-sm text-[#C8BFED]">Запрос отправлен владельцу канала.</p>}
            </details>
            <form className="flex gap-2" onSubmit={event => submit(event, async fields => {
              onRoom(await apiClient.enterRoomByCode(String(fields.get('code')).trim().toUpperCase()));
            })}>
              <input name="code" aria-label="Код комнаты" placeholder="Код комнаты" className={field}
                pattern="[A-Za-z0-9]{6}" maxLength={6} required />
              <button className={button} disabled={busy}>Войти</button>
            </form>
            <form className="space-y-2" onSubmit={event => submit(event, async fields => {
              const name = String(fields.get('name')).trim();
              if (!name) throw new Error('Укажите название комнаты');
              const permanent = fields.get('permanent') === 'on';
              const { room } = await apiClient.createRoom(name, 20, false, permanent);
              if (permanent) setChannels(previous => [room, ...previous.filter(item => item.id !== room.id)]);
              else onRoom(await apiClient.enterRoom(room.id));
            })}>
              <div className="flex gap-2">
                <input name="name" aria-label="Название комнаты" placeholder="Название комнаты"
                  className={field} maxLength={100} required />
                <button className={button} disabled={busy}>Создать</button>
              </div>
              <label className="echo-home-toggle">
                <input name="permanent" type="checkbox" role="switch" />
                <span aria-hidden="true" /> Постоянный канал
              </label>
            </form>
            {!!invitations.length && <section aria-label="Приглашения" className="space-y-2">
              <h2 className="font-semibold">Приглашения</h2>
              {invitations.map(invite => <div key={invite.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-[#192334] p-3">
                <span className="min-w-0 flex-1 break-words"><strong>{invite.name}</strong><br/><small>От <span style={{color: invite.inviter_color ?? undefined}}>{invite.inviter}</span></small></span>
                <button type="button" disabled={busy} onClick={() => void run(async () => onRoom(await apiClient.enterRoom(invite.id)))}>Войти</button>
                <button type="button" disabled={busy} onClick={() => void run(async () => {
                  await apiClient.dismissInvitation(invite.id);
                  setInvitations(current => current.filter(item => item.id !== invite.id));
                })}>Отклонить</button>
              </div>)}
            </section>}
        </> : <>
          {!usesHostedServer && <details className="rounded-lg bg-[#1A1D23] p-3">
            <summary className="cursor-pointer">Сервер ECHO</summary>
            <form className="mt-2 flex flex-wrap gap-2" onSubmit={event => submit(event, async () => {
              setServerReachable(false);
              saveServerAddress(server);
              setServer(serverAddress());
              onSessionChange(false);
              await apiClient.checkServer();
              setServerReachable(true);
            })}>
              <input aria-label="Адрес сервера ECHO" value={server} onChange={event => {
                setServerReachable(false);
                setServer(event.target.value);
              }} className={field} />
              <button className={button} disabled={busy}>Сохранить и проверить</button>
            </form>
            {serverReachable && <p role="status" className="mt-2 text-sm text-green-300">Сервер ECHO отвечает.</p>}
          </details>}
          <form className="space-y-3" onSubmit={event => submit(event, async fields => {
            const email = String(fields.get('email')).trim();
            const password = String(fields.get('password'));
            if (registering) await apiClient.register(email, String(fields.get('username')).trim(), password, readBirthDate(fields));
            await apiClient.login(email, password, fields.has('remember'));
            setSignedIn(true);
          })}>
            {webSignIn && <label htmlFor="echo-email">Почта</label>}
            <input id="echo-email" name="email" type="email" aria-label="Почта" placeholder={webSignIn ? 'name@example.com' : 'Почта'} autoComplete="email" className={field} required />
            {registering && <>
              {webSignIn && <label htmlFor="echo-username">Ник</label>}
              <input id="echo-username" name="username" aria-label="Ник" placeholder="Ник" autoComplete="username" className={field} required />
              <BirthDateFields />
            </>}
            {webSignIn && <label htmlFor="echo-password">Пароль</label>}
            <div className="relative">
              <input id="echo-password" name="password" type={showPassword ? 'text' : 'password'} aria-label="Пароль" placeholder="Пароль"
                autoComplete={registering ? 'new-password' : 'current-password'} className={field + ' pr-28'} required />
              <button type="button" aria-pressed={showPassword}
                className="absolute inset-y-0 right-3 text-sm text-[#D2D5DB]"
                onClick={() => setShowPassword(value => !value)}>
                {showPassword ? 'Скрыть' : 'Показать'}
              </button>
            </div>
            <div className="echo-sign-in-actions">
              {registering && <Agreement />}
              <label className="echo-home-toggle justify-self-start text-[#C3B9D7]">
                <input name="remember" type="checkbox" role="switch" />
                <span aria-hidden="true" /> Сохранить вход
              </label>
              <div className="grid gap-3">
                <button type="submit" className={button + ' echo-sign-in-submit'} disabled={busy || switchingAccount}>
                  {busy || switchingAccount ? 'Подождите…' : registering ? 'Зарегистрироваться' : 'Войти в ECHO'}
                </button>
                <button type="button" className={button + ' echo-sign-in-switch'} disabled={busy || switchingAccount}
                  onClick={() => {setRegistering(!registering); setShowPassword(false); setError('');}}>
                  {registering ? 'У меня есть аккаунт' : 'Создать аккаунт'}
                </button>
              </div>
            </div>
          </form>
          {!registering && <EmailAction reset />}
        </>}
        {error && <p role="alert" className="text-sm text-[#FF737F]">{error}</p>}
      </div>
      {signedIn && <aside className="echo-home-sidebar" aria-label="Друзья, чаты и каналы">
        <details className="echo-friends-menu" onToggle={event => setFriendsOpen(event.currentTarget.open)}>
          <summary>Друзья</summary>
          <div className="mt-3 space-y-3">
            <form className="flex flex-wrap gap-2" onSubmit={event => submit(event, async fields => {
              await apiClient.requestFriend(String(fields.get('username')).trim());
              setFriends(await apiClient.listFriends());
            })}>
              <input name="username" placeholder="Точный ник" aria-label="Ник друга" className={field} required />
              <button className={button} disabled={busy}>Добавить</button>
            </form>
            {!friends.length && <p className="text-sm text-[#A0A4A8]">Друзей и заявок пока нет.</p>}
            {friends.map(friend => <div key={friend.id} className="flex flex-wrap items-center gap-3 rounded-lg bg-[#1A1D23] p-3">
              <ProfileButton id={friend.id} name={friend.username}><strong style={{color: friend.nickname_color ?? undefined}}><DiscoveryBadge text={friend.discovery_badge} /> <ProfileTag text={friend.annual_badge} color={friend.annual_badge_color} />{" "}{friend.username}</strong></ProfileButton>
              <ProfileTag text={friend.tag_text} color={friend.tag_color} />
              <span className="text-sm text-[#A0A4A8]">{friend.status === 'friend' ? friend.custom_status || labels[friend.presence ?? 'offline'] : friend.status === 'incoming' ? 'Входящая заявка' : 'Заявка отправлена'}</span>
              {friend.status === 'friend' && onDirect && <button type="button" className="rounded-xl bg-violet-500/25 px-3 py-2 text-sm"
                onClick={()=>onDirect(friend.id,friend.username)}>Написать {directUnread?.find(([id])=>id===friend.id)?.[2] || ''}</button>}
              <SafetyActions id={friend.id} name={friend.username}/>
              {friend.status === 'incoming' &&
                <button type="button" disabled={busy} onClick={() => void run(() => respond(friend.id, true))}>Принять</button>}
              <button type="button" disabled={busy} onClick={() => void run(() => respond(friend.id, false))}>
                {friend.status === 'friend' ? 'Удалить' : friend.status === 'incoming' ? 'Отклонить' : 'Отозвать'}
              </button>
            </div>)}
          </div>
        </details>
        <details className="echo-friends-menu" onToggle={event=>setChatsOpen(event.currentTarget.open)}>
          <summary>Чаты{directUnread?.length ? ' · '+directUnread.reduce((sum,row)=>sum+row[2],0) : ''}</summary>
          <div className="mt-3 max-h-[42dvh] space-y-2 overflow-y-auto">
            {!chats.length && <p className="text-sm opacity-75">{friendsReady?'Здесь появятся чаты с друзьями':'Загрузка…'}</p>}
            {chatsOpen && chats.map(friend=>{
              const count=unreadByFriend.get(friend.id);
              return <button key={friend.id} type="button" className="echo-channel-item"
                disabled={!onDirect || busy} onClick={()=>onDirect?.(friend.id,friend.username)}>
                <ChatAvatar id={friend.id} name={friend.username}/>
                <span className="min-w-0 flex-1 text-left">
                  <strong className="block truncate">{friend.username}</strong>
                  <span className="text-xs opacity-70">{labels[friend.presence ?? 'offline']}</span>
                </span>
                {!!count && <span className="rounded-full bg-violet-600 px-2 py-1 text-xs text-white">{count}</span>}
              </button>;
            })}
          </div>
        </details>
        <section aria-label="Постоянные каналы" className="echo-channel-list space-y-2">
          <h2 className="font-semibold">Постоянные каналы</h2>
          {!channels.length && <p className="text-sm text-[#A0A4A8]">Каналов пока нет.</p>}
          {channels.map(channel => <button key={channel.id} type="button" disabled={busy}
            onClick={() => void run(async () => onRoom(await apiClient.enterRoom(channel.id)))}
            className="echo-channel-item">
            <span className="echo-channel-avatar" aria-hidden="true">
              {channel.avatar ? <img src={channel.avatar} alt="" /> : Array.from(channel.name).slice(0, 2).join('').toUpperCase()}
            </span>
            <span className="min-w-0 flex-1">
              <strong className="echo-channel-name">{channel.name}</strong>
              {channel.description && <span className="echo-channel-description">{channel.description}</span>}
            </span>
            {unread.filter(entry => entry.id === channel.id).map(entry => <span key={entry.id}
              className="shrink-0 rounded bg-[#443963] px-2 text-sm text-white">
              <span aria-label={`Непрочитанных: ${entry.unread}`}>{entry.unread}</span>
              {entry.mentions > 0 && <span className="ml-1 text-[#FFC8DE]" aria-label={`Упоминаний и ответов: ${entry.mentions}`}>@{entry.mentions}</span>}
            </span>)}
          </button>)}
        </section>
      </aside>}
    </main>
  );
}
