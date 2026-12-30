'use strict';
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
function showError(message){error.textContent=message;error.hidden=false;join.hidden=false;controller.hidden=true;joinButton.disabled=false}
function showState(players){const ready=players.filter(p=>p&&p.connected).length;el('count').textContent=ready+' / 8 players connected';el('status').textContent='PLAYER '+(slot+1)+' · '+name+(athlete?' · '+athlete[0].toUpperCase()+athlete.slice(1):'')+' · '+(joined?'CONNECTED':'RECONNECTING');el('status').classList.toggle('online',joined);el('waiting').hidden=joined&&phase==='playing';el('race').hidden=!joined||phase!=='playing';el('waitingTitle').textContent=!joined?'RECONNECTING…':phase==='paused'?'RACE PAUSED':phase==='finished'?'RACE COMPLETE':"YOU’RE CONNECTED!";el('waitingText').textContent=!joined?'Keep this page open. Reconnecting to the TV.':phase==='paused'?'Waiting for all race players and the TV to resume.':phase==='finished'?'Wait for the next race.':'Waiting for the TV to start the race.'}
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
document.querySelectorAll('[data-action]').forEach(button=>button.addEventListener('pointerdown',e=>{e.preventDefault();if(joined&&phase==='playing')send({type:'action',action:button.dataset.action})}));
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&requested&&(!ws||ws.readyState===WebSocket.CLOSED))connect()});
window.addEventListener('pagehide',()=>{requested=false;ws?.close()});
