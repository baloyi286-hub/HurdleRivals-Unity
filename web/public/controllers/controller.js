'use strict';
// Same directional thresholds and double-tap timing as the mobile race.
// Optional tap, double-tap and hold gestures remain available outside the buttons.
function createPhoneGestures(emit, timers = {setTimeout:(fn,ms)=>setTimeout(fn,ms),clearTimeout:id=>clearTimeout(id)}) {
 const SWIPE=28, SLOP=12, DOUBLE_TAP=260, TAP_MAX=300, HOLD=450, DOUBLE_SLOP=60;
 let contact=null,pending=null;
 const flushTap=send=>{if(!pending)return;timers.clearTimeout(pending.timer);pending=null;if(send)emit('push')};
 const clearHold=c=>{if(c&&c.hold!=null){timers.clearTimeout(c.hold);c.hold=null}};
 function move(id,x,y){
  const c=contact;if(!c||c.id!==id||c.done)return;
  const dx=x-c.x,dy=y-c.y,ax=Math.abs(dx),ay=Math.abs(dy);
  c.travel=Math.max(c.travel,Math.hypot(dx,dy));
  if(c.travel>SLOP)clearHold(c);
  if(Math.max(ax,ay)<SWIPE)return;
  clearHold(c);c.done=true;flushTap(true);
  emit(ax>=ay?(dx<0?'left':'right'):(dy<0?'jump':'roll'));
 }
 return {
  start(id,x,y,at){
   if(contact)return false;
   const c={id,x,y,at,travel:0,done:false,hold:null};
   contact=c;c.hold=timers.setTimeout(()=>{
    if(contact===c&&!c.done&&c.travel<=SLOP){c.hold=null;c.done=true;flushTap(true);emit('throw')}
   },HOLD);
   return true;
  },
  move,
  end(id,x,y,at){
   if(contact?.id!==id)return;
   move(id,x,y);const c=contact;clearHold(c);contact=null;
   if(c.done||c.travel>SLOP||at-c.at>TAP_MAX)return;
   if(pending&&at-pending.at<=DOUBLE_TAP&&Math.hypot(x-pending.x,y-pending.y)<=DOUBLE_SLOP){
    flushTap(false);emit('boost');return;
   }
   flushTap(true);pending={x,y,at,timer:timers.setTimeout(()=>flushTap(true),DOUBLE_TAP)};
  },
  cancel(id){if(contact?.id===id){clearHold(contact);contact=null}},
  reset(){clearHold(contact);contact=null;flushTap(false)}
 };
}

const el=id=>document.getElementById(id),nameInput=el('name'),join=el('join'),controller=el('controller'),joinButton=el('joinButton'),error=el('error');
let ws=null,slot=-1,phase='lobby',joined=false,requested=false,token='',name='',athlete='',retry=null,heartbeat=null,retries=0;
const storage={get(k){try{return localStorage.getItem(k)||''}catch{return ''}},set(k,v){try{localStorage.setItem(k,v)}catch{}}};
nameInput.value=storage.get('hurdle-tv-name');
const athleteSelect=el('athlete'),portrait=el('athletePortrait');
athleteSelect.value=storage.get('hurdle-tv-athlete');
function preview(){const id=athleteSelect.value;portrait.hidden=!id;if(id)portrait.src='/portraits/'+id+'.png';}
athleteSelect.addEventListener('change',preview);preview();
function id(){let a=new Uint8Array(16);crypto.getRandomValues(a);return Array.from(a,b=>b.toString(16).padStart(2,'0')).join('')}
try{token=sessionStorage.getItem('hurdle-tv-token')||id();sessionStorage.setItem('hurdle-tv-token',token)}catch{token=id()}
const send=m=>{if(ws&&ws.readyState===WebSocket.OPEN){ws.send(JSON.stringify(m));return true}return false};
const surface=el('race'),feedback=el('gestureFeedback'),raceStatus=el('raceStatus');
const actionLabels={left:'LEFT',right:'RIGHT',jump:'JUMP',roll:'ROLL',push:'PUSH',boost:'BOOST',throw:'THROW'};
let feedbackTimer=null, racing=false;
const active=()=>joined&&phase==='playing'&&!document.hidden;
function emitAction(action){
 if(!active()||!send({type:'action',action}))return;
 feedback.textContent=actionLabels[action];
 surface.classList.add('gesture-active');
 clearTimeout(feedbackTimer);feedbackTimer=setTimeout(()=>{surface.classList.remove('gesture-active');feedback.textContent='Swipe or tap'},480);
}
const gestures=createPhoneGestures(emitAction);
function resetGestures(){gestures.reset();for(const button of surface.querySelectorAll('button[data-action]'))button.classList.remove('pressed');clearTimeout(feedbackTimer);surface.classList.remove('gesture-active');feedback.textContent='Swipe or tap'}
function setRacing(value){
 if(racing!==value){resetGestures();racing=value}
 surface.hidden=!value;document.body.classList.toggle('racing',value);
}
function showError(message){setRacing(false);error.textContent=message;error.hidden=false;join.hidden=false;controller.hidden=true;joinButton.disabled=false}
function showState(players){const ready=players.filter(p=>p&&p.connected).length;el('count').textContent=ready+' / 8 players connected';el('status').textContent='PLAYER '+(slot+1)+' · '+name+(athlete?' · '+athlete[0].toUpperCase()+athlete.slice(1):'')+' · '+(joined?'CONNECTED':'RECONNECTING');el('status').classList.toggle('online',joined);el('waiting').hidden=joined&&phase==='playing';setRacing(joined&&phase==='playing');raceStatus.textContent=el('status').textContent;el('waitingTitle').textContent=!joined?'RECONNECTING…':phase==='paused'?'RACE PAUSED':phase==='finished'?'RACE COMPLETE':"YOU’RE CONNECTED!";el('waitingText').textContent=!joined?'Keep this page open. Reconnecting to the TV.':phase==='paused'?'Waiting for all race players and the TV to resume.':phase==='finished'?'Wait for the next race.':'Waiting for the TV to start the race.'}
let players=[];
function reconnect(){clearTimeout(retry);if(!requested)return;retry=setTimeout(connect,Math.min(3000,350*Math.pow(1.5,Math.min(retries++,6))))}
function connect(){if(!requested)return;clearTimeout(retry);clearInterval(heartbeat);const port=window.__HURDLE_WS_PORT__;if(!port){showError('TV controller server is not ready. Rescan the QR code.');requested=false;return}
 let socket;try{socket=new WebSocket('ws://'+location.hostname+':'+port+'/')}catch{reconnect();return}
 ws=socket;const timeout=setTimeout(()=>{if(socket.readyState!==WebSocket.OPEN)socket.close()},6000);
 socket.onopen=()=>{clearTimeout(timeout);send({type:'join',name,token,athlete});heartbeat=setInterval(()=>send({type:'ping'}),1500)};
 socket.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch{return}if(socket!==ws)return;
  if(m.type==='joined'){slot=m.slot;joined=true;retries=0;name=m.name||name;athlete=m.athlete||athlete;join.hidden=true;controller.hidden=false;showState(players)}
  if(m.type==='state'){phase=m.phase;players=m.players||[];showState(players)}
  if(m.type==='error'){requested=false;joined=false;showError(m.message);socket.close()}
 };
 socket.onerror=()=>socket.close();
 socket.onclose=()=>{clearTimeout(timeout);clearInterval(heartbeat);if(socket!==ws)return;joined=false;joinButton.disabled=false;if(slot>=0){showState(players)}else if(requested){error.hidden=false;error.textContent='Connecting to TV… Check that both devices are on the same network.'}reconnect()};
}
function start(){name=nameInput.value.trim().slice(0,20);if(!name){nameInput.focus();return}storage.set('hurdle-tv-name',name);athlete=athleteSelect.value;storage.set('hurdle-tv-athlete',athlete);error.hidden=true;joinButton.disabled=true;requested=true;retries=0;connect()}
joinButton.addEventListener('click',start);nameInput.addEventListener('keydown',e=>{if(e.key==='Enter')start()});
// One continuous touchpad. A swipe fires when it crosses the threshold,
// rather than waiting for pointerup or a network round trip.
surface.addEventListener('pointerdown',e=>{
 if(!active()||(e.pointerType==='mouse'&&e.button!==0))return;
 e.preventDefault();
 if(gestures.start(e.pointerId,e.clientX,e.clientY,performance.now())){
  try{surface.setPointerCapture(e.pointerId)}catch{}
 }
});
surface.addEventListener('pointermove',e=>{if(active())gestures.move(e.pointerId,e.clientX,e.clientY)});
surface.addEventListener('pointerup',e=>{if(active())gestures.end(e.pointerId,e.clientX,e.clientY,performance.now());else gestures.cancel(e.pointerId)});
for(const event of ['pointercancel','lostpointercapture'])surface.addEventListener(event,e=>gestures.cancel(e.pointerId));
// Separate action targets: an action press never starts a swipe/tap/hold.
// Fire on pointerdown for both primary and secondary fingers so players
// can swipe with one thumb and boost/push/throw with the other.
for(const button of surface.querySelectorAll('button[data-action]')){
 button.addEventListener('pointerdown',e=>{
  e.stopPropagation();e.preventDefault();
  if(!active()||(e.pointerType==='mouse'&&e.button!==0))return;
  button.classList.add('pressed');
  try{button.setPointerCapture(e.pointerId)}catch{}
  emitAction(button.dataset.action);
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture']){
  button.addEventListener(event,e=>{e.stopPropagation();button.classList.remove('pressed')});
 }
 button.addEventListener('click',e=>{
  e.stopPropagation();e.preventDefault();
  // Keyboard/assistive clicks have detail zero and no pointer source.
  if(e.detail===0&&!e.pointerType)emitAction(button.dataset.action);
 });
}
surface.addEventListener('contextmenu',e=>e.preventDefault());
window.addEventListener('blur',resetGestures);
document.addEventListener('visibilitychange',()=>{if(document.hidden)resetGestures();if(!document.hidden&&requested&&(!ws||ws.readyState===WebSocket.CLOSED))connect()});
window.addEventListener('pagehide',()=>{resetGestures();requested=false;ws?.close()});
