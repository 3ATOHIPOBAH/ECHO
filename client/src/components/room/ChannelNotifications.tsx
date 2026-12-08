import { useEffect, useState } from 'react';
import { apiClient, type NotificationMode } from '../../services/api';

export function ChannelNotifications({id}: {id: string}) {
  const [mode, setMode] = useState<NotificationMode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void apiClient.channelNotifications(id).then(result => {if (active) setMode(result.mode);})
      .catch(() => undefined);
    return () => {active = false;};
  }, [id]);
  if (!mode) return null;
  return <label className="flex items-center gap-1 text-xs">
    <span className="sr-only">Уведомления канала</span>
    <select value={mode} disabled={busy} className="rounded bg-[#283247] px-2 py-1"
      onChange={async event => {
        const next = event.target.value as NotificationMode;
        setBusy(true);
        setError('');
        try { await apiClient.setChannelNotifications(id, next); setMode(next); }
        catch { setError('Не удалось сохранить уведомления'); }
        finally {setBusy(false);}
      }}>
      <option value="all">Все сообщения</option><option value="mentions">Упоминания и ответы</option>
      <option value="off">Без уведомлений</option>
    </select>
    {error && <span role="alert">{error}</span>}
  </label>;
}
