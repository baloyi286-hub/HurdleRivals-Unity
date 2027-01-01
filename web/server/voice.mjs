import { WebSocketServer, WebSocket } from 'ws';
import { randomBytes, createHmac } from 'node:crypto';

// Voice is a separate connection and never enters the game's tick/input queue.
export function createVoiceHub(sessions) {
 const wss=new WebSocketServer({noServer:true,maxPayload:16384,perMessageDeflate:false});
 const valid=p=>p&&p.ws&&!p.left&&sessions.get(p.token)===p&&p.room.players.includes(p);
 const active=p=>valid(p)&&p.voice?.readyState===WebSocket.OPEN;
 const send=(ws,msg,media=false)=>{
  if(ws?.readyState!==WebSocket.OPEN)return;
  if(ws.bufferedAmount>(media?32768:262144)){if(!media)ws.close(1013,'Voice overloaded');return;}
  try{ws.send(JSON.stringify(msg));}catch{}
 };
 const roster=room=>{
  const peers=room.players.filter(active).map(p=>({id:p.id,epoch:p.voice.epoch,mic:!!p.voice.mic,speaking:!!p.voice.speaking}));
  for(const p of room.players.filter(active))send(p.voice,{type:'roster',peers});
 };
 const close=p=>{
  const ws=p?.voice;if(!ws)return;
  p.voice=null;ws.player=null;ws.close(4000,'Voice room left');roster(p.room);
 };
 const iceServers=p=>{
  const servers=[{urls:'stun:stun.l.google.com:19302'}];
  // Optional coturn REST credentials are short-lived; secret never leaves Railway.
  const urls=(process.env.VOICE_TURN_URLS||'').split(',').map(s=>s.trim()).filter(s=>/^turns?:[^\s]+$/.test(s));
  const secret=process.env.VOICE_TURN_SECRET;
  if(urls.length&&secret){
   const username=Math.floor(Date.now()/1000+3600)+':'+p.id;
   servers.push({urls,username,credential:createHmac('sha1',secret).update(username).digest('base64')});
  }
  return servers;
 };
 wss.on('connection',ws=>{
  ws.alive=true;ws.mic=false;ws.speaking=false;
  let windowAt=Date.now(),count=0,mediaCount=0;
  const deadline=setTimeout(()=>{if(!ws.player)ws.close(4003,'Voice authorization required');},8000);
  send(ws,{type:'hello'});
  ws.on('pong',()=>{ws.alive=true;});
  ws.on('error',()=>{});
  ws.on('close',()=>{clearTimeout(deadline);const p=ws.player;if(p&&p.voice===ws){p.voice=null;roster(p.room);}});
  ws.on('message',(raw,binary)=>{
   if(binary)return ws.close(1003,'Text only');
   if(Date.now()-windowAt>=1000){windowAt=Date.now();count=0;mediaCount=0;}
   if(++count>150)return ws.close(1008,'Voice rate limit');
   let m;try{m=JSON.parse(raw.toString());}catch{return;}
   if(!m||typeof m!=='object'||Array.isArray(m))return;
   if(!ws.player){
    if(m.type!=='auth'||typeof m.token!=='string'||typeof m.code!=='string')return ws.close(4003,'Voice authorization required');
    const p=sessions.get(m.token);
    if(!valid(p)||p.room.code!==m.code)return ws.close(4003,'Join the game room first');
    if(p.voice){p.voice.player=null;p.voice.close(4001,'Voice reconnected');}
    p.voice=ws;ws.player=p;ws.epoch=randomBytes(8).toString('hex');clearTimeout(deadline);
    send(ws,{type:'authorized',id:p.id,iceServers:iceServers(p)});roster(p.room);return;
   }
   const p=ws.player;
   if(!valid(p)||p.voice!==ws){return ws.close(4003,'Voice room left');}
   const room=p.room;
   if(m.type==='ping'){send(ws,{type:'pong'});return;}
   if(m.type==='mic'){
    const on=m.enabled===true;if(ws.mic===on)return;ws.mic=on;ws.speaking=false;roster(room);return;
   }
   if(m.type==='speaking'){
    const on=ws.mic&&m.active===true;if(ws.speaking!==on){ws.speaking=on;roster(room);}return;
   }
   if(m.type==='signal'){
    const target=room.players.find(q=>q.id===m.to&&q.id!==p.id&&active(q)&&q.voice.epoch===m.epoch);
    if(!target)return;
    const s=m.signal;if(!s||typeof s!=='object')return;
    let signal;
    if(s.description&&['offer','answer'].includes(s.description.type)&&typeof s.description.sdp==='string'&&s.description.sdp.length<=12000){
     const sdp=s.description.sdp;
     if(!/^m=audio /m.test(sdp)||/^m=(?!audio )/m.test(sdp))return;
     signal={description:{type:s.description.type,sdp}};
    }else if(s.candidate&&typeof s.candidate.candidate==='string'&&s.candidate.candidate.length<=1800){
     const c=s.candidate;
     signal={candidate:{candidate:c.candidate,sdpMid:typeof c.sdpMid==='string'?c.sdpMid.slice(0,32):null,sdpMLineIndex:Number.isInteger(c.sdpMLineIndex)?c.sdpMLineIndex:null,usernameFragment:typeof c.usernameFragment==='string'?c.usernameFragment.slice(0,256):undefined}};
    }else if(typeof s.direct==='boolean')signal={direct:s.direct};
    else return;
    send(target.voice,{type:'signal',from:p.id,epoch:ws.epoch,signal});return;
   }
   if(m.type==='audio'){
    // 40ms of 16kHz mono G.711 mu-law, strictly bounded. Forward only to
    // opted-in, authenticated room members; no storing, mixing or recording.
    if(!ws.mic||++mediaCount>32||typeof m.data!=='string'||m.data.length!==856||!/^[A-Za-z0-9+/]{854}==$/.test(m.data)||!Array.isArray(m.to)||m.to.length>7)return;
    const targets=new Set(m.to);
    for(const q of room.players)if(q!==p&&active(q)&&targets.has(q.id))send(q.voice,{type:'audio',from:p.id,epoch:ws.epoch,data:m.data},true);
   }
  });
 });
 const heartbeat=setInterval(()=>{for(const ws of wss.clients){if(!ws.alive)ws.terminate();else{ws.alive=false;ws.ping();}}},15000);heartbeat.unref();
 return {wss,close};
}
