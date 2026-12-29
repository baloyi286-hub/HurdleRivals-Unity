// Single-pointer gestures for the career race. Keep the recognizer independent
// of React and the renderer so timing and cancellation can be tested.
import type {Action} from './engine';

type Point={x:number;y:number};
type Contact=Point&{id:number;started:number;maxTravel:number;swiped:boolean};
type Tap=Point&{at:number;timer:ReturnType<typeof setTimeout>};
export const DOUBLE_TAP_MS=260;
const SWIPE_PX=28;
const TAP_SLOP=12;
const TAP_MS=300;
const DOUBLE_TAP_SLOP=60;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);

export function createRaceGestures(emit:(action:Action)=>void,options:{swipePx?:number;doubleTapMs?:number}={}){
 const swipePx=options.swipePx??SWIPE_PX,doubleTapMs=options.doubleTapMs??DOUBLE_TAP_MS;
 let contact:Contact|null=null;
 let pending:Tap|null=null;
 const flushTap=(send:boolean)=>{
  if(!pending)return;
  clearTimeout(pending.timer);pending=null;
  if(send)emit('push');
 };
 const move=(id:number,x:number,y:number)=>{
  const c=contact;
  if(!c||c.id!==id||c.swiped)return;
  const dx=x-c.x,dy=y-c.y,ax=Math.abs(dx),ay=Math.abs(dy);
  c.maxTravel=Math.max(c.maxTravel,Math.hypot(dx,dy));
  // Emit immediately on crossing the threshold, not after finger release.
  // Resolve diagonals by the dominant axis; one gesture = one action.
  if(Math.max(ax,ay)<swipePx)return;
  c.swiped=true;
  flushTap(true);
  emit(ax>=ay?(dx<0?'left':'right'):(dy<0?'jump':'roll'));
 };
 return {
  start(id:number,x:number,y:number,at:number){
   if(contact)return false;
   contact={id,x,y,started:at,maxTravel:0,swiped:false};
   return true;
  },
  move,
  end(id:number,x:number,y:number,at:number){
   if(contact?.id!==id)return;
   move(id,x,y);
   const c=contact;contact=null;
   if(!c||c.swiped||c.maxTravel>TAP_SLOP||at-c.started>TAP_MS)return;
   if(pending&&at-pending.at<=doubleTapMs&&distance(pending,{x,y})<=DOUBLE_TAP_SLOP){
    flushTap(false);emit('boost');return;
   }
   flushTap(true);
   pending={x,y,at,timer:setTimeout(()=>flushTap(true),doubleTapMs)};
  },
  cancel(id:number){if(contact?.id===id)contact=null;},
  reset(){contact=null;flushTap(false);},
 };
}
