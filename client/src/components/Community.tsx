import {CopyName} from './Personal';
import {resizeProfileImage} from '../services/avatar';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {apiClient,type Card,type Friend,type RoomMessage} from '../services/api';
import {SafetyActions} from './Safety';

function Awards({card}:{card:Card}){
  return <div className="flex flex-wrap gap-2 text-xs">
    {card.badges.map(b=><span className="rounded-full bg-indigo-500/25 px-3 py-1" key={b}>✦ {b}</span>)}
    {card.achievements.map(a=><span className="rounded-full bg-amber-400/15 px-3 py-1" key={a}>★ {a}</span>)}
  </div>;
}

export const OpenConversation=createContext<(peer:[string,string])=>void>(()=>{});

function ContactActions({id,name,close}:{id:string;name:string;close:()=>void}){
  const openConversation=useContext(OpenConversation);
  const [status,setStatus]=useState<Friend['status']|'none'|'loading'>('loading');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function refresh(){
    const friends=await apiClient.listFriends();
    setStatus(friends.find(friend=>friend.id===id)?.status ?? 'none');
  }
  useEffect(()=>{
    const update=()=>void refresh().catch(()=>setError('Не удалось обновить статус дружбы'));
    update();
    const timer=window.setInterval(update,5000);
    return ()=>window.clearInterval(timer);
  },[id]);
  async function add(){
    setError('');
    setBusy(true);
    try {
      if(status==='incoming') await apiClient.respondToFriend(id,true);
      else await apiClient.requestFriend(name);
      await refresh();
    } catch {setError('Не удалось изменить статус дружбы');}
    finally {setBusy(false);}
  }
  return <div className="space-y-2 border-b border-white/10 pb-3">
    {status!=='friend' && <button type="button" className="w-full" disabled={busy || status==='loading' || status==='outgoing'} onClick={()=>void add()}>
      {status==='incoming'?'Принять заявку':status==='outgoing'?'Заявка отправлена':status==='loading'?'Загрузка…':'Добавить в друзья'}
    </button>}
    <button type="button" className="w-full" disabled={status!=='friend'} title={status==='friend'?undefined:'Чат доступен после подтверждения дружбы'}
      onClick={()=>{close();openConversation([id,name]);}}>Открыть чат</button>
    {error && <p role="alert">{error}</p>}
  </div>;
}

export function ProfileButton({id,children,className,name}:{id:string;children:ReactNode;className?:string;name:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [card,setCard]=useState<Card>();
  const [error,setError]=useState(false);
  async function open(){
    setCard(undefined);
    setError(false);
    dialog.current?.showModal();
    try {
      const result=await apiClient.card(id);
      if(dialog.current?.open)setCard(result);
    } catch {setError(true);}
  }
  return <>
    <button type="button" className={className} aria-label={'Профиль · '+name} onClick={()=>void open()}>{children}</button>
    <dialog ref={dialog} onClose={()=>setCard(undefined)} aria-label={'Профиль · '+name} className="echo-glass-settings m-auto max-h-[88dvh] w-[min(92vw,24rem)] overflow-auto rounded-3xl bg-slate-900 text-left text-sm font-normal text-white backdrop:bg-black/60">
      <div className="h-28 bg-gradient-to-br from-indigo-700 via-violet-500 to-cyan-300">
        {card?.banner && <img className="h-full w-full object-cover" alt="" src={card.banner}/>}
      </div>
      <button type="button" aria-label="Закрыть" className="absolute right-3 top-3" onClick={()=>dialog.current?.close()}>×</button>
      {card?<div className="relative -mt-10 space-y-3 px-5 pb-5">
        <div data-frame={card.frame} className="grid h-20 w-20 place-items-center overflow-hidden rounded-full bg-indigo-800 text-2xl text-white">
          {card.avatar?<img alt="" className="h-full w-full object-cover" src={card.avatar}/>:card.name[0]}
        </div>
        <h3 className="break-all text-xl font-bold" style={{color:card.color||undefined}}>{card.name}</h3>
        <CopyName name={card.name}/>
        {card.custom_status && <p className="break-words text-sm">{card.custom_status}</p>}
        <Awards card={card}/>
        <p className="whitespace-pre-wrap break-words">{card.bio}</p>
        <ContactActions id={id} name={card.name} close={()=>dialog.current?.close()}/>
        <SafetyActions id={id} name={card.name}/>
      </div>:<p className="p-5">{error?'Профиль недоступен':'Загрузка…'}</p>}
    </dialog>
  </>;
}

export function Customize({id}:{id:string}){
  const [card,setCard]=useState<Card>();
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let active=true;
    apiClient.card(id).then(c=>{if(active)setCard(c);}).catch(()=>setStatus('Карточка недоступна'));
    return ()=>{active=false;};
  },[id]);
  if(!card) return <p>{status}</p>;
  return <section className="space-y-3 border-t border-white/10 pt-4 text-sm">
    <h3 className="font-semibold">Карточка профиля</h3>
    {card.banner && <img alt="Баннер" className="aspect-[3/1] w-full rounded-xl object-cover" src={card.banner}/>}
    <label className="block">Баннер · автоматическое сжатие<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={async e=>{
      const file=e.target.files?.[0];
      if(!file)return;
      e.target.value='';
      setBusy(true);
      try {
        const banner=await resizeProfileImage(file,true);
        setCard(c=>c && {...c,banner});
        setStatus('');
      } catch {setStatus('Не удалось обработать баннер. Выберите JPEG, PNG или WebP');} finally {setBusy(false);}
    }}/></label>
    {card.banner && <button onClick={()=>setCard({...card,banner:null})}>Убрать баннер</button>}
    <label className="grid gap-1">О себе<textarea rows={3} maxLength={300} value={card.bio} onChange={e=>setCard({...card,bio:e.target.value})}/></label>
    <label className="grid gap-1">Рамка аватара<select value={card.frame} onChange={e=>setCard({...card,frame:e.target.value})}>
      <option value="none">Без рамки</option><option value="aurora">Сияние</option><option value="gold">Золото</option><option value="ice">Лёд</option>
    </select></label>
    <button disabled={busy} onClick={async()=>{
      setBusy(true);
      try {await apiClient.customize(card);setStatus('Карточка сохранена');}
      catch {setStatus('Не удалось сохранить карточку');} finally {setBusy(false);}
    }}>Сохранить карточку</button>
    <p role="status">{status}</p>
    <h3>Значки и достижения</h3><Awards card={card}/>
    {card.achievements.length===0 && <p>Напишите первое сообщение в комнате, чтобы получить достижение.</p>}
    <details><summary className="cursor-pointer">Коллекция пасхалок · {card.collection.length}</summary>
      <div className="mt-3 flex flex-wrap gap-2">{card.collection.map(code=>
        <span key={code} className="rounded-xl border px-3 py-2 font-mono" style={{borderColor:'#'+code.slice(0,6)}}>{['✧','☄','☾','❖','✺','♢'][parseInt(code.slice(0,2),16)%6]} {['Орион','Вега','Лира','Альтаир','Сириус','Кассиопея','Андромеда','Полярис'][parseInt(code.slice(2,4),16)%8]} · {code.slice(-4).toUpperCase()}</span>)}</div>
    </details>
  </section>;
}

export function PollCreator({id}:{id:string}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  return <>
    <button type="button" className="rounded-lg bg-violet-500/20 px-2" title="Создать опрос" aria-label="Создать опрос" onClick={()=>dialog.current?.showModal()}>▥</button>
    <dialog ref={dialog} className="echo-glass-settings m-auto w-[min(92vw,25rem)] space-y-3 rounded-3xl bg-slate-900 p-5 text-white backdrop:bg-black/60">
      <h3>Новый опрос</h3>
      <input className="w-full" placeholder="Вопрос" maxLength={200}/>
      <textarea className="w-full" rows={6} placeholder="От 2 до 8 вариантов, каждый с новой строки"/>
      <p role="alert">{error}</p>
      <div className="flex justify-end gap-2"><button type="button" onClick={()=>dialog.current?.close()}>Отмена</button>
      <button type="button" disabled={busy} onClick={async()=>{
        const node=dialog.current!;
        const input=node.querySelector('input')!, lines=node.querySelector('textarea')!;
        setBusy(true);
        try{
          await apiClient.poll(id,input.value.trim(),lines.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean));
          input.value=lines.value='';
          setError('');
          node.close();
        }catch(e){setError(e instanceof Error?e.message:'Ошибка отправки');}finally{setBusy(false);}
      }}>Отправить</button></div>
    </dialog>
  </>;
}
export function Poll({message,vote}:{message:RoomMessage;vote:(index:number)=>void}){
  const options:string[]=JSON.parse(message.poll!);
  const votes:number[]=JSON.parse(message.votes);
  return <div className="mt-2 grid min-w-0 gap-2 text-sm">{options.map((label,i)=>{
    const count=votes.filter(n=>n===i).length;
    const percent=Math.round(count*100/Math.max(1,votes.length));
    return <button type="button" key={i} aria-pressed={message.choice===i} onClick={()=>vote(i)}
      className="flex items-center justify-between gap-3 rounded-xl border border-violet-300/30 p-2 text-left"
      style={{background:'linear-gradient(90deg, #9074ff55 '+percent+'%, transparent '+percent+'%)'}}>
      <span className="break-all">{message.choice===i?'✓ ':''}{label}</span><span>{count} · {percent}%</span>
    </button>;
  })}<small>Голосов · {votes.length}</small></div>;
}
