export const titles={tic:'Крестики-нолики',check:'Шашки',golf:'Мини-гольф'};
export type Kind=keyof typeof titles;
export type State={kind:Kind;cells:number[];turn:number;forced:number;winner:number;ply:number;path?:number[][]};
export function initial(kind:Kind):State{
 const cells=kind==='tic'?Array(9).fill(0):kind==='golf'?[36,120,36,140]:
 Array.from({length:64},(_,i)=>(i+Math.floor(i/8))%2?(i<24?-1:i>=40?1:0):0);
 return {kind,cells,turn:1,forced:-1,winner:0,ply:0};
}
export function legal(s:State):number[][]{
 const steps:number[][]=[],jumps:number[][]=[];
 s.cells.forEach((v,i)=>{
  if(v*s.turn<=0||s.forced>=0&&s.forced!==i)return;
  for(const dx of [-1,1])for(const dy of [-1,1]){
   const x=i%8,y=Math.floor(i/8),d=dy*8+dx;
   if(x+dx<0||x+dx>7||y+dy<0||y+dy>7)continue;
   if(!s.cells[i+d]&&(dy===-s.turn||Math.abs(v)===2))steps.push([i,i+d]);
   if(x+2*dx>=0&&x+2*dx<8&&s.cells[i+d]*s.turn<0&&s.cells[i+2*d]===0)jumps.push([i,i+2*d]);
  }
 });
 return jumps.length?jumps:steps;
}
// One course, two balls. The aim vector also determines shot power.
function shoot(s:State,tx:number,ty:number){
 if(tx<0||ty<0||tx>400||ty>240)return false;
 const k=s.turn===1?0:2;
 let x=s.cells[k],y=s.cells[k+1];
 const distance=Math.hypot(tx-x,ty-y);
 if(distance<3)return false;
 const scale=Math.min(0.026,4/distance);
 let vx=(tx-x)*scale,vy=(ty-y)*scale;
 s.path=[[x,y]];
 for(let i=0;i<320&&Math.hypot(vx,vy)>.06;i++){
  const ox=x;
  x+=vx;y+=vy;
  if(x<7||x>393){vx*=-.8;x=Math.max(7,Math.min(x,393))}
  if(y<7||y>233){vy*=-.8;y=Math.max(7,Math.min(y,233))}
  if(x>175&&x<215&&y>65&&y<175){
   if(ox<=175||ox>=215){x=ox<=175?175:215;vx*=-.8}
   else{y-=vy;vy*=-.8}
  }
  vx*=.986;vy*=.986;
  s.path.push([x,y]);
  if(Math.hypot(x-354,y-120)<12){s.winner=s.turn;break}
 }
 s.cells[k]=x;s.cells[k+1]=y;
 return true;
}
export function move(prev:State,a:number,b:number):State|null{
 if(prev.winner||!Number.isInteger(a)||!Number.isInteger(b))return null;
 const s={...prev,cells:prev.cells.slice(),ply:prev.ply+1};
 const c=s.cells;
 if(s.kind==='tic'){
  if(a<0||a>=9||c[a]!==0)return null;
  c[a]=s.turn;
  if([[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]].some(line=>line.every(i=>c[i]===s.turn)))s.winner=s.turn;
  else if(!c.includes(0))s.winner=2;
 }else if(s.kind==='check'){
  if(!legal(s).some(([x,y])=>a===x&&b===y))return null;
  c[b]=c[a];c[a]=0;
  if(b<8||b>=56)c[b]=2*s.turn;
  if(Math.abs(b-a)>9){
   c[(a+b)/2]=0;s.forced=b;
   if(legal(s).some(([x,y])=>Math.abs(x-y)>9))return s;
  }
  s.forced=-1;
  if(!legal({...s,turn:-s.turn}).length)s.winner=s.turn;
 }else if(!shoot(s,a,b))return null;
 s.turn*=-1;
 if(s.ply>=300&&!s.winner)s.winner=2;
 return s;
}
