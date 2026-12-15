import { prepareWallpaper, wallpaperStyle } from '../../hooks/useWallpaper';
import { useEffect, useState, type FormEvent } from 'react';
import { apiClient, serverAddress, type ChannelAccess, type RoomInfo } from '../../services/api';
import { Toggle } from '../settings/Toggle';
import { prepareAvatar } from '../../services/avatar';

const field = 'w-full rounded-lg bg-[#283247] px-3 py-2 text-sm';

export function ChannelSettings({room, wallpaper, onClose, onUpdate, onDelete}: {
  wallpaper: string; room: RoomInfo; onClose: () => void; onUpdate: (room: RoomInfo) => void; onDelete: () => void;
}) {
  const [name, setName] = useState(room.name);
  const [description, setDescription] = useState(room.description ?? '');
  const [avatar, setAvatar] = useState(room.avatar ?? '');
  const [background, setBackground] = useState(room.background ?? '');
  const pendingPhoto = background.startsWith('data:image/jpeg;base64,');
  const custom = pendingPhoto || background.startsWith('custom:');
  const preview = pendingPhoto ? background : custom ? wallpaper : '';
  const [listed, setListed] = useState(room.is_public);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [access, setAccess] = useState<ChannelAccess | null>(null);
  const [hours, setHours] = useState(24);
  const [approval, setApproval] = useState(true);
  useEffect(() => {
    let active = true;
    const refresh = () => apiClient.channelAccess(room.id)
      .then(data => { if (active) setAccess(data); })
      .catch(() => undefined);
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => {active = false; window.clearInterval(timer);};
  }, [room.id]);

  async function updateAccess(action: () => Promise<void>) {
    await action();
    setAccess(await apiClient.channelAccess(room.id));
  }
  const link = access?.link && `${serverAddress()}/#invite=${access.link.token}`;

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setStatus('');
    setError('');
    try { await action(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Запрос не выполнен'); }
    finally { setBusy(false); }
  }

  function submit(event: FormEvent, action: () => Promise<void>) {
    event.preventDefault();
    void run(action);
  }

  return <div role="dialog" aria-modal="true" aria-label="Настройки канала"
    onKeyDown={event => { if (event.key === 'Escape' && !busy) onClose(); }}
    className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4">
    <section className="echo-glass-settings max-h-full w-full max-w-md space-y-4 overflow-auto p-5">
      <header className="echo-settings-header">
        <h2 className="text-lg font-semibold">Настройки канала</h2>
        <button type="button" onClick={onClose} disabled={busy}>Закрыть</button>
      </header>
      <form className="space-y-2" onSubmit={event => submit(event, async () => {
        const updated = await apiClient.updateChannel(room.id, {
          name: name.trim(), is_public: listed, description: description.trim(), avatar, background,
        });
        setBackground(updated.background ?? '');
        onUpdate({...room, ...updated});
        setStatus('Настройки сохранены');
      })}>
        <label className="block text-sm">Название
          <input autoFocus className={field} required maxLength={100} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <label className="block text-sm">Описание канала
          <textarea className={field} rows={3} maxLength={160} value={description}
            onChange={event => setDescription(event.target.value)} />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          {avatar && <img className="h-12 w-12 rounded-full object-cover" src={avatar} alt="" />}
          <label className="min-w-0 flex-1 text-sm">Аватар канала
            <input type="file" className={field} accept="image/png,image/jpeg,image/webp" disabled={busy}
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void run(async () => setAvatar(await prepareAvatar(file)));
              }} />
          </label>
          {avatar && <button type="button" disabled={busy} onClick={() => setAvatar('')}>Убрать</button>}
        </div>
        <label className="block text-sm">Фон канала
          <select className={field} disabled={busy} value={custom ? 'custom' : background} onChange={event => {setStatus(''); setError(''); setBackground(event.target.value);}}>
            {custom && <option value="custom">Свой фон</option>}
            <option value="">Абстракция ECHO</option>
            <option value="aurora">Северное сияние</option>
            <option value="dusk">Сумерки</option>
          </select>
        </label>
        <div className="echo-settings-scene flex h-28 items-end justify-between rounded-2xl p-3"
          data-channel-background={custom ? 'custom' : background} data-photo={preview ? 'yes' : undefined}
          style={wallpaperStyle(preview)}>
          <label className="relative cursor-pointer overflow-hidden rounded-xl bg-black/60 px-3 py-2 text-sm text-white focus-within:ring-2">
            {custom ? 'Заменить фон' : 'Загрузить свой фон'}
            <input type="file" className="absolute inset-0 h-full cursor-pointer opacity-0" disabled={busy}
              accept="image/jpeg,image/png,image/webp" onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = '';
                if (file) void run(async () => {
                  setBackground(await prepareWallpaper(file));
                  setStatus('Предпросмотр готов. Нажмите «Сохранить», чтобы применить фон.');
                });
              }} />
          </label>
          {custom && <button type="button" className="rounded-xl bg-black/60 px-3 py-2 text-sm text-white"
            disabled={busy} onClick={() => {setStatus(''); setError(''); setBackground('');}}>Убрать</button>}
        </div>
        <p className="text-xs text-[#A6B0C4]">JPG, PNG или WebP до 10 МБ. После сохранения фон увидят все участники канала.</p>
        <Toggle label="Показывать всем в списке каналов" checked={listed} onChange={event => setListed(event.target.checked)} />
        <p className="text-xs text-[#A6B0C4]">Скрытый канал открывается по коду или приглашению.</p>
        <button type="submit" disabled={busy} className="rounded-lg bg-[#7056C8] px-3 py-2 text-sm">Сохранить</button>
      </form>
      <form className="space-y-2 border-t border-[#354157] pt-3" onSubmit={event => submit(event, async () => {
        await apiClient.inviteToChannel(room.id, username.trim());
        setUsername('');
        setStatus('Приглашение отправлено');
      })}>
        <label className="block text-sm">Пригласить по нику
          <input className={field} required maxLength={100} value={username} onChange={event => setUsername(event.target.value)} />
        </label>
        <button type="submit" disabled={busy} className="rounded-lg bg-[#283247] px-3 py-2 text-sm">Пригласить</button>
      </form>
      {access && <section aria-label="Доступ к каналу" className="space-y-2 border-t border-[#354157] pt-3">
        <Toggle label="Вход новых участников по коду" checked={access.code_enabled} disabled={busy}
            onChange={event => {
              const enabled = event.target.checked;
              void run(() => updateAccess(() => apiClient.setCodeAccess(room.id, enabled)));
            }} />
        <p className="text-xs text-[#A6B0C4]">Участники канала сохраняют доступ после отключения кода.</p>
        <label className="block text-sm">Срок ссылки
          <select className={field} value={hours} onChange={event => setHours(Number(event.target.value))}>
            <option value={1}>1 час</option><option value={24}>24 часа</option><option value={168}>7 дней</option>
          </select>
        </label>
        <Toggle label="Одобрять новых участников" checked={approval} onChange={event => setApproval(event.target.checked)} />
        <button type="button" disabled={busy}
          onClick={() => void run(() => updateAccess(() => apiClient.createChannelLink(room.id, hours, approval)))}>
          {link ? 'Заменить ссылку' : 'Создать ссылку'}
        </button>
        {link && access.link && <div className="space-y-2">
          <input aria-label="Ссылка на канал" className={field} value={link} readOnly onFocus={event => event.target.select()} />
          <small>Действует до {new Date(access.link.expires_at * 1000).toLocaleString('ru-RU')}</small>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => void run(async () => { await navigator.clipboard.writeText(link); setStatus('Ссылка скопирована'); })}>Скопировать</button>
            <button type="button" disabled={busy} onClick={() => void run(() => updateAccess(() => apiClient.revokeChannelLink(room.id)))}>Отозвать ссылку</button>
          </div>
        </div>}
        {access.requests.map(request => <div key={request.user_id} className="flex flex-wrap gap-2 text-sm">
          <strong className="min-w-0 flex-1 truncate">{request.username}</strong>
          <button type="button" disabled={busy} onClick={() => void run(() => updateAccess(() =>
            apiClient.respondChannelRequest(room.id, request.user_id, true)))}>Одобрить</button>
          <button type="button" disabled={busy} onClick={() => void run(() => updateAccess(() =>
            apiClient.respondChannelRequest(room.id, request.user_id, false)))}>Отклонить</button>
        </div>)}
      </section>}
      {confirm ? <div className="space-y-2">
        <p className="text-sm">Удалить канал «{room.name}»? Участники потеряют доступ к каналу и его чату.</p>
        <button type="button" disabled={busy} className="echo-settings-danger mr-3" onClick={() => void run(async () => {
          await apiClient.deleteRoom(room.id);
          onDelete();
        })}>Подтвердить удаление</button>
        <button type="button" disabled={busy} onClick={() => setConfirm(false)}>Отмена</button>
      </div> : <button type="button" disabled={busy} className="echo-settings-danger text-sm" onClick={() => setConfirm(true)}>Удалить канал</button>}
      {(status || error) && <p role={error ? 'alert' : 'status'}
        className={'sticky bottom-0 z-10 rounded-xl px-3 py-2 text-sm text-white shadow-lg ' + (error ? 'bg-[#852d49]' : 'bg-[#1a6756]')}>
        {error || status}
      </p>}
    </section>
  </div>;
}
