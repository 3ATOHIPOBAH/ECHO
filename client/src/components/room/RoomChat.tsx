import {styledEmoji} from '../EmojiStyle';
import {usePreferences} from '../../hooks/preferences';
import {Poll,PollCreator,ProfileButton} from '../Community';
import {SafetyActions} from '../Safety';
import { DiscoveryBadge, ProfileTag } from '../ProfileTag';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { apiClient, ApiError, type PublicProfile, type RoomMessage } from '../../services/api';
import { ChatPhoto, photoType } from './ChatPhoto';

const FILE_LIMIT = 5 * 1024 * 1024;

async function compressPhoto(file: File): Promise<File> {
  if (!/\.(jpe?g|png)$/i.test(file.name) || !['image/jpeg', 'image/png'].includes(file.type)) return file;
  let bitmap: ImageBitmap | undefined;
  try {
    if (file.type === 'image/png') {
      // Animated PNG files contain acTL before the first image frame.
      const bytes = new DataView(await file.arrayBuffer());
      for (let offset = 8; offset + 12 <= bytes.byteLength; offset += bytes.getUint32(offset) + 12) {
        const chunk = bytes.getUint32(offset + 4);
        if (chunk === 0x6163544c) return file;
        if (chunk === 0x49444154) break;
      }
    }
    const image = new Image();
    const url = URL.createObjectURL(file);
    try {
      image.src = url;
      await image.decode();
      if (image.naturalWidth * image.naturalHeight > 24000000) return file;
      bitmap = await createImageBitmap(file);
    } finally {
      URL.revokeObjectURL(url);
    }
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) return file;
    context.drawImage(bitmap, 0, 0);
    const webp = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', 0.9));
    if (!webp || webp.type !== 'image/webp' || !webp.size || webp.size >= file.size) return file;
    return new File([webp], file.name.replace(/\.[^.]+$/, '.webp'), {type: webp.type});
  } catch {
    return file;
  } finally {
    bitmap?.close();
  }
}

function encodeFile(file: File): Promise<{name: string; base64: string}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.onload = () => {
      const encoded = String(reader.result);
      resolve({name: file.name, base64: encoded.slice(encoded.indexOf(',') + 1)});
    };
    reader.readAsDataURL(file);
  });
}

function linkify(text: string, style:string, confirmLink: (url: string) => void) {
  return text.split(/(https?:\/\/[^\s<>"']+)/gi).map((part, index) => {
    if (index % 2 === 0) return styledEmoji(part,style);
    const trimmed = part.replace(/[.,!?;:]+$/, '');
    try {
      const url = new URL(trimmed);
      if (url.username || url.password || !['https:', 'http:'].includes(url.protocol)) return part;
      return <span key={index}><button type="button" className="echo-message-link break-all text-left text-[#BFBAFF] underline"
        onClick={() => confirmLink(url.href)}>{trimmed}</button>{part.slice(trimmed.length)}</span>;
    } catch { return part; }
  });
}

function merge(messages: RoomMessage[], incoming: RoomMessage[]) {
  return [...new Map([...messages, ...incoming].map(message => [message.id, message])).values()]
    .sort((a, b) => a.id - b.id);
}

export function RoomChat({directName, onCloseDirect, id, channel, visible, accountId, jump, onNewMessages, profiles, onOpenProfile}: {
  directName?:string; onCloseDirect?:()=>void;
  id: string; channel: boolean; visible: boolean; accountId: string;
  jump: {id: number; sequence: number} | null;
  onNewMessages: (roomId: string, messages: RoomMessage[]) => void;
  profiles: Record<string, PublicProfile>;
  onOpenProfile: () => void;
}) {
  const [blockRevision,setBlockRevision]=useState(0);
  useEffect(()=>{
    const reset=()=>{setMessages([]);setReply(null);setBlockRevision(n=>n+1);};
    window.addEventListener('echo-blocks',reset);
    return ()=>window.removeEventListener('echo-blocks',reset);
  },[]);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [reply, setReply] = useState<RoomMessage | null>(null);
  const [highlighted, setHighlighted] = useState<number | null>(null);
  const composer = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (!file || !photoType(file.name)) { setPreview(''); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function attach(selected: File) {
    if (!selected.size || selected.size > FILE_LIMIT) {
      setActionError('Размер файла должен быть от 1 байта до 5 МБ');
      return;
    }
    setActionError('');
    setFile(selected);
  }

  const [downloadId, setDownloadId] = useState<number | null>(null);
  const [link, setLink] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (link && !dialog.current?.open) dialog.current?.showModal();
  }, [link]);

  async function download(message: RoomMessage) {
    if (downloadId !== null || !message.attachment_name) return;
    setDownloadId(message.id);
    setActionError('');
    try {
      const blob = await apiClient.roomAttachment(id, message.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = message.attachment_name;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    } catch { setActionError('Не удалось скачать файл'); }
    finally { setDownloadId(null); }
  }

  async function openLink() {
    try {
      if (isTauri()) await invoke('open_chat_link', {url: link});
      else window.open(link, '_blank', 'noopener,noreferrer');
      dialog.current?.close();
    } catch { dialog.current?.close(); setActionError('Не удалось открыть ссылку'); }
  }
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [loadError, setLoadError] = useState('');
  const {values:{emoji:emojiStyle}}=usePreferences(accountId);
  const [actionError, setActionError] = useState('');
  const viewport = useRef<HTMLDivElement>(null);
  const shouldFollow = useRef(!jump);
  const [target, setTarget] = useState<number | null>(null);
  const lastRead = useRef(0);
  const newest = messages[messages.length - 1]?.id;
  const lastReported = useRef<number | null>(null);
  const direct = id.startsWith('dm:');
  const [pinJump,setPinJump]=useState<{id:number} | null>(null);
  useEffect(()=>setPinJump(null),[jump,id]);
  const [pinsOpen,setPinsOpen]=useState(false);
  const [pins,setPins]=useState<RoomMessage[]>([]);
  const [pinsLoaded,setPinsLoaded]=useState(false);
  const [pinsRevision,setPinsRevision]=useState(0);
  useEffect(()=>{
    if (!pinsOpen || !visible) return;
    let active=true;
    async function refreshPins() {
      try {
        const batch=await apiClient.roomMessages(id,undefined,true);
        if (active) {setPins(batch.reverse());setPinsLoaded(true);}
      } catch {
        if (active) {setPins([]);setPinsOpen(false);setActionError('Не удалось загрузить закреплённые сообщения');}
      }
    }
    void refreshPins();
    const timer=setInterval(refreshPins,5000);
    return ()=>{active=false;clearInterval(timer);};
  },[id,visible,pinsOpen,pinsRevision,blockRevision]);
  const [menu, setMenu] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [edited, setEdited] = useState('');
  const [typing, setTyping] = useState<string[]>([]);
  const typedAt = useRef(0);
  const seen = useRef(newest);
  seen.current = newest;
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    let pending = false;
    const pulse = async () => {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const names = await apiClient.pulse(id, Date.now() - typedAt.current < 2200, direct && shouldFollow.current ? seen.current : undefined);
        if (active) setTyping(names);
      } catch { if (active) setTyping([]); }
      finally { pending = false; }
    };
    void pulse();
    const timer = window.setInterval(pulse, 2000);
    return () => {active = false; clearInterval(timer);};
  }, [visible, id, direct]);

  async function change(message: RoomMessage, action: 'react'|'edit'|'delete'|'vote'|'pin'|'unpin', value = '') {
    if (sending || (action === 'delete' && !window.confirm('Удалить сообщение для всех?'))) return;
    setSending(true);
    setActionError('');
    try {
      await apiClient.changeMessage(id, message.id, action, value);
      setMenu(null);
      if (action==='pin' || action==='unpin' || action==='delete') setPinsRevision(n=>n+1);
      setEditing(null);
      if (action === 'delete' && reply?.id === message.id) setReply(null);
      const batch = await apiClient.roomMessages(id, message.id + 1);
      setMessages(items => merge(items, batch));
    } catch (reason) {setActionError(reason instanceof Error ? reason.message : 'Не удалось изменить сообщение');}
    finally {setSending(false);}
  }
  const askingAi = !direct && /^\s*\/ai(?:\s|$)/u.test(draft);

  const reportLatest = useCallback((batch: RoomMessage[]) => {
    const newestId = batch[batch.length - 1]?.id ?? 0;
    const previous = lastReported.current;
    lastReported.current = Math.max(previous ?? 0, newestId);
    if (previous !== null && newestId > previous) {
      onNewMessages(id, batch.filter(message => message.id > previous));
    }
  }, [id, onNewMessages]);

  useEffect(() => {
    let active = true;
    let pending = false;
    let first = true;
    async function refresh() {
      if (!active || pending) return;
      pending = true;
      try {
        const batch = await apiClient.roomMessages(id);
        if (!active) return;
        reportLatest(batch);
        setReply(current => {
          if (!current) return null;
          const latest = batch.find(item => item.id === current.id);
          return latest?.deleted ? null : latest ?? current;
        });
        setMessages(current => merge(current, batch));
        setLoadError('');
        if (first) setHasOlder(batch.length === 50);
        first = false;
      } catch (reason) {
        if (active && direct && reason instanceof ApiError && [401,403,404].includes(reason.status)) {
          setMessages([]); setReply(null); setTyping([]);
        }
        if (active) setLoadError(direct && reason instanceof ApiError && reason.status === 403
          ? 'Переписка доступна только друзьям' : 'Историю чата не удалось обновить');
      } finally { pending = false; }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2500);
    return () => {active = false; window.clearInterval(timer);};
  }, [id, reportLatest, direct, blockRevision]);

  useEffect(() => {
    const pane = viewport.current;
    if (visible && pane && shouldFollow.current) pane.scrollTop = pane.scrollHeight;
  }, [newest, visible]);

  useEffect(() => {
    const destination = pinJump ?? jump;
    if (!destination) return;
    let active = true;
    shouldFollow.current = false;
    void apiClient.roomMessages(id, destination.id + 1).then(batch => {
      if (!active) return;
      if (!batch.some(message => message.id === destination.id)) {
        setActionError('Сообщение больше недоступно');
        return;
      }
      setMessages(current => merge(current, batch));
      setTarget(destination.id);
    }).catch(() => { if (active) setActionError('Не удалось открыть сообщение'); });
    return () => {active = false;};
  }, [id, jump, pinJump]);

  useEffect(() => {
    if (target === null || !visible) return;
    const element = document.getElementById(`echo-message-${id}-${target}`);
    if (element) {
      element.scrollIntoView({block: 'center'});
      setHighlighted(target);
      setTarget(null);
    }
  }, [target, visible, id]);

  useEffect(() => {
    if (!channel || !visible || !newest) return;
    let pending = false;
    async function markVisibleMessages() {
      if (!newest || newest <= lastRead.current || pending || !shouldFollow.current || document.hidden) return;
      pending = true;
      try {
        await apiClient.markChannelRead(id, newest);
        lastRead.current = Math.max(lastRead.current, newest);
      } catch {
        // Retry on the next poll if the request was interrupted.
      } finally { pending = false; }
    }
    void markVisibleMessages();
    const timer = window.setInterval(() => void markVisibleMessages(), 2500);
    return () => window.clearInterval(timer);
  }, [channel, id, newest, visible]);

  useEffect(() => {
    if (highlighted === null) return;
    const timer = window.setTimeout(() => setHighlighted(null), 1800);
    return () => window.clearTimeout(timer);
  }, [highlighted]);

  function jumpToMessage(messageId: number) {
    document.getElementById(`echo-message-${id}-${messageId}`)?.scrollIntoView({block: 'nearest'});
    setHighlighted(messageId);
  }

  function mention(username: string) {
    const input = composer.current;
    const start = input?.selectionStart ?? draft.length;
    const end = input?.selectionEnd ?? start;
    const leadingSpace = start > 0 && !/\s/u.test(draft[start - 1]) ? ' ' : '';
    const insertion = `${leadingSpace}@${username} `;
    const next = draft.slice(0, start) + insertion + draft.slice(end);
    if (next.length > 2000) return;
    setDraft(next);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(start + insertion.length, start + insertion.length);
    });
  }

  async function older() {
    if (loadingOlder || !messages.length) return;
    setLoadingOlder(true);
    setActionError('');
    try {
      const pane = viewport.current;
      const batch = await apiClient.roomMessages(id, messages[0].id);
      const oldHeight = pane?.scrollHeight ?? 0;
      const oldTop = pane?.scrollTop ?? 0;
      setMessages(current => merge(current, batch));
      setHasOlder(batch.length === 50);
      requestAnimationFrame(() => { if (pane) pane.scrollTop = oldTop + pane.scrollHeight - oldHeight; });
    } catch { setActionError('Не удалось загрузить старые сообщения'); }
    finally { setLoadingOlder(false); }
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if ((!body && !file) || sending) return;
    setSending(true);
    setActionError('');
    try {
      await apiClient.sendRoomMessage(id, body, file ? await encodeFile(await compressPhoto(file)) : undefined, reply?.id);
      setReply(null);
      setFile(null);
      setDraft('');
      typedAt.current = 0;
      shouldFollow.current = true;
      const incoming = await apiClient.roomMessages(id);
      reportLatest(incoming);
      setMessages(current => merge(current, incoming));
    } catch (reason) { setActionError(reason instanceof Error ? reason.message : 'Не удалось отправить сообщение'); }
    finally { setSending(false); }
  }

  return <section onDragOver={event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      setDragging(true);
    }} onDragLeave={event => {
      if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
    }} onDrop={event => {
      event.preventDefault();
      setDragging(false);
      if (sending) return;
      if (file) return setActionError('Сначала уберите текущее вложение');
      if (event.dataTransfer.files.length !== 1) return setActionError('Перетащите один файл за раз');
      attach(event.dataTransfer.files[0]);
    }} className="echo-room-chat relative flex h-full min-h-0 min-w-0 flex-col border-l border-[#2B3344] bg-[#151B26]" aria-label="Чат">
    {dragging && <div className="pointer-events-none absolute inset-2 z-20 grid place-items-center rounded-2xl border-2 border-dashed border-violet-300 bg-[#23194bed] text-white">Отпустите файл · до 5 МБ</div>}
    <header className="flex items-center justify-between border-b border-[#2B3344] px-4 py-3">
      <h2 className="min-w-0 truncate text-sm font-semibold">{direct ? directName : channel ? 'Чат канала' : 'Чат комнаты'}</h2>
      <button type="button" className="ml-auto mr-2 rounded-xl bg-violet-400/15 px-2 py-1 text-xs"
        aria-expanded={pinsOpen} onClick={()=>{setPinsLoaded(false);setPins([]);setPinsOpen(!pinsOpen);}}>Закрепы</button>
      <PollCreator id={id}/>
      {direct && <button type="button" className="ml-2 h-8 w-8 shrink-0 text-xl" aria-label="Закрыть переписку" onClick={onCloseDirect}>×</button>}
    </header>
    {pinsOpen && <div className="echo-pop max-h-48 shrink-0 overflow-y-auto border-b border-violet-400/20 bg-violet-400/10 p-2 text-sm">
      {!pinsLoaded ? 'Загрузка…' : !pins.length ? 'Пока нет закреплённых сообщений' : pins.map(pin=>
        <div key={pin.id} className="flex items-center gap-2">
          <button type="button" className="min-w-0 flex-1 rounded-xl p-2 text-left hover:bg-violet-400/15" onClick={()=>{
            setPinsOpen(false);
            setPinJump({id:pin.id});
          }}>
            <strong className="block truncate">{pin.username}</strong>
            <span className="block truncate">{pin.body || pin.attachment_name || 'Опрос'}</span>
          </button>
          {pin.can_pin && <button type="button" disabled={sending} className="p-2 text-xs" onClick={()=>void change(pin,'unpin')}>Открепить</button>}
        </div>)}
    </div>}
    <div ref={viewport} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" onScroll={event => {
      const pane = event.currentTarget;
      shouldFollow.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 72;
    }}>
      {hasOlder && <button className="text-xs text-[#C8BFED]" onClick={() => void older()} disabled={loadingOlder}>Загрузить предыдущие</button>}
      {!messages.length && !loadError && <p className="text-sm text-[#A6B0C4]">Пока нет сообщений.</p>}
      {messages.map(message => {
        if (message.deleted) return <p key={message.id} className="px-2 text-xs italic opacity-60">Сообщение удалено</p>;
        const reactions: [string,string][] = JSON.parse(message.reactions || '[]');
        const mine = Boolean(accountId) && message.user_id === accountId;
        const profile = message.user_id ? profiles[message.user_id] : undefined;
        const username = profile?.username ?? message.username;
        const nameColor = profile ? profile.nickname_color : message.nickname_color;
        const replyId = message.reply_to;
        const photo = message.attachment_name && photoType(message.attachment_name);
        const quoted = message.reply_body || message.reply_attachment_name || 'Сообщение';
        const quoteClass = 'mt-1 block w-full min-w-0 overflow-hidden rounded border-l-2 border-[#8976D7] bg-[#191A2A] px-2 py-1 text-left text-xs';
        return <div key={message.id} className="echo-chat-message space-y-2">
          <article id={`echo-message-${id}-${message.id}`} aria-label={`Сообщение от ${username}`}
            className={direct ? 'echo-dm-line '+(reply?.id===message.id || highlighted===message.id?'echo-dm-mark':'') : (photo ? 'w-80 ' : 'w-fit ') + 'min-w-28 max-w-[88%] rounded-lg px-3 py-2 ' +
              (mine ? 'ml-auto bg-[#30274A] ' : 'mr-auto bg-[#1D2535] ') +
              (reply?.id === message.id || highlighted === message.id ? 'ring-2 ring-[#B9A6FF]' : '')}>
            <div className="flex flex-wrap items-baseline gap-x-2">
              {mine ? <button type="button" aria-label="Открыть свой профиль" title="Открыть свой профиль"
                data-frame={profile?.frame} className="echo-message-avatar"
                onClick={onOpenProfile}>
                {profile?.avatar ? <img src={profile.avatar} alt="" className="h-full w-full object-cover" /> : Array.from(username)[0]?.toUpperCase()}
              </button> : message.user_id && <ProfileButton id={message.user_id} name={username} className="echo-message-avatar">
                {profile?.avatar?<img data-frame={profile.frame} src={profile.avatar} alt="" className="h-full w-full rounded-full object-cover"/>:username[0]}
              </ProfileButton>}
              {!direct && <><DiscoveryBadge text={message.discovery_badge} /> <ProfileTag text={message.annual_badge} color={message.annual_badge_color} /></>}
              {channel && accountId && !mine ? <button type="button" disabled={sending || askingAi}
                title="Упомянуть в сообщении" aria-label={`Упомянуть ${username}`}
                className="break-all text-xs font-bold text-[#DBD2FF] hover:underline"
                style={{color: nameColor ?? undefined}} onClick={() => mention(username)}>
                {username}
              </button> : <strong className="break-all text-xs text-[#DBD2FF]" style={{color: nameColor ?? undefined}}>
                {username}
              </strong>}
              {!direct && <ProfileTag text={message.tag_text} color={message.tag_color} />}
              {message.pinned && <span className="text-xs" title="Закреплено">📌</span>}
              <time className="text-[11px] text-[#A6B0C4]" dateTime={message.created_at}>
                {new Date(message.created_at).toLocaleString('ru-RU', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'})}
              </time>
              {!direct && <button type="button" className="echo-reply-button ml-auto px-1 text-xs text-[#C8BFED]"
                aria-label={`Ответить на сообщение от ${username}`} disabled={sending}
                onClick={() => {setReply(message); composer.current?.focus();}}>Ответить</button>}
              <button type="button" className="rounded-lg px-2 text-lg hover:bg-violet-400/20" aria-label="Действия с сообщением"
                aria-expanded={menu === message.id} onClick={() => setMenu(menu === message.id ? null : message.id)}>⋯</button>
            </div>
            {replyId != null && (() => {
              const contents = <>
                <strong className="block truncate" style={{color: message.reply_color ?? undefined}}>
                  {message.reply_username ?? 'Участник'}
                </strong>
                <span className="block truncate text-[#C4C9D8]">{styledEmoji(quoted,emojiStyle)}</span>
              </>;
              return messages.some(item => item.id === replyId)
                ? <button type="button" className={quoteClass} onClick={() => jumpToMessage(replyId)}>{contents}</button>
                : <blockquote className={quoteClass}>{contents}</blockquote>;
            })()}
            {editing === message.id ? <form className="mt-2 space-y-2" onSubmit={event => {event.preventDefault(); void change(message,'edit',edited.trim());}}>
              <textarea aria-label="Редактировать сообщение" autoFocus value={edited} maxLength={2000}
                className="w-full rounded-xl bg-[#172034] p-2 text-white" onChange={event => setEdited(event.target.value)} />
              <button disabled={sending || !edited.trim()} className="mr-3 text-sm">Сохранить</button>
              <button type="button" onClick={() => setEditing(null)}>Отмена</button>
            </form> : message.body && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#ECEDF5]">
              {linkify(message.body, emojiStyle, setLink)}
              {message.edited && <small className="ml-1 opacity-60">изменено</small>}
            </p>}
            {message.poll && <Poll message={message} vote={i=>void change(message,"vote",String(i))}/>}
            {message.attachment_name && photo &&
              <ChatPhoto roomId={id} messageId={message.id} name={message.attachment_name} type={photo} />}
            {message.attachment_name && (!direct || !photo || menu===message.id) && <button type="button" disabled={downloadId !== null}
              className="mt-2 block max-w-full rounded-lg border border-[#354157] bg-[#192334] px-3 py-2 text-left text-sm"
              onClick={() => void download(message)}>
              <span className="block break-all text-[#DDD6FE]">{message.attachment_name}</span>
              <span className="block text-xs text-[#A6B0C4]">{downloadId === message.id ? 'Скачивание…' :
                `Скачать · ${((message.attachment_size ?? 0) / 1024).toFixed(1)} КБ`}</span>
            </button>}
            <div className={'flex flex-wrap items-center gap-1' + (menu===message.id?' echo-pop':'')}>
              {['👍','❤️','😂','🔥','😮','😢'].map(emoji => {
                const votes = reactions.filter(([symbol]) => symbol === emoji);
                const selected = votes.some(([, voter]) => voter === accountId);
                if (!votes.length && menu !== message.id) return null;
                return <button key={emoji} type="button" disabled={sending} aria-pressed={selected}
                  className={'mt-1 rounded-full border px-2 py-1 text-xs ' + (selected ? 'border-violet-400 bg-violet-400/30' : 'border-violet-300/20')}
                  onClick={() => void change(message,'react',emoji)}>{styledEmoji(emoji,emojiStyle)} {votes.length || ''}</button>;
              })}
              {!mine && menu===message.id && message.user_id && <SafetyActions id={message.user_id} name={username} room={id} message={message.id}/>}
              {direct && menu===message.id && <button type="button" className="p-1 text-xs" disabled={sending}
                onClick={()=>{setReply(message);setMenu(null);composer.current?.focus();}}>Ответить</button>}
              {menu === message.id && message.can_pin && <button type="button" disabled={sending} className="echo-pop p-1 text-xs"
                onClick={()=>void change(message,message.pinned?'unpin':'pin')}>{message.pinned?'Открепить':'Закрепить'}</button>}
              {mine && menu === message.id && <>
                {!message.ai_reply && !message.poll && <button type="button" className="p-1 text-xs" onClick={() => {
                  setEdited(message.body);setEditing(message.id);setMenu(null);
                }}>Изменить</button>}
                <button type="button" className="p-1 text-xs text-red-300" disabled={sending}
                  onClick={() => void change(message,'delete')}>Удалить</button>
              </>}
            </div>
          </article>
          {message.ai_reply && <article className="mr-auto w-fit max-w-[88%] rounded-lg border-l-2 border-[#8976D7] bg-[#1D2535] px-3 py-2">
            <strong className="text-xs text-[#DBD2FF]">ECHO AI</strong>
            <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#ECEDF5]">
              {linkify(message.ai_reply, emojiStyle, setLink)}
            </p>
          </article>}
        </div>;
      })}
    </div>
    {typing.length > 0 && <p className="truncate px-3 py-1 text-xs text-[#b8a8fa]">{typing.join(', ')} {typing.length === 1 ? 'печатает…' : 'печатают…'}</p>}
    {(actionError || loadError) && <p role="alert" className="px-3 text-xs text-red-300">{actionError || loadError}</p>}
    {reply && <div className="mx-3 flex items-center gap-2 rounded border-l-2 border-[#8976D7] bg-[#20263B] px-3 py-1 text-sm">
      <div className="min-w-0 flex-1">
        <strong className="block truncate" style={{color: reply.nickname_color ?? undefined}}>Ответ {reply.username}</strong>
        <span className="block truncate text-xs text-[#C4C9D8]">{styledEmoji(reply.body || reply.attachment_name || 'Сообщение',emojiStyle)}</span>
      </div>
      <button type="button" aria-label="Отменить ответ" disabled={sending}
        onClick={() => setReply(null)} className="px-2 text-lg">×</button>
    </div>}
    {file && <div className="flex justify-between gap-2 px-3 py-2 text-xs">
      {preview && <img className="h-16 w-16 shrink-0 rounded-lg object-contain" src={preview} alt="Предпросмотр вложения" />}
      <span className="min-w-0 flex-1 truncate self-center">{file.name}</span>
      <button type="button" disabled={sending} onClick={() => setFile(null)}>Убрать файл</button>
    </div>}
    {askingAi && <p className="px-3 py-1 text-xs text-[#A6B0C4]">
      {sending ? 'ECHO AI отвечает…' : 'Текст после /ai отправляется в IO Intelligence (модель NVIDIA Nemotron). Ответ увидят участники комнаты.'}
    </p>}
    <form className="flex gap-2 border-t border-[#2B3344] p-3" onSubmit={event => void send(event)}>
      <label className="echo-file-button flex cursor-pointer items-center justify-center rounded-lg bg-[#283247] px-3 py-2" title="Прикрепить файл до 5 МБ">
        <span aria-hidden="true">＋</span>
        <input type="file" className="sr-only" aria-label="Прикрепить файл" disabled={sending} onChange={event => {
          const selected = event.target.files?.[0];
          event.target.value = '';
          if (selected) attach(selected);
        }} />
      </label>
      <input onPaste={event => {
        const files = event.clipboardData.files;
        if (!files.length) return;
        event.preventDefault();
        if (files.length > 1) return setActionError('Вставьте один файл за раз');
        if (file) return setActionError('Сначала уберите текущее вложение');
        attach(files[0]);
      }} ref={composer} className="min-w-0 flex-1 rounded-lg bg-[#252E40] px-3 py-2 text-sm" aria-label="Сообщение" enterKeyHint="send"
        value={draft} disabled={sending} maxLength={2000} placeholder={direct ? 'Написать ' + (directName || 'сообщение') : channel ? "Сообщение, @ник или /ai вопрос" : "Сообщение или /ai вопрос"} onChange={event => {setDraft(event.target.value); typedAt.current = event.target.value.trim() ? Date.now() : 0;}} />
      <button className="rounded-lg bg-[#7056C8] px-3 text-sm disabled:opacity-40" disabled={(!draft.trim() && !file) || sending}>Отправить</button>
    </form>
    <dialog ref={dialog} onClose={() => setLink('')} aria-labelledby="echo-link-title"
      className="w-full max-w-md rounded-xl border border-[#354157] bg-[#192334] p-5 text-white backdrop:bg-black/70">
      <h3 id="echo-link-title" className="font-semibold">Открыть ссылку в браузере?</h3>
      <p className="my-3 max-h-32 overflow-auto break-all text-sm text-[#BFBAFF]">{link}</p>
      <div className="flex justify-end gap-3">
        <button type="button" autoFocus onClick={() => dialog.current?.close()}>Отмена</button>
        <button type="button" className="rounded-lg bg-[#7056C8] px-3 py-2" onClick={() => void openLink()}>Открыть</button>
      </div>
    </dialog>
  </section>;
}
