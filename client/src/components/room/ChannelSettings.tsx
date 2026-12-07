import { useState, type FormEvent } from 'react';
import { apiClient, type RoomInfo } from '../../services/api';

const field = 'w-full rounded-lg bg-[#283247] px-3 py-2 text-sm';

export function ChannelSettings({room, onClose, onUpdate, onDelete}: {
  room: RoomInfo; onClose: () => void; onUpdate: (room: RoomInfo) => void; onDelete: () => void;
}) {
  const [name, setName] = useState(room.name);
  const [listed, setListed] = useState(room.is_public);
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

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
    <section className="max-h-full w-full max-w-md space-y-4 overflow-auto rounded-xl border border-[#354157] bg-[#192334] p-5">
      <header className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Настройки канала</h2>
        <button type="button" onClick={onClose} disabled={busy}>Закрыть</button>
      </header>
      <form className="space-y-2" onSubmit={event => submit(event, async () => {
        const updated = await apiClient.updateChannel(room.id, name.trim(), listed);
        onUpdate({...room, ...updated});
        setStatus('Настройки сохранены');
      })}>
        <label className="block text-sm">Название
          <input autoFocus className={field} required maxLength={100} value={name} onChange={event => setName(event.target.value)} />
        </label>
        <label className="block text-sm"><input type="checkbox" checked={listed} onChange={event => setListed(event.target.checked)} /> Показывать всем в списке каналов</label>
        <p className="text-xs text-[#A6B0C4]">Скрытый канал открывается по коду или приглашению.</p>
        <button disabled={busy} className="rounded-lg bg-[#7056C8] px-3 py-2 text-sm">Сохранить</button>
      </form>
      <form className="space-y-2 border-t border-[#354157] pt-3" onSubmit={event => submit(event, async () => {
        await apiClient.inviteToChannel(room.id, username.trim());
        setUsername('');
        setStatus('Приглашение отправлено');
      })}>
        <label className="block text-sm">Пригласить по нику
          <input className={field} required maxLength={100} value={username} onChange={event => setUsername(event.target.value)} />
        </label>
        <button disabled={busy} className="rounded-lg bg-[#283247] px-3 py-2 text-sm">Пригласить</button>
      </form>
      {confirm ? <div className="space-y-2">
        <p className="text-sm">Удалить канал «{room.name}»? Участники потеряют доступ к каналу и его чату.</p>
        <button type="button" disabled={busy} className="mr-3 text-red-300" onClick={() => void run(async () => {
          await apiClient.deleteRoom(room.id);
          onDelete();
        })}>Подтвердить удаление</button>
        <button type="button" disabled={busy} onClick={() => setConfirm(false)}>Отмена</button>
      </div> : <button type="button" disabled={busy} className="text-sm text-red-300" onClick={() => setConfirm(true)}>Удалить канал</button>}
      {status && <p role="status" className="text-sm text-green-300">{status}</p>}
      {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
    </section>
  </div>;
}