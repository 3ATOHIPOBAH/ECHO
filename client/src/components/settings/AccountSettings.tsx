import { useEffect, useState, type FormEvent } from 'react';
import { apiClient } from '../../services/api';

export function AccountSettings() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!apiClient.isSignedIn()) return;
    let active = true;
    apiClient.accountProfile().then(({user, email}) => {
      if (!active) return;
      setUsername(user.username);
      setEmail(email);
      setAvatar(user.avatar);
      setReady(true);
    }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);

  async function selectAvatar(file?: File) {
    if (!file) return;
    setBusy(true);
    setMessage('');
    try {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) {
        throw new Error('Выберите PNG, JPEG или WebP до 8 МБ');
      }
      const image = await createImageBitmap(file);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 144;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Не удалось подготовить аватар');
        const edge = Math.min(image.width, image.height);
        ctx.drawImage(image, (image.width - edge) / 2, (image.height - edge) / 2, edge, edge, 0, 0, 144, 144);
        setAvatar(canvas.toDataURL('image/png'));
      } finally { image.close(); }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось открыть изображение'); }
    finally { setBusy(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const {user} = await apiClient.updateProfile(username.trim(), avatar);
      setUsername(user.username);
      setAvatar(user.avatar);
      setMessage('Профиль сохранён');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось сохранить профиль'); }
    finally { setBusy(false); }
  }

  return <section className="m-4 max-w-md space-y-3 rounded-xl bg-[#1A1D23] p-4">
    <h2 className="text-xl font-semibold">Аккаунт</h2>
    {!apiClient.isSignedIn() && <p>Войди в ECHO, чтобы изменить профиль.</p>}
    {ready && <form className="space-y-3" onSubmit={event => void save(event)}>
      <div className="flex items-center gap-3">
        {avatar ? <img src={avatar} alt="Ваш аватар" className="h-16 w-16 rounded-full object-cover" /> :
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#6C5CE7] text-2xl">{username.charAt(0).toUpperCase()}</span>}
        <label className="text-sm">Аватар
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
            onChange={event => void selectAvatar(event.target.files?.[0])} className="block" />
        </label>
      </div>
      {avatar && <button type="button" disabled={busy} onClick={() => setAvatar(null)}>Убрать аватар</button>}
      <label className="block">Ник
        <input value={username} required minLength={3} maxLength={32} disabled={busy}
          onChange={event => setUsername(event.target.value)} className="block w-full rounded-md bg-[#2E333B] p-2" />
      </label>
      <p className="text-sm text-[#A0A4A8]">{email}</p>
      <button className="rounded-lg bg-[#6C5CE7] px-4 py-2" disabled={busy}>Сохранить</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </section>;
}