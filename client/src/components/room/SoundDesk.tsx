import {LinkSource} from '../../../activities/LinkSource';
import {useEffect,useRef,useState} from 'react';
import {Track,type Room} from 'livekit-client';
import {serverAddress} from '../../services/api';

function library(key:string, files?:File[]):Promise<File[]> {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('echo-soundboard',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('clips');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction('clips',files?'readwrite':'readonly');
      const store=tx.objectStore('clips');
      const result=files?store.put(files,key):store.get(key);
      tx.oncomplete=()=>{db.close();resolve(files ?? result.result ?? []);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}

function createMixer(room:Room,player:HTMLAudioElement){
  const context=new AudioContext();
  const stream=context.createMediaStreamDestination();
  const gain=context.createGain();
  gain.gain.value=0.5;
  gain.connect(stream);
  gain.connect(context.destination);
  context.createMediaElementSource(player).connect(gain);
  const track=stream.stream.getAudioTracks()[0];
  const local=room.localParticipant;
  let publishing:Promise<unknown>|undefined;
  let clip:AudioBufferSourceNode|undefined;
  let closed=false;
  async function ready(){
    await context.resume();
    if(closed) throw new Error();
    publishing ??=local.publishTrack(track,{name:'ECHO Music',source:Track.Source.Unknown,dtx:false,forceStereo:true})
      .catch(error=>{publishing=undefined;throw error;});
    await publishing;
    if(closed) throw new Error();
  }
  return {
    gain,ready,
    async play(file:File){
      await ready();
      const buffer=await context.decodeAudioData(await file.arrayBuffer());
      if(closed)return;
      if(buffer.duration>20) throw new Error('Для панели выберите звук до 20 секунд');
      clip?.stop();
      clip=context.createBufferSource();
      clip.buffer=buffer;
      clip.connect(gain);
      clip.start();
    },
    stop(){clip?.stop();player.pause();},
    close(){
      closed=true;
      player.pause();
      clip?.stop();
      track.stop();
      void publishing?.then(()=>local.unpublishTrack(track)).catch(()=>undefined);
      void context.close();
    }
  };
}

export function SoundDesk({room,id}:{room:Room;id:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const audio=useRef<HTMLAudioElement>(null);
  const mixer=useRef<ReturnType<typeof createMixer>>();
  const url=useRef('');
  const key=serverAddress()+'|'+id;
  const [files,setFiles]=useState<File[]>([]);
  const [song,setSong]=useState('');
  const [playing,setPlaying]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(true);
  useEffect(()=>{
    let active=true;
    library(key).then(list=>{if(active)setFiles(list);})
      .catch(()=>setError('Не удалось открыть библиотеку звуков'))
      .finally(()=>{if(active)setBusy(false);});
    return ()=>{
      active=false;
      mixer.current?.close();
      mixer.current=undefined;
      URL.revokeObjectURL(url.current);
    };
  },[key,room]);
  async function save(next:File[]){
    setBusy(true);
    try {setFiles(await library(key,next));setError('');}
    catch {setError('Не удалось сохранить звуки на устройстве');}
    finally {setBusy(false);}
  }
  async function start(file?:File){
    try {
      setError('');
      const player=audio.current!;
      const bus=mixer.current ??=createMixer(room,player);
      if(file) await bus.play(file);
      else {
        await bus.ready();
        await player.play();
      }
    } catch(e){setError(e instanceof Error && e.message.startsWith('Для панели')?e.message:'Не удалось воспроизвести звук в звонке');}
  }
  return <>
    <button type="button" className="echo-call-control" aria-label="Музыка и звуки" title="Музыка и звуки" aria-pressed={playing} onClick={()=>dialog.current?.showModal()}>♫</button>
    <dialog ref={dialog} className="echo-glass-settings m-auto max-h-[85dvh] w-[min(94vw,28rem)] space-y-4 overflow-auto rounded-3xl bg-slate-900 p-5 text-left text-sm text-white backdrop:bg-black/60">
      <div className="flex items-center justify-between"><h3 className="font-bold">Музыка в звонке</h3><button onClick={()=>dialog.current?.close()}>Закрыть</button></div>
      <LinkSource select={link=>{
        const player=audio.current!;
        player.pause();
        URL.revokeObjectURL(url.current);
        url.current='';
        player.src=link.href;
        setSong(link.hostname+' / '+link.pathname.split('/').pop());
        setError('');
      }}/>
      <input type="file" accept="audio/*" aria-label="Выбрать музыку" onChange={e=>{
        const file=e.target.files?.[0];
        if(!file)return;
        audio.current?.pause();
        URL.revokeObjectURL(url.current);
        url.current=URL.createObjectURL(file);
        audio.current!.src=url.current;
        setSong(file.name);
        e.target.value='';
      }}/>
      <audio crossOrigin="anonymous" preload="none" ref={audio} onPlay={()=>setPlaying(true)} onPause={()=>setPlaying(false)} onError={()=>setError('Проверьте доступность аудио, формат и разрешение CORS')}/>
      {song && <p className="truncate">{song}</p>}
      <div className="flex flex-wrap gap-2">
        <button disabled={!song} onClick={()=>playing?audio.current?.pause():void start()}>{playing?'Пауза':'Играть для всех'}</button>
        <button onClick={()=>{mixer.current?.stop();if(song)audio.current!.currentTime=0;}}>Остановить всё</button>
      </div>
      <label className="flex items-center gap-3">Громкость<input type="range" min="0" max="100" defaultValue="50" onChange={e=>{
        const bus=mixer.current ??=createMixer(room,audio.current!);
        bus.gain.gain.value=Number(e.target.value)/100;
      }}/></label>
      <h3 className="border-t border-white/15 pt-3 font-semibold">Звуковая панель · {files.length}/12</h3>
      <label>Добавить звук до 20 секунд и 2 МБ<input type="file" accept="audio/*" disabled={busy||files.length>=12} onChange={e=>{
        const file=e.target.files?.[0];
        e.target.value='';
        if(!file)return;
        if(file.size>2*1024*1024 || !file.type.startsWith('audio/')) return setError('Выберите аудиофайл до 2 МБ');
        void save([...files,file]);
      }}/></label>
      <div className="grid gap-2">{files.map((file,i)=><div className="flex gap-2" key={i}>
        <button className="min-w-0 flex-1 truncate text-left" onClick={()=>void start(file)}>▶ {file.name}</button>
        <button disabled={busy} aria-label={'Удалить '+file.name} onClick={()=>void save(files.filter((_,n)=>n!==i))}>×</button>
      </div>)}</div>
      <p role="alert">{error}</p>
    </dialog>
  </>;
}
