import {useEffect,useRef,useState} from 'react';
import {RoomEvent,type Room,type RemoteParticipant} from 'livekit-client';
import {initial,legal,move,titles,type State,type Kind} from './rules';
import './games.css';

const topic='echo.games.1';
const modes=Object.keys(titles) as Kind[];
type Match={id:string;peer:string;seat:number;waiting:boolean;state:State};
type Packet={id:string;op:'offer'|'accept'|'end'|'move';kind?:Kind;ply?:number;a?:number;b?:number};
export function Games({room,names}:{room:Room;names:Record<string,{username:string}>}){
 const dialog=useRef<HTMLDialogElement>(null);
 const current=useRef<Match|null>(null);
 const [game,setGame]=useState<Match|null>(null);
 const [target,setTarget]=useState('');
 const [pick,setPick]=useState(-1);
 const [note,setNote]=useState('');
 const [players,setPlayers]=useState(()=>Array.from(room.remoteParticipants.keys()));
 const label=(id:string)=>names[id]?.username||room.remoteParticipants.get(id)?.name||'Участник '+id.slice(0,5);
 function update(g:Match|null){current.current=g;setGame(g);setPick(g?.state.forced??-1);setNote('')}
 function send(peer:string,p:Packet){
  if(!peer)return;
  void room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(p)),{reliable:true,topic,destinationIdentities:[peer]})
   .catch(()=>{if(current.current?.id===p.id){update(null);setNote('Связь потеряна. Начните заново.')}});
 }
 useEffect(()=>{
  function receive(bytes:Uint8Array,from?:RemoteParticipant,_kind?:unknown,key?:string){
   if(key!==topic||!from||bytes.length>320)return;
   let p:Packet;
   try{p=JSON.parse(new TextDecoder().decode(bytes))}catch{return}
   if(!p||typeof p.id!=='string'||!/^[a-f0-9-]{36}$/.test(p.id))return;
   const g=current.current;
   if(p.op==='offer'&&p.kind&&modes.includes(p.kind)){
    if(g){if(g.id!==p.id)send(from.identity,{id:p.id,op:'end'});return}
    update({id:p.id,peer:from.identity,seat:-1,waiting:true,state:initial(p.kind)});return;
   }
   if(!g||g.id!==p.id||g.peer!==from.identity)return;
   if(p.op==='end'){update(null);setNote('Партия завершена или приглашение отклонено.')}
   if(p.op==='accept'&&g.waiting&&g.seat===1)update({...g,waiting:false});
   if(p.op==='move'&&!g.waiting&&g.state.turn===-g.seat&&p.ply===g.state.ply){
    const state=move(g.state,p.a!,p.b!);
    if(state)update({...g,state});
   }
  }
  function refresh(){
   setPlayers(Array.from(room.remoteParticipants.keys()));
   const peer=current.current?.peer;
   if(peer&&!room.remoteParticipants.has(peer)){update(null);setNote('Соперник вышел из звонка.')}
  }
  room.on(RoomEvent.DataReceived,receive).on(RoomEvent.ParticipantConnected,refresh).on(RoomEvent.ParticipantDisconnected,refresh);
  return ()=>{room.off(RoomEvent.DataReceived,receive).off(RoomEvent.ParticipantConnected,refresh).off(RoomEvent.ParticipantDisconnected,refresh)};
 },[room]);
 useEffect(()=>{
  if(!game?.waiting)return;
  const timer=setTimeout(()=>{if(current.current===game){send(game.peer,{op:'end',id:game.id});update(null);setNote('Время ожидания истекло.')}},60000);
  return ()=>clearTimeout(timer);
 },[game]);
 function start(kind:Kind){
  if(target&&!room.remoteParticipants.has(target))return setNote('Выберите участника в звонке.');
  const id=crypto.randomUUID();
  update({id,peer:target,seat:target?1:0,waiting:!!target,state:initial(kind)});
  send(target,{op:'offer',id,kind});
 }
 const s=game?.state;
 const can=!!s&&!!game&&!game.waiting&&!s.winner&&(!game.seat||game.seat===s.turn);
 const moves=s?.kind==='check'?legal(s):[];
 function play(a:number,b=0){
  if(!can||!game||!s||game!==current.current)return;
  const state=move(s,a,b);if(!state)return;
  update({...game,state});send(game.peer,{op:'move',id:game.id,a,b,ply:s.ply});
 }
 function cell(i:number){
  if(!s)return;
  if(s.kind==='tic')return play(i);
  if(moves.some(([x])=>x===i))setPick(i);else play(pick,i);
 }
 const invite=game?.waiting&&game.seat===-1;
 const sides=s?.kind==='tic'?['X','O']:s?.kind==='check'?['Белые','Чёрные']:['Мятный','Коралловый'];
 const side=(n:number)=>sides[n===1?0:1];
 return <>
  <button type="button" className="echo-call-control" aria-label="Игры" title="Игры" aria-pressed={!!game} onClick={()=>dialog.current?.showModal()}>
   <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M7 6h10q3 0 4 5l1 6q-1 5-6-1H8q-5 6-6 1l1-6q1-5 4-5Z M6 11h4m-2-2v4m7-1h.1m2-2h.1"/></svg>
  </button>
  {invite&&<button className="game-invite" onClick={()=>dialog.current?.showModal()}>Приглашение · {label(game.peer)}</button>}
  <dialog ref={dialog} className="echo-glass-settings games" aria-label="Игры в звонке">
   <header><strong>{s?titles[s.kind]:'Игры в звонке'}</strong><button onClick={()=>dialog.current?.close()}>Свернуть</button></header>
   {!game&&<><label>Соперник<select value={target} onChange={e=>setTarget(e.target.value)}>
    <option value="">Вдвоём на одном экране</option>
    {players.map(p=><option key={p} value={p}>{label(p)}</option>)}
   </select></label>
   {modes.map((k,i)=><button className="game-choice" key={k} onClick={()=>start(k)}><b>{['× ○','◉ ◉','⚑'][i]}</b>{titles[k]}</button>)}</>}
   {game&&s&&<>
    {game.waiting?<div>{label(game.peer)} · {invite?'Приглашает сыграть':'Ждём ответа…'}
     {invite&&<button onClick={()=>{update({...game,waiting:false});send(game.peer,{op:'accept',id:game.id})}}>Принять</button>}</div>:<>
     <p aria-live="polite">{s.winner?s.winner===2?'Ничья':'Победа · '+side(s.winner):'Ход · '+side(s.turn)}{game.peer?'  /  Вы · '+side(game.seat)+'  /  '+label(game.peer):''}</p>
     {s.kind==='golf'?<>
      <svg className="green" viewBox="0 0 400 240" onClick={e=>{
       const rect=e.currentTarget.getBoundingClientRect();
       play(Math.round(400*(e.clientX-rect.left)/rect.width),Math.round(240*(e.clientY-rect.top)/rect.height))
      }}>
       <rect width="400" height="240" fill="#125740"/><rect x="181" y="71" width="28" height="98" rx="3" fill="#a4c999"/>
       <circle cx="354" cy="120" r="12" fill="#021e1c"/><path d="M354 120V76l23 9-23 8" stroke="white" fill="#ff916d"/>
       {s.path&&<polyline points={s.path.map(p=>p.join(',')).join(' ')} stroke="white" strokeOpacity=".4" strokeDasharray="4 5" fill="none"/>}
       {[0,2].map(k=><circle key={k} cx={s.cells[k]} cy={s.cells[k+1]} r="6" stroke={s.turn===(k===0?1:-1)?'white':'#153028'} strokeWidth="2" fill={k?'#ff8b67':'#5affca'}/>)}
      </svg><small>Нажмите на поле для удара. Дальше от мяча — сильнее. Первое попадание в лунку побеждает.</small>
     </>:<div className={'board '+s.kind}>{s.cells.map((v,i)=>
      <button key={i} disabled={!can} aria-label={'Клетка '+(i+1)} data-dark={(i+Math.floor(i/8))%2} data-pick={i===pick} data-to={moves.some(([x,y])=>x===pick&&y===i)} onClick={()=>cell(i)}>
       {v!==0&&(s.kind==='tic'?side(v):<span className={v>0?'white-piece':'black-piece'}>{Math.abs(v)===2?'♛':''}</span>)}
      </button>)}</div>}
     {s.kind==='check'&&<small>Короткие дамки. Взятие обязательно, бить можно назад. После 300 ходов — ничья.</small>}
    </>}
    <button onClick={()=>{send(game.peer,{op:'end',id:game.id});update(null)}}>{game.waiting?'Отменить':'Закончить партию'}</button>
   </>}
   {note&&<p role="status">{note}</p>}
  </dialog>
 </>
}
