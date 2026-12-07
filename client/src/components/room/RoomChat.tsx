import { useEffect, useRef, useState, type FormEvent } from 'react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { apiClient, type RoomMessage } from '../../services/api';

const FILE_LIMIT = 5 * 1024 * 1024;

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

function linkify(text: string, confirmLink: (url: string) => void) {
  return text.split(/(https?:\/\/[^\s<>"']+)/gi).map((part, index) => {
    if (index % 2 === 0) return part;
    const trimmed = part.replace(/[.,!?;:]+$/, '');
    try {
      const url = new URL(trimmed);
      if (url.username || url.password || !['https:', 'http:'].includes(url.protocol)) return part;
      return <span key={index}><button type="button" className="break-all text-left text-[#BFBAFF] underline"
        onClick={() => confirmLink(url.href)}>{trimmed}</button>{part.slice(trimmed.length)}</span>;
    } catch { return part; }
  });
}

function merge(messages: RoomMessage[], incoming: RoomMessage[]) {
  return [...new Map([...messages, ...incoming].map(message => [message.id, message])).values()]
    .sort((a, b) => a.id - b.id);
}

export function RoomChat({id, channel}: {id: string; channel: boolean}) {
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [file, setFile] = useState<File | null>(null);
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
  const [actionError, setActionError] = useState('');
  const viewport = useRef<HTMLDivElement>(null);
  const shouldFollow = useRef(true);
  const newest = messages[messages.length - 1]?.id;
  const askingAi = /^\s*\/ai(?:\s|$)/u.test(draft);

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
        setMessages(current => merge(current, batch));
        setLoadError('');
        if (first) setHasOlder(batch.length === 50);
        first = false;
      } catch {
        if (active) setLoadError('Историю чата не удалось обновить');
      } finally { pending = false; }
    }
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2500);
    return () => {active = false; window.clearInterval(timer);};
  }, [id]);

  useEffect(() => {
    const pane = viewport.current;
    if (pane && shouldFollow.current) pane.scrollTop = pane.scrollHeight;
  }, [newest]);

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
      await apiClient.sendRoomMessage(id, body, file ? await encodeFile(file) : undefined);
      setFile(null);
      setDraft('');
      shouldFollow.current = true;
      const incoming = await apiClient.roomMessages(id);
      setMessages(current => merge(current, incoming));
    } catch (reason) { setActionError(reason instanceof Error ? reason.message : 'Не удалось отправить сообщение'); }
    finally { setSending(false); }
  }

  return <section className="flex h-full min-h-0 min-w-0 flex-col border-l border-[#2B3344] bg-[#151B26]" aria-label="Чат">
    <header className="border-b border-[#2B3344] px-4 py-3">
      <h2 className="text-sm font-semibold">{channel ? 'Чат канала' : 'Чат комнаты'}</h2>
    </header>
    <div ref={viewport} className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4" onScroll={event => {
      const pane = event.currentTarget;
      shouldFollow.current = pane.scrollHeight - pane.scrollTop - pane.clientHeight < 72;
    }}>
      {hasOlder && <button className="text-xs text-[#C8BFED]" onClick={() => void older()} disabled={loadingOlder}>Загрузить предыдущие</button>}
      {!messages.length && !loadError && <p className="text-sm text-[#A6B0C4]">Пока нет сообщений.</p>}
      {messages.map(message => <article key={message.id} className="rounded-lg bg-[#1D2535] px-3 py-2">
        <div className="flex flex-wrap items-baseline gap-2">
          <strong className="break-all text-xs text-[#DBD2FF]">{message.username}</strong>
          <time className="text-[11px] text-[#A6B0C4]" dateTime={message.created_at}>
            {new Date(message.created_at).toLocaleString('ru-RU', {day:'2-digit', month:'2-digit', hour:'2-digit', minute:'2-digit'})}
          </time>
        </div>
                {message.body && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#ECEDF5]">
          {linkify(message.body, setLink)}
        </p>}
        {message.attachment_name && <button type="button" disabled={downloadId !== null}
          className="mt-2 block max-w-full rounded-lg border border-[#354157] bg-[#192334] px-3 py-2 text-left text-sm"
          onClick={() => void download(message)}>
          <span className="block break-all text-[#DDD6FE]">{message.attachment_name}</span>
          <span className="block text-xs text-[#A6B0C4]">{downloadId === message.id ? 'Скачивание…' :
            `Скачать · ${((message.attachment_size ?? 0) / 1024).toFixed(1)} КБ`}</span>
        </button>}
        {message.ai_reply && <div className="mt-2 border-l-2 border-[#8976D7] pl-3">
          <strong className="text-xs text-[#DBD2FF]">ECHO AI</strong>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-[#ECEDF5]">
            {linkify(message.ai_reply, setLink)}
          </p>
        </div>}
      </article>)}
    </div>
    {(actionError || loadError) && <p role="alert" className="px-3 text-xs text-red-300">{actionError || loadError}</p>}
    {file && <div className="flex justify-between gap-2 px-3 py-2 text-xs">
      <span className="truncate">{file.name}</span>
      <button type="button" disabled={sending} onClick={() => setFile(null)}>Убрать файл</button>
    </div>}
    {askingAi && <p className="px-3 py-1 text-xs text-[#A6B0C4]">
      {sending ? 'ECHO AI отвечает…' : 'Текст после /ai отправляется в NVIDIA. Ответ увидят участники комнаты.'}
    </p>}
    <form className="flex gap-2 border-t border-[#2B3344] p-3" onSubmit={event => void send(event)}>
      <label className="cursor-pointer rounded-lg bg-[#283247] px-3 py-2" title="Прикрепить файл до 5 МБ">
        <span aria-hidden="true">＋</span>
        <input type="file" className="sr-only" aria-label="Прикрепить файл" disabled={sending} onChange={event => {
          const selected = event.target.files?.[0];
          event.target.value = '';
          if (!selected) return;
          if (!selected.size || selected.size > FILE_LIMIT) {
            setActionError('Размер файла должен быть от 1 байта до 5 МБ');
            return;
          }
          setActionError('');
          setFile(selected);
        }} />
      </label>
      <input className="min-w-0 flex-1 rounded-lg bg-[#252E40] px-3 py-2 text-sm" aria-label="Сообщение"
        value={draft} disabled={sending} maxLength={2000} placeholder="Сообщение или /ai вопрос" onChange={event => setDraft(event.target.value)} />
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