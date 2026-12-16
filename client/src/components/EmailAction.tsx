import { useEffect, useState } from 'react';
import { apiClient } from '../services/api';

const input = 'w-full rounded-xl border border-slate-500/50 bg-transparent px-3 py-2';
const action = 'rounded-xl bg-[#6451d6] px-4 py-2 text-sm text-white disabled:opacity-60';

export function EmailAction({reset = false, auto = false}: {reset?: boolean; auto?: boolean}) {
  const [email, setEmail] = useState('');
  const [verified, setVerified] = useState(false);
  const [open, setOpen] = useState(auto);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (reset) return;
    let active = true;
    apiClient.emailStatus().then(info => {
      if (!active || !info.enabled) return;
      setEmail(info.email);
      setVerified(info.verified);
    }).catch(() => undefined);
    return () => {active = false;};
  }, [reset]);

  useEffect(() => {
    if (!seconds) return;
    const timer = window.setTimeout(() => setSeconds(seconds - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [seconds]);

  async function submit(data?: FormData) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (!data) {
        if (reset) await apiClient.emailAction('reset-code', {email:email.trim()});
        else await apiClient.emailAction('email', {});
        setSent(true);
        setSeconds(60);
        setMessage(reset ? 'Если аккаунт существует, код придёт на почту. Он действует 10 минут.' : 'Код отправлен. Он действует 10 минут.');
      } else {
        const code = String(data.get('code'));
        if (reset) {
          await apiClient.emailAction('reset-password', {email:email.trim(), code, password:String(data.get('newPassword'))});
          setMessage('Пароль изменён. Войдите с новым паролем.');
        } else {
          await apiClient.emailAction('email', {code});
          setVerified(true);
          setMessage('Почта подтверждена');
        }
        setOpen(false);
        setSent(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось выполнить запрос');
    } finally {setBusy(false);}
  }

  if (!reset && !email) return null;
  if (verified) return auto ? null : <p className="text-sm break-all">✓ {email} · Почта подтверждена</p>;
  return <section className="space-y-2 text-sm">
    <button type="button" className="underline underline-offset-4" aria-expanded={open} disabled={busy}
      onClick={() => {setOpen(!open); setError(''); setMessage(''); setSent(false);}}>
      {open ? (reset ? 'Отмена' : 'Подтвердить позже') : (reset ? 'Забыли пароль?' : 'Подтвердить почту')}
    </button>
    {open && <form className="space-y-3 rounded-2xl border border-violet-400/30 p-4" onSubmit={event => {
      event.preventDefault();
      void submit(sent ? new FormData(event.currentTarget) : undefined);
    }}>
      <strong>{reset ? 'Восстановление пароля' : 'Подтверждение почты'}</strong>
      {reset ? <input type="email" placeholder="Почта" aria-label="Почта для восстановления" value={email}
        onChange={event => setEmail(event.target.value)} readOnly={sent || busy} className={input} required /> :
        <p className="break-all">{email}</p>}
      {sent && <>
        <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
          placeholder="6 цифр из письма" aria-label="Код из письма" className={input} required />
        {reset && <input name="newPassword" type="password" autoComplete="new-password" minLength={8}
          placeholder="Новый пароль от 8 символов" aria-label="Новый пароль" className={input} required />}
      </>}
      <div className="flex flex-wrap gap-3">
        <button className={action} disabled={busy || (!sent && seconds > 0)}>
          {sent ? (reset ? 'Сменить пароль' : 'Подтвердить') : 'Получить код'}
        </button>
        {sent && <button type="button" disabled={busy || seconds > 0} onClick={() => void submit()}>Отправить повторно</button>}
        {seconds > 0 && <span>{seconds} с</span>}
      </div>
    </form>}
    {message && <p role="status">{message}</p>}
    {error && <p role="alert" className="text-red-400">{error}</p>}
  </section>;
}
