import {useEffect, useState, useRef} from 'react';
import {apiClient, type PublicProfile, type Presence, type Social, type AdminData} from '../services/api';
import {RoomChat} from './room/RoomChat';

export const labels = {online:'В сети', away:'Отошёл', dnd:'Не беспокоить', invisible:'Невидимка', offline:'Не в сети'};
export function useSocial(active:boolean, revision:number) {
  const [data,setData] = useState<Social>();
  const [error,setError] = useState('');
  const generation = useRef(0);
  async function refresh(presence?:Presence) {
    const n = ++generation.current;
    try {
      const result = await apiClient.social(presence);
      if (n === generation.current) { setData(result); setError(''); }
    } catch { if (presence && n === generation.current) setError('Не удалось изменить статус'); }
  }
  useEffect(() => {
    setData(undefined);
    if (!active) return;
    void refresh();
    const timer = setInterval(() => void refresh(), 8000);
    return () => {clearInterval(timer); generation.current++;};
  }, [active, revision]);
  return {data,refresh,error};
}

const ignore = () => {};
export function SocialDialog({social, peer, close, profile}: {
  social:Social; peer:[string,string] | 'admin'; close:()=>void; profile:()=>void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [profiles,setProfiles]=useState<Record<string,PublicProfile>>({});
  const peerId=peer==='admin'?null:peer[0];
  useEffect(()=>{
    if(!peerId)return;
    let active=true;
    async function refresh(){
      await Promise.all([social.id,peerId!].map(async id=>{
        try {
          const {name,avatar,color,frame}=await apiClient.card(id);
          if(active)setProfiles(current=>({...current,[id]:{id,username:name,avatar,frame,nickname_color:color}}));
        } catch { /* Keep the last available avatar while reconnecting. */ }
      }));
    }
    void refresh();
    const timer=window.setInterval(refresh,30000);
    return ()=>{active=false;window.clearInterval(timer);};
  },[social.id,peerId]);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  return <dialog ref={dialog} onCancel={close} className="echo-glass-settings m-auto h-[min(85dvh,46rem)] w-[min(96vw,38rem)] overflow-hidden rounded-3xl text-white backdrop:bg-black/60">
    <div className="flex h-full flex-col">
      <header className="flex items-center justify-between gap-3 p-4">
        <h2 className="truncate font-bold">{peer === 'admin' ? 'Управление ECHO' : peer[1]}</h2>
        <button className="rounded-xl bg-violet-500/20 px-3 py-2 text-sm" onClick={close}>Закрыть</button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">
        {peer === 'admin' ? social.admin && <Admin me={social.id}/> :
          <RoomChat key={peer[0]} id={'dm:'+peer[0]} accountId={social.id} visible channel={false}
            profiles={profiles} jump={null} onOpenProfile={profile} onNewMessages={ignore}/>}
      </div>
    </div>
  </dialog>;
}

const eventLabels:Record<string,string>={block:'Блокировка',unblock:'Разблокировка',hide:'Скрытие канала',lock:'Код отключён',unlock:'Код включён',resolve:'Жалоба рассмотрена',dismiss:'Жалоба отклонена'};
const localDate=(utc:string)=>new Date(utc.replace(' ','T')+'Z').toLocaleString('ru-RU');
function Admin({me}:{me:string}) {
  const [data,setData] = useState<AdminData>();
  const [busy,setBusy] = useState(false);
  const [note,setNote]=useState('');
  const [query,setQuery] = useState('');
  const [status,setStatus] = useState('');
  useEffect(() => {void apiClient.administration().then(setData).catch(()=>setStatus('Нет доступа к управлению'));},[]);
  const action = (id:string,name:string,command:string,title:string) =>
    <button disabled={busy} className="rounded-lg bg-violet-500/20 px-2 py-1 text-xs disabled:opacity-50" onClick={async()=>{
      if (!confirm(title+' — '+name+'?')) return;
      setBusy(true);
      try {
        await apiClient.manage(command,id,note.trim() || undefined);
        setNote('');
        setData(await apiClient.administration());
        setStatus('Готово · '+name);
      } catch {setStatus('Не удалось выполнить действие');} finally {setBusy(false);}
    }}>{title}</button>;
  const match = (name:string)=>name.toLowerCase().includes(query.trim().toLowerCase());
  return <div className="space-y-3 p-4">
    <input className="w-full rounded-xl bg-[#283247] p-3" placeholder="Поиск по нику или каналу" value={query} onChange={e=>setQuery(e.target.value)}/>
    <p role="status">{status}</p>
    <input className="w-full rounded-xl bg-[#283247] p-3" placeholder="Комментарий к следующему действию" maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/>
    <details open><summary className="cursor-pointer">Жалобы · {data?.reports?.length ?? 0}</summary>
      {data?.reports?.map(([id,actor,target,reason,text,time,targetId])=><section key={id} className="my-3 space-y-2 break-words rounded-2xl bg-violet-500/10 p-3 text-sm">
        <p>№{id} · {actor} → {target} · {localDate(time)}</p>
        <p>{reason}</p>{text!==null && <blockquote className="border-l-2 border-violet-400 pl-3 opacity-80">{text}</blockquote>}
        <div className="flex flex-wrap gap-2">{action(String(id),'№'+id,'resolve','Рассмотрена')}{action(String(id),'№'+id,'dismiss','Отклонить')}
        {targetId!==me && data.users.some(([key,,active])=>key===targetId&&active) && action(targetId,target,'block','Заблокировать')}</div>
      </section>)}
    </details>
    <details><summary className="cursor-pointer">Журнал администрации · последние 100 действий</summary>
      {data?.events?.map(([time,actor,command,target,comment],i)=><div key={i} className="break-words border-b border-white/10 py-2 text-sm">
        <p>{localDate(time)} · {actor}</p><p>{eventLabels[command] ?? command} · {target}</p>{comment && <p className="opacity-70">{comment}</p>}
      </div>)}
    </details>
    <h3>Пользователи · {data?.users.length}</h3>
    {data?.users.filter(([,name])=>match(name)).map(([id,name,active])=>
      <div key={id} className="flex items-center justify-between gap-2"><span className="truncate">{name}</span>
        {id!==me && action(id,name,active?'block':'unblock',active?'Заблокировать':'Разблокировать')}</div>)}
    <h3>Каналы · {data?.rooms.length}</h3>
    {data?.rooms.filter(([,name])=>match(name)).map(([id,name,listed,enabled,protectedRoom])=>
      <div key={id} className="flex flex-wrap items-center gap-2"><span className="mr-auto truncate">{name}</span>
        {protectedRoom ? 'Системный канал' : <>
          {listed && action(id,name,'hide','Скрыть')}
          {action(id,name,enabled?'lock':'unlock',enabled?'Отключить код':'Включить код')}
        </>}</div>)}
  </div>;
}
