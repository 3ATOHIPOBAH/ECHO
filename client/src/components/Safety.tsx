import type {ReactNode} from 'react';
import {useEffect,useRef,useState} from 'react';
import {apiClient} from '../services/api';

const button = 'rounded-xl bg-violet-500/20 px-3 py-2 text-sm disabled:opacity-50';
function device(ua:string|null) {
  if (!ua) return 'Неизвестное устройство';
  const os = ['Android','iPhone','iPad','Windows','Macintosh','Linux'].find(x=>ua.includes(x));
  const app = ua.includes('YaBrowser')?'Яндекс Браузер':ua.includes('Edg/')?'Edge / ECHO':ua.includes('Chrome')?'Chrome':ua.includes('Firefox')?'Firefox':ua.includes('Safari')?'Safari':'';
  return [os,app].filter(Boolean).join(' · ') || ua.slice(0,50);
}
function errorText(e:unknown){return e instanceof Error ? e.message : 'Не удалось выполнить действие';}

export function Security({id}:{id:string}) {
  const [data,setData]=useState<Awaited<ReturnType<typeof apiClient.security>>>();
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const [password,setPassword]=useState('');
  async function run(task?:()=>Promise<void>){
    setBusy(true);setStatus('');
    try {await task?.(); if(apiClient.isSignedIn()) setData(await apiClient.security());}
    catch(e){setStatus(errorText(e));} finally {setBusy(false);}
  }
  useEffect(()=>{void run();},[id]);
  function exit(){
    try {apiClient.forgetAccount(id);} finally {
      apiClient.clearToken();window.dispatchEvent(new Event('echo-session-ended'));
    }
  }
  return <section className="space-y-3 border-t border-white/10 pt-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Устройства и безопасность</h3>
      <button type="button" className={button} disabled={busy} onClick={()=>void run()}>Обновить</button></div>
    <details><summary className="cursor-pointer py-2">Активные сеансы · {data?.devices.length ?? '…'}</summary>
      {data?.devices.map(([key,ua,created,last,current])=><div key={key} className="my-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-violet-500/10 p-3">
        <div><strong>{device(ua)}</strong>{current && ' · Этот сеанс'}
          <div className="text-xs opacity-70">Вход {new Date(created).toLocaleString('ru-RU')}<br/>Активность {new Date(last*1000).toLocaleString('ru-RU')}</div></div>
        <button type="button" className={button} disabled={busy} onClick={()=>{if(confirm(current?'Выйти из аккаунта на этом устройстве?':'Завершить выбранный сеанс?')) void run(async()=>{await apiClient.revoke(key);if(current) exit();});}}>{current?'Выйти':'Завершить'}</button>
      </div>)}
      {!!data && data.devices.length>1 && <button type="button" disabled={busy} className={button} onClick={()=>{if(confirm('Завершить все сеансы, кроме текущего?')) void run(()=>apiClient.revoke('others'));}}>Завершить другие сеансы</button>}
    </details>
    <details><summary className="cursor-pointer py-2">Чёрный список · {data?.blocks.length ?? '…'}</summary>
      {data?.blocks.map(([key,name])=><div className="flex items-center justify-between gap-2 py-2" key={key}><span className="truncate">{name}</span>
        <button type="button" className={button} disabled={busy} onClick={()=>void run(()=>apiClient.block(key,false))}>Разблокировать</button></div>)}
      {data?.blocks.length===0 && 'Список пуст'}
    </details>
    <details onToggle={e=>{if(!e.currentTarget.open)setPassword('');}}><summary className="cursor-pointer py-2 text-rose-400">Удалить аккаунт</summary>
      <p>Профиль, личные диалоги у обоих собеседников, ваши сообщения и файлы исчезнут. Временные комнаты, которые вы создали, будут удалены вместе с историей. Действие необратимо.</p>
      <input type="password" autoComplete="current-password" className="my-3 w-full rounded-xl bg-slate-700 p-3" placeholder="Текущий пароль" value={password} onChange={e=>setPassword(e.target.value)}/>
      <button type="button" disabled={busy||!password} className="rounded-xl bg-red-700 px-3 py-2 text-white disabled:opacity-50" onClick={()=>{if(confirm('Удалить аккаунт и данные без возможности восстановления?')) void run(async()=>{setPassword('');await apiClient.erase(password);exit();});}}>Удалить навсегда</button>
    </details>
    <p role="status">{status}</p>
  </section>;
}

export function SafetyActions({id,name,room,message,compact,children}:{children?:ReactNode;compact?:boolean;id:string;name:string;room?:string;message?:number}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [mode,setMode]=useState<'menu'|'block'|'report'|'done'>('report');
  const [reason,setReason]=useState('');
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  function open(next:'menu'|'block'|'report'){
    setMode(next);setStatus('');setReason('');if(!dialog.current?.open) dialog.current?.showModal();
  }
  async function submit(){
    setBusy(true);
    try {
      if(mode==='block') await apiClient.block(id,true);
      else await apiClient.report(id,reason.trim(),room,message);
      setStatus(mode==='block'?'Пользователь добавлен в чёрный список':'Жалоба отправлена администрации');
      setMode('done');
    }catch(e){setStatus(errorText(e));}finally{setBusy(false);}
  }
  const actions=<>
    <button type="button" className="py-1 opacity-80" onClick={()=>open('report')}>{message?'Пожаловаться на сообщение':'Пожаловаться'}</button>
    <button type="button" className="py-1 text-rose-400" onClick={()=>open('block')}>В чёрный список</button>
  </>;
  return <span className="inline-flex flex-wrap gap-2 text-xs">
    {compact ? <button type="button" aria-label={'Действия · '+name} title="Действия" className="rounded-xl px-2 py-1 text-lg hover:bg-violet-500/20" onClick={()=>open('menu')}>⋯</button> : actions}
    <dialog ref={dialog} aria-label={name} className="echo-glass-settings m-auto max-h-[90dvh] overflow-y-auto w-[min(94vw,25rem)] space-y-4 rounded-3xl bg-slate-900 p-5 text-left text-sm text-white backdrop:bg-black/60">
      <strong className="block break-words">{name}</strong>
      {mode==='menu' && children}
      {mode==='menu' && <div className="grid gap-2 text-sm">{actions}</div>}
      {mode==='block' && <p>Удалить из друзей, запретить личные сообщения, заявки и приглашения и скрыть сообщения пользователя в каналах? Общий звонок останется доступен.</p>}
      {mode==='report' && <><p>{message?'Администрация получит текст сообщения и название вложения, если оно есть. ':'Жалоба на пользователя. '}Ваш ник будет виден администрации.</p>
        <textarea className="w-full rounded-xl bg-slate-700 p-3" rows={4} maxLength={500} placeholder="Причина жалобы" value={reason} onChange={e=>setReason(e.target.value)}/></>}
      <p role="status">{status}</p>
      <div className="flex flex-wrap justify-end gap-3"><button type="button" onClick={()=>dialog.current?.close()}>Закрыть</button>
      {mode!=='menu' && mode!=='done' && <button type="button" disabled={busy||(mode==='report'&&reason.trim().length<3)} className={button} onClick={()=>void submit()}>{mode==='report'?'Отправить жалобу':'Заблокировать'}</button>}</div>
    </dialog>
  </span>;
}
