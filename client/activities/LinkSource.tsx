import {useState} from 'react';
export function audioLink(text:string){
  const u=new URL(text.trim());
  if(u.protocol!=='https:'||u.username||u.password||!/[.](mp3|wav|ogg|opus|m4a|aac|flac|webm)$/i.test(u.pathname))throw Error();
  return u;
}
export function LinkSource({select}:{select:(url:URL)=>void}){
  const [value,setValue]=useState('');
  const [own,setOwn]=useState(false);
  const [error,setError]=useState(false);
  return <form className="space-y-2" onSubmit={e=>{
    e.preventDefault();
    if(!own)return;
    try{select(audioLink(value));setError(false);setValue('');setOwn(false)}catch{setError(true)}
  }}>
    <label>Прямая ссылка на аудио
      <input type="url" required placeholder="https://…/track.mp3" value={value}
        className="block w-full rounded-lg bg-black/20 p-2" onChange={e=>setValue(e.target.value)}/>
    </label>
    <p className="text-xs opacity-80">Нужен HTTPS и разрешение CORS. Страницы стримингов не поддерживаются.</p>
    <label className="flex items-center gap-2"><input type="checkbox" checked={own} onChange={e=>setOwn(e.target.checked)}/>Моя запись или свободное аудио для трансляции</label>
    <button disabled={!own||!value.trim()}>Выбрать по ссылке</button>
    {error&&<p role="alert">Укажите прямую ссылку на MP3, WAV, OGG, OPUS, M4A, AAC, FLAC или WebM.</p>}
  </form>
}
