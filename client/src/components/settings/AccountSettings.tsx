import {CopyName,PersonalSettings} from '../Personal';
import { EmailAction } from '../EmailAction';
import {EmojiStyle} from '../EmojiStyle';
import {Customize} from '../Community';
import {Security} from '../Safety';
import { useEffect, useState, type FormEvent } from 'react';
import { DiscoveryBadge, ProfileTag, defaultTagColor } from '../ProfileTag';
import { apiClient } from '../../services/api';
import { prepareAvatar } from '../../services/avatar';
import { microphoneOnJoin, saveMicrophoneOnJoin } from '../../services/microphonePreferences';
import { Toggle } from './Toggle';

export function AccountSettings({onProfileSaved}: {onProfileSaved: () => void}) {
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [avatar, setAvatar] = useState<string | null>(null);
  const [nicknameColor, setNicknameColor] = useState<string | null>(null);
  const [tagText, setTagText] = useState('');
  const [tagColor, setTagColor] = useState(defaultTagColor);
  const [annual, setAnnual] = useState<{text?: string | null; color?: string | null}>({});
  const [badge, setBadge] = useState<string | null>(null);
  const [discoveries, setDiscoveries] = useState<number>();
  const [ready, setReady] = useState(false);
  const [accountId, setAccountId] = useState('');
  const [startWithMicrophone, setStartWithMicrophone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!apiClient.isSignedIn()) return;
    let active = true;
    apiClient.accountProfile().then(({user, email, discoveries}) => {
      if (!active) return;
      setUsername(user.username);
      setEmail(email);
      setDiscoveries(discoveries);
      setAvatar(user.avatar);
      setNicknameColor(user.nickname_color ?? null);
      setTagText(user.tag_text ?? '');
      setTagColor(user.tag_color ?? defaultTagColor);
      setBadge(user.discovery_badge ?? null);
      setAnnual({text: user.annual_badge, color: user.annual_badge_color});
      setAccountId(user.id);
      setStartWithMicrophone(microphoneOnJoin(user.id));
      setReady(true);
    }).catch(error => { if (active) setMessage(error.message); });
    return () => { active = false; };
  }, []);

  async function selectAvatar(file?: File) {
    if (!file) return;
    setBusy(true);
    setMessage('');
    try {
      setAvatar(await prepareAvatar(file));
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось открыть изображение'); }
    finally { setBusy(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const {user, discoveries} = await apiClient.updateProfile(username.trim(), avatar, nicknameColor, tagText.trim(), tagColor);
      setDiscoveries(discoveries);
      setUsername(user.username);
      setAvatar(user.avatar);
      setNicknameColor(user.nickname_color ?? null);
      setTagText(user.tag_text ?? '');
      setTagColor(user.tag_color ?? defaultTagColor);
      setBadge(user.discovery_badge ?? null);
      setAnnual({text: user.annual_badge, color: user.annual_badge_color});
      setMessage('Профиль сохранён');
      onProfileSaved();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Не удалось сохранить профиль'); }
    finally { setBusy(false); }
  }

  return <section className="echo-glass-settings w-full max-w-xl space-y-4 p-5">
    <h2 className="text-xl font-semibold">Аккаунт</h2>
    {!apiClient.isSignedIn() && <p>Войди в ECHO, чтобы изменить профиль.</p>}
    {ready && <><CopyName name={username}/><PersonalSettings/><EmailAction /></>}
    {ready && <form className="space-y-3" onSubmit={event => void save(event)}>
      <div className="flex flex-wrap items-center gap-3">
        {avatar ? <img src={avatar} alt="Ваш аватар" className="h-16 w-16 rounded-full object-cover" /> :
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#6C5CE7] text-2xl">{username.charAt(0).toUpperCase()}</span>}
        <label className="min-w-0 flex-1 text-sm">Аватар · автоматическое сжатие
          <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={busy}
            onChange={event => {void selectAvatar(event.target.files?.[0]);event.target.value='';}} className="block max-w-full" />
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
      {discoveries !== undefined && <p className="text-sm text-[#d8cff7]">Найдено пасхалок <strong className="ml-1 tabular-nums">{discoveries}</strong></p>}
      <button type="submit" disabled={busy}>Сохранить</button>
    </form>}
    {ready && <section className="space-y-1 border-t border-[#354157] pt-3" aria-label="Вход в звонок">
      <Toggle label="Включать микрофон при входе в звонок" checked={startWithMicrophone}
        onChange={event => {
          const enabled = event.target.checked;
          saveMicrophoneOnJoin(accountId, enabled);
          setStartWithMicrophone(enabled);
        }} />
      <p className="text-xs text-[#A6B0C4]">Сохраняется на этом устройстве. В режиме Push-to-Talk микрофон включает клавиша.</p>
    </section>}
    {ready && <EmojiStyle id={accountId}/>}
    {ready && <Customize key={accountId} id={accountId}/>}
    {ready && <Security id={accountId}/>}
    {message && <p role="status">{message}</p>}
  </section>;
}
