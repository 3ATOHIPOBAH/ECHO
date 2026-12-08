import { useEffect, useState, type FormEvent } from 'react';
import { DiscoveryBadge, ProfileTag, defaultTagColor } from '../ProfileTag';
import { apiClient } from '../../services/api';

export function AccountSettings() {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [nicknameColor, setNicknameColor] = useState<string | null>(null);
  const [tagText, setTagText] = useState('');
  const [tagColor, setTagColor] = useState(defaultTagColor);
  const [annual, setAnnual] = useState<{text?: string | null; color?: string | null}>({});
  const [badge, setBadge] = useState<string | null>(null);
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
      setNicknameColor(user.nickname_color ?? null);
      setTagText(user.tag_text ?? '');
      setTagColor(user.tag_color ?? defaultTagColor);
      setBadge(user.discovery_badge ?? null);
      setAnnual({text: user.annual_badge, color: user.annual_badge_color});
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
      const {user} = await apiClient.updateProfile(username.trim(), avatar, nicknameColor, tagText.trim(), tagColor);
      setUsername(user.username);
      setAvatar(user.avatar);
      setNicknameColor(user.nickname_color ?? null);
      setTagText(user.tag_text ?? '');
      setTagColor(user.tag_color ?? defaultTagColor);
      setBadge(user.discovery_badge ?? null);
      setAnnual({text: user.annual_badge, color: user.annual_badge_color});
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
        <label className="min-w-0 flex-1 text-sm">Аватар
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy}
            onChange={event => void selectAvatar(event.target.files?.[0])} className="block max-w-full" />
        </label>
      </div>
      {avatar && <button type="button" disabled={busy} onClick={() => setAvatar(null)}>Убрать аватар</button>}
      <label className="block">Ник
        <input value={username} required minLength={3} maxLength={32} disabled={busy}
          onChange={event => setUsername(event.target.value)} className="block w-full rounded-md bg-[#2E333B] p-2"
          style={{color: nicknameColor ?? undefined}} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg bg-[#283247] px-3 text-sm focus-within:ring-2 focus-within:ring-[#8976D7]">
          <span aria-hidden="true" className="h-4 w-4 rounded-full border border-white/40"
            style={{backgroundColor: nicknameColor ?? '#DBD2FF'}} />
          Цвет ника
          <input type="color" aria-label="Цвет ника RGB" value={nicknameColor ?? '#DBD2FF'}
            onChange={event => setNicknameColor(event.target.value)} disabled={busy}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0" />
        </label>
        {nicknameColor && <button type="button" disabled={busy} onClick={() => setNicknameColor(null)}
          className="min-h-11 px-2 text-sm text-[#C8BFED]">Сбросить цвет</button>}
      </div>
      <fieldset className="space-y-2 border-t border-[#354157] pt-3">
        <label className="block">Тег профиля
          <input value={tagText} disabled={busy}
            onChange={event => setTagText(Array.from(event.target.value).slice(0, 20).join(''))}
            className="block w-full rounded-md bg-[#2E333B] p-2" />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 text-sm">Цвет тега
            <input type="color" value={tagColor} disabled={busy} onChange={event => setTagColor(event.target.value)} />
          </label>
          <ProfileTag text={tagText.trim()} color={tagColor} />
          <DiscoveryBadge text={badge} />
          <ProfileTag text={annual.text} color={annual.color} />
          {!!tagText && <button type="button" disabled={busy} onClick={() => setTagText('')}>Убрать тег</button>}
        </div>
      </fieldset>
      <p className="break-all text-sm text-[#A0A4A8]">{email}</p>
      <button className="rounded-lg bg-[#6C5CE7] px-4 py-2" disabled={busy}>Сохранить</button>
    </form>}
    {message && <p role="status">{message}</p>}
  </section>;
}