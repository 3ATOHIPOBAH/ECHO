import {useEffect, useRef, useState} from 'react';
import {apiClient, type ChannelUnread, type Social} from '../services/api';
import tone from '../assets/echo-notify.wav?url';

export function CopyName({name}:{name:string}) {
  const [label,setLabel]=useState('Скопировать ник');
  useEffect(()=>{
    if (label==='Скопировать ник') return;
    const timeout=setTimeout(()=>setLabel('Скопировать ник'),2000);
    return ()=>clearTimeout(timeout);
  },[label]);
  return <button type="button" className="text-xs underline underline-offset-4" onClick={async()=>{
    try {await navigator.clipboard.writeText(name);setLabel('Скопировано');}
    catch {setLabel('Нет доступа к буферу');}
  }}>{label}</button>;
}

export function soundVolume() {
  const n=Number(localStorage.getItem('echo.alertVolume') ?? 60);
  return Number.isFinite(n) ? Math.min(100,Math.max(0,n))/100 : .6;
}
function notify() {
  const sound=new Audio(tone);
  sound.volume=soundVolume();
  if (sound.volume) void sound.play().catch(()=>undefined);
}

export function PersonalSettings() {
  const [text,setText]=useState('');
  const [ready,setReady]=useState(false);
  const [feedback,setFeedback]=useState('');
  const [volume,setVolume]=useState(()=>Math.round(soundVolume()*100));
  useEffect(()=>{
    let active=true;
    apiClient.social().then(data=>{
      if(active){setText(data.custom_status ?? '');setReady(true);}
    }).catch(()=>setFeedback('Не удалось загрузить статус'));
    return ()=>{active=false;};
  },[]);
  return <div className="space-y-3 rounded-2xl bg-violet-400/10 p-4 text-sm">
    <form className="space-y-2" onSubmit={async e=>{
      e.preventDefault();
      setReady(false);
      try {
        const result=await apiClient.social(undefined,text.trim());
        setText(result.custom_status);
        setFeedback('Статус сохранён');
      } catch {setFeedback('Не удалось сохранить статус');}
      finally {setReady(true);}
    }}>
      <label>Мой статус<input className="mt-1 w-full rounded-xl bg-black/20 p-2" disabled={!ready} value={text}
        placeholder="🎧 Слушаю музыку" onChange={e=>{setText(Array.from(e.target.value).slice(0,80).join(''));setFeedback('');}}/></label>
      <div className="flex flex-wrap items-center gap-2">
        {['🎮','🎧','🌙','💻','☕'].map(emoji=><button type="button" key={emoji} disabled={!ready || Array.from(text).length>=80}
          onClick={()=>{setText(text+emoji);setFeedback('');}}>{emoji}</button>)}
        <button type="button" className="ml-auto" disabled={!ready} onClick={()=>{setText('');setFeedback('');}}>Очистить</button>
      </div>
      <button disabled={!ready} className="rounded-xl bg-violet-600 px-3 py-2 text-white">Сохранить статус</button>
      <span role="status" className="ml-2 text-xs">{feedback}</span>
    </form>
    <label className="block">Уведомления и звуки звонка · {volume}%
      <input className="w-full accent-violet-400" type="range" min="0" max="100" value={volume}
        onChange={e=>{localStorage.setItem('echo.alertVolume',e.target.value);setVolume(Number(e.target.value));}}/>
    </label>
    <button type="button" onClick={notify}>Прослушать уведомление</button>
  </div>;
}

export function useAlerts(data:Social|undefined,channels:ChannelUnread[],room:string|undefined,peer?:string) {
  const last=useRef<{user:string;direct:Map<string,number>;rooms:Map<string,number>;source:ChannelUnread[]}>();
  useEffect(()=>{
    if (!data) {last.current=undefined;return;}
    const old=last.current;
    const direct=new Map(data.unread.map(([key,,count])=>[key,count]));
    const rooms=new Map(channels.map(item=>[item.id,item.notification_message_id ?? 0]));
    last.current={user:data.id,direct,rooms,source:channels};
    if (!old || old.user!==data.id || data.presence==='dnd') return;
    const dm=data.unread.some(([key,,count])=>key!==peer && count>(old.direct.get(key)??0));
    const channel=old.source.length>0 && channels.some(item=>item.id!==room && item.notifications>0 &&
      (item.notification_message_id??0)>(old.rooms.get(item.id)??0));
    if (dm || channel) notify();
  },[data,channels,room,peer]);
}

export function CallTime() {
  const [start]=useState(()=>Date.now());
  const [seconds,setSeconds]=useState(0);
  useEffect(()=>{
    const timer=setInterval(()=>setSeconds(Math.floor((Date.now()-start)/1000)),1000);
    return ()=>clearInterval(timer);
  },[start]);
  const parts=[Math.floor(seconds/60)%60,seconds%60];
  if(seconds>=3600) parts.unshift(Math.floor(seconds/3600));
  return <span className="tabular-nums"> · {parts.map(n=>String(n).padStart(2,'0')).join(':')}</span>;
}
