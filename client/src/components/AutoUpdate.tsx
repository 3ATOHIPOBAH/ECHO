import {useEffect, useState} from 'react';
import {invoke, isTauri} from '@tauri-apps/api/core';

export function AutoUpdate({paused}:{paused:boolean}) {
  const [version,setVersion] = useState('');
  const [later,setLater] = useState(false);
  const [error,setError] = useState(false);
  const [seconds,setSeconds] = useState(20);
  useEffect(()=>{
    if (!isTauri() || !import.meta.env.PROD) return;
    let active = true;
    const check = () => void invoke<string|null>('check_for_updates').then(v=>{
      if (active && v) setVersion(v);
    }).catch(()=>undefined);
    check();
    const timer = setInterval(check, 6*3600000);
    return ()=>{active=false; clearInterval(timer);};
  },[]);
  useEffect(()=>{
    if (!version || later || error) return;
    if (paused) { setSeconds(20); return; }
    if (seconds === 0) {
      void invoke('install_update').catch(()=>setError(true));
      return;
    }
    const timer = setInterval(()=>{
      if (document.hidden || document.querySelector('dialog[open], input:focus, textarea:focus')) return;
      setSeconds(s=>Math.max(0,s-1));
    },1000);
    return ()=>clearInterval(timer);
  },[version,later,paused,error,seconds]);
  if (!version || later || paused) return null;
  return <aside className="fixed bottom-4 right-4 z-[90] max-w-[90vw] rounded-2xl bg-[#302550] p-4 text-sm text-white shadow-xl">
    <p>{error ? 'Не удалось установить обновление' : 'ECHO '+version+' · перезапуск через '+seconds+' с'}</p>
    <button className="mt-2 rounded-lg bg-violet-500 px-3 py-2" onClick={()=>setLater(true)}>Позже</button>
  </aside>;
}
