import { useEffect, useState } from 'react';
import { CallIcon } from './CallIcon';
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
  const description = {all: 'Все сообщения', mentions: 'Упоминания и ответы', off: 'Без уведомлений'}[mode];
  return <label className="echo-room-action" title={'Уведомления · ' + description}>
    <CallIcon name="bell" off={mode === 'off'} />
    {mode === 'mentions' && <span aria-hidden="true" className="absolute right-1 top-1 h-2 w-2 rounded-full bg-violet-400" />}
    <span className="sr-only">Уведомления канала</span>
    <select value={mode} disabled={busy} className="echo-notifications absolute inset-0 h-full w-full cursor-pointer opacity-0"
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
    {error && <span role="alert" className="absolute right-0 top-full z-50 w-48 rounded-lg bg-[#382337] p-2 text-xs text-white">{error}</span>}
  </label>;
}
