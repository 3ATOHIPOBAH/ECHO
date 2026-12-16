import {useState,useEffect} from 'react';
import {keyOptions,usePreferences} from '../../hooks/preferences';
import { Toggle } from './Toggle';

export function SettingsScreen({id,light,onThemeChange}:{id:string;light:boolean;onThemeChange:(light:boolean)=>void}) {
  const {values,save}=usePreferences(id);
  const [devices,setDevices]=useState<MediaDeviceInfo[]>([]);
  const [error,setError]=useState('');
  useEffect(()=>{
    let active=true;
    const media=navigator.mediaDevices;
    if(!media) return;
    const refresh=()=>media.enumerateDevices().then(items=>{
      if(active) setDevices(items);
    }).catch(()=>{if(active)setError('Не удалось получить список устройств');});
    void refresh();
    media.addEventListener('devicechange',refresh);
    return ()=>{active=false;media.removeEventListener('devicechange',refresh);};
  },[]);
  async function revealDevices(){
    try {
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      stream.getTracks().forEach(track=>track.stop());
      setDevices(await navigator.mediaDevices.enumerateDevices());
      setError('');
    } catch {setError('Разрешите доступ к микрофону в настройках устройства или браузера');}
  }
  const shortcuts={ptt:'Push-to-Talk',mic:'Микрофон вкл/выкл',settings:'Настройки'};
  const fields=['ptt','mic','settings'] as const;
  return <div className="w-full max-w-xl space-y-4">
    <section className="echo-glass-settings space-y-3 p-5 text-sm">
      <h3 className="font-semibold">Звук</h3>
      {(['audioinput','audiooutput'] as const).map(kind=>{
        const label=kind==='audioinput'?'Микрофон':'Динамики';
        const supported=kind==='audioinput'||'setSinkId' in HTMLMediaElement.prototype;
        const list=devices.filter(d=>d.kind===kind && d.deviceId && d.deviceId!=='default');
        return <label key={kind} className="grid gap-1">{label}
          <select className="min-w-0 rounded-xl bg-[#283247] p-2" disabled={!supported}
            value={values[kind]} onChange={e=>save(kind,e.target.value)}>
            <option value="default">{supported?'По умолчанию':'Выбор в настройках системы'}</option>
            {values[kind]!=='default' && !list.some(d=>d.deviceId===values[kind]) && <option disabled value={values[kind]}>Устройство недоступно</option>}
            {list.map((d,i)=><option key={d.deviceId} value={d.deviceId}>{d.label || label+' '+(i+1)}</option>)}
          </select>
        </label>;
      })}
      <button className="rounded-xl bg-violet-500/20 px-3 py-2" onClick={()=>void revealDevices()}>Разрешить доступ и обновить список</button>
      {error && <p role="alert">{error}</p>}
    </section>
    <section className="echo-glass-settings space-y-3 p-5 text-sm">
      <h3 className="font-semibold">Горячие клавиши</h3>
      {fields.map(field=><label key={field} className="flex flex-wrap items-center justify-between gap-2">
        {shortcuts[field]}
        <select className="rounded-xl bg-[#283247] p-2" value={values[field]} onChange={e=>save(field,e.target.value)}>
          {keyOptions(field).map(k=><option key={k.code} value={k.code}
            disabled={fields.some(other=>other!==field && values[other]===k.code)}>{k.label}</option>)}
        </select>
      </label>)}
    </section>
      <div className="echo-glass-settings p-5">
        <h3 className="text-sm font-semibold text-white mb-4">Внешний вид</h3>
        <div className="mb-4 flex flex-wrap items-center gap-4 text-sm">
          <label>Акцент <input type="color" value={values.accent||'#7056c8'} onChange={e=>save('accent',e.target.value)}/></label>
          <label>Панели <input type="color" value={values.surface||'#192334'} onChange={e=>save('surface',e.target.value)}/></label>
          <button onClick={()=>{save('accent','');save('surface','');}}>Сбросить цвета</button>
        </div>
        <Toggle label="Светлая тема" checked={light} onChange={event => onThemeChange(event.target.checked)} />
      </div>
    </div>;
}