import {createServer} from 'node:http';
import {randomInt,randomBytes} from 'node:crypto';
import {WebSocketServer,WebSocket} from 'ws';
import {createOnlineRace,stepRace} from '../career/engine';
import {LEVEL_COUNT} from '../career/progression';
import {isAthleteId,athleteName,defaultOutfit} from '../career/athletes';

const PORT=Number(process.env.PORT||8080),MAX_ROOMS=100,MAX_CLIENTS=900;
const rooms=new Map(),sessions=new Map();
const ACTIONS=new Set(['left','right','jump','roll','push','throw','boost']);
const ALPHABET='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code=()=>Array.from({length:6},()=>ALPHABET[randomInt(ALPHABET.length)]).join('');
const token=()=>randomBytes(24).toString('hex');
const trimName=(v,athlete)=>typeof v==='string'&&v.trim()?v.trim().replace(/[\u0000-\u001f\u007f]/g,'').slice(0,20)||athleteName(athlete):athleteName(athlete);
function playerProfile(msg){
 if(!isAthleteId(msg.athlete))throw Error('Choose an athlete first.');
 const outfit=defaultOutfit(msg.athlete);
 for(const k in outfit)if(typeof msg.outfit?.[k]==='string'&&/^#[0-9a-f]{6}$/i.test(msg.outfit[k]))outfit[k]=msg.outfit[k];
 return {athlete:msg.athlete,name:trimName(msg.name,msg.athlete),outfit};
}
const server=createServer((req,res)=>{
 if(req.url==='/health'){res.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});return res.end(JSON.stringify({status:'ok',protocol:1,rooms:rooms.size,maxPlayers:8}));}
 res.writeHead(404);res.end('Not found');
});
const wss=new WebSocketServer({noServer:true,maxPayload:4096,perMessageDeflate:false});
server.on('upgrade',(req,socket,head)=>{
 const origin=req.headers.origin||'';
 // Mobile Android WebView and public website, plus local development.
 const allowed=origin==='https://hurdlerivals.online'||origin==='https://www.hurdlerivals.online'||origin==='https://appassets.androidplatform.net'||/^https:\/\/hurdle-rivals-mobile-test(?:-[a-z0-9.-]+)?\.vercel\.app$/i.test(origin)||(!process.env.RAILWAY_ENVIRONMENT&&/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
 if(req.url!='/ws'||(!allowed&&origin!=='')||wss.clients.size>=MAX_CLIENTS){socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');socket.destroy();return;}
 socket.setNoDelay(true);wss.handleUpgrade(req,socket,head,ws=>wss.emit('connection',ws));
});
const send=(ws,msg)=>{if(ws?.readyState===WebSocket.OPEN){if(ws.bufferedAmount>512*1024){ws.terminate();return;}ws.send(typeof msg==='string'?msg:JSON.stringify(msg));}};
const info=room=>({code:room.code,host:room.host,phase:room.phase,level:room.level,nextLevel:room.nextLevel??room.level,round:room.round,players:room.players.map(p=>({id:p.id,name:p.name,athlete:p.athlete,outfit:p.outfit,connected:!!p.ws,ready:p.ready}))});
const broadcast=(room,msg)=>{const data=JSON.stringify(msg);room.players.forEach(p=>send(p.ws,data));};
const lobby=room=>broadcast(room,{type:'room',room:info(room)});
function snapshot(room){
 const race=room.race;
 if(!race)return;
 room.lastSnapshotTick=room.tick;
 const n=v=>Math.round(v*1000)/1000;
 const runners=race.runners.map(r=>({s:n(r.s),lat:n(r.lat),lane:r.lane,speed:n(r.speed),y:n(r.y),finished:n(r.finished),withdrawn:!!r.withdrawn,vy:n(r.vy),roll:n(r.roll),slow:n(r.slow),fall:n(r.fall),push:n(r.push),pushDir:r.pushDir,cooldown:n(r.cooldown),boost:n(r.boost),age:n(r.age),impact:r.impact,impactSerial:r.impactSerial??0,lateralVelocity:n(r.lateralVelocity??0),landing:n(r.landing??0),gait:n(r.gait??0),bufferedMove:r.bufferedMove??null,bufferRemaining:n(r.bufferRemaining??0),anim:{...r.anim,stateTime:n(r.anim.stateTime),speedRatio:n(r.anim.speedRatio),lateralLean:n(r.anim.lateralLean),y:n(r.anim.y),vy:n(r.anim.vy)}}));
 broadcast(room,{type:'state',round:room.round,tick:room.tick,phase:room.phase,time:race.time,countdown:race.countdown,runners,acks:room.players.map(p=>p.lastInput??0),pickups:race.pickups.filter(p=>p.taken).map(p=>p.id),collectedBy:Object.fromEntries(race.pickups.filter(p=>p.taken&&p.collector!==undefined).map(p=>[p.id,p.collector])),hurdles:Object.fromEntries(race.obstacles.filter(o=>o.body).map(o=>[o.id,Object.fromEntries(Object.entries(o.body).map(([k,v])=>[k,typeof v==='number'?n(v):v]))])),shots:race.shots,resources:race.humans});
}
function removePlayer(room,p){
 sessions.delete(p.token);if(p.ws){p.ws.player=null;p.ws=null;}
 if(room.phase==='lobby'){
  room.players=room.players.filter(q=>q!==p);
  if(room.host===p.id)room.host=room.players[0]?.id;
 }else{p.left=true;p.ready=false;if(room.race){const r=room.race.runners[room.players.indexOf(p)];if(r&&!r.finished)r.withdrawn=true;}}
 if(room.host===p.id)room.host=room.players.find(q=>!q.left&&q.ws)?.id??room.players.find(q=>!q.left)?.id;
 if(room.phase==='loading'){reset(room);broadcast(room,{type:'error',message:'A player left before the race started.'});}
 if(!room.players.some(q=>!q.left&&q.ws)){room.emptySince=Date.now();}
 lobby(room);
}
function reset(room){
 for(const p of room.players)if(p.left||!p.ws)sessions.delete(p.token);
 room.players=room.players.filter(p=>!p.left&&p.ws);
 if(!room.players.some(p=>p.id===room.host))room.host=room.players[0]?.id;
 room.phase='lobby';room.race=null;delete room.nextLevel;room.players.forEach(p=>{p.ready=false;p.actions=[];});lobby(room);
}
function attach(ws,room,p){
 if(p.ws&&p.ws!==ws){p.ws.player=null;p.ws.close(4001,'Reconnected elsewhere');}
 p.ws=ws;p.disconnectedAt=0;ws.player=p;room.emptySince=0;
 send(ws,{type:'joined',id:p.id,token:p.token,room:info(room)});
 if(room.race)snapshot(room);
 if(room.phase==='results')send(ws,{type:'results',round:room.round,results:room.results});
 lobby(room);
}
function join(ws,room,msg){
 if(room.phase!=='lobby')throw Error('This race has already started.');
 if(room.players.length>=8)throw Error('This room is full (8 players).');
 const p={id:randomBytes(8).toString('hex'),token:token(),room,...playerProfile(msg),ws:null,ready:false,actions:[],lastInput:0,lastReceived:0,disconnectedAt:0,left:false};
 room.players.push(p);if(!room.host)room.host=p.id;sessions.set(p.token,p);attach(ws,room,p);
}
function finish(room){
 const race=room.race;
 room.phase='results';room.nextLevel=room.level;room.results=race.runners.map((r,i)=>({id:room.players[i].id,name:r.name,athlete:r.athlete,time:r.finished||null,distance:Math.max(0,Math.round(r.s))})).sort((a,b)=>(a.time??Infinity)-(b.time??Infinity)||b.distance-a.distance).map((r,i)=>({...r,rank:i+1}));
 room.finishedAt=Date.now();snapshot(room);lobby(room);broadcast(room,{type:'results',round:room.round,results:room.results});
}
function handle(ws,msg){
 if(!msg||typeof msg!=='object'||Array.isArray(msg))return;
 const p=ws.player,room=p?.room;
 if(msg.type==='ping'&&Number.isFinite(msg.at)){send(ws,{type:'pong',at:msg.at});return;}
 if(msg.type==='resume'){
  if(p)throw Error('Already in a room.');
  const old=sessions.get(msg.token);if(!old||old.left||old.room.code!==msg.code||(!old.ws&&Date.now()-old.disconnectedAt>90000))throw Error('Your room session expired. Join again.');
  attach(ws,old.room,old);return;
 }
 if(msg.type==='create'||msg.type==='join'){
  if(ws.lastJoin&&Date.now()-ws.lastJoin<750)throw Error('Please wait before trying again.');ws.lastJoin=Date.now();
  if(p)throw Error('Leave your current room first.');
  playerProfile(msg);
  if(msg.type==='create'){
   if(rooms.size>=MAX_ROOMS)throw Error('Server busy. Try again soon.');
   let c;do{c=code();}while(rooms.has(c));
   const r={code:c,players:[],host:null,phase:'lobby',level:1,round:0,race:null,tick:0,emptySince:0,activity:Date.now()};
   rooms.set(c,r);join(ws,r,msg);
  }else{const r=rooms.get(typeof msg.code==='string'?msg.code.toUpperCase():'');if(!r)throw Error('Room not found. Check the code.');join(ws,r,msg);}
  return;
 }
 if(!p||!room)return;
 room.activity=Date.now();
 if(msg.type==='leave'){removePlayer(room,p);return;}
 if(msg.type==='profile'&&room.phase==='lobby'){Object.assign(p,playerProfile(msg));p.ready=false;lobby(room);return;}
 if(msg.type==='level'&&p.id===room.host&&(room.phase==='lobby'||room.phase==='results')&&Number.isInteger(msg.level)&&msg.level>=1&&msg.level<=LEVEL_COUNT){
  // Do not change the completed race's level or leaderboard. Everyone sees
  // the host's next-level choice, and rematch applies it atomically.
  if(room.phase==='results')room.nextLevel=msg.level;
  else{room.level=msg.level;room.players.forEach(q=>q.ready=false);}
  lobby(room);return;
 }
 if(msg.type==='ready'&&room.phase==='lobby'){p.ready=msg.ready===true;lobby(room);return;}
 if(msg.type==='start'&&p.id===room.host&&room.phase==='lobby'){
  if(room.players.length<2||room.players.some(q=>!q.ws||!q.ready))throw Error('At least two connected, ready players are required.');
  room.round++;room.tick=0;room.race=createOnlineRace(room.players,room.level);room.phase='loading';room.loadDeadline=Date.now()+60000;room.players.forEach(q=>{q.loaded=false;q.actions=[];q.lastInput=0;q.lastReceived=0;});
  lobby(room);snapshot(room);return;
 }
 if(msg.type==='loaded'&&room.phase==='loading'&&msg.round===room.round){
  p.loaded=true;
  if(room.players.every(q=>q.loaded&&q.ws)){room.phase='racing';lobby(room);snapshot(room);}return;
 }
 if(msg.type==='action'&&room.phase==='racing'&&msg.round===room.round&&ACTIONS.has(msg.action)&&room.race.countdown<=0){
  // All inputs are still evaluated by the server on its next physics tick.
  // New clients include a sequence number; older installed APKs remain valid.
  if(msg.seq!==undefined){
   if(!Number.isSafeInteger(msg.seq)||msg.seq<=p.lastReceived||msg.seq>p.lastReceived+10000)return;
   p.lastReceived=msg.seq;
  }
  if(p.actions.length<12)p.actions.push(msg.action);
  return;
 }
 if(msg.type==='rematch'&&p.id===room.host&&room.phase==='results'){room.level=room.nextLevel??room.level;reset(room);return;}
 if(msg.type==='cancel'&&p.id===room.host&&room.phase==='loading'){reset(room);return;}
}
wss.on('connection',ws=>{
 ws.alive=true;let start=Date.now(),count=0;
 const authTimeout=setTimeout(()=>{if(!ws.player)ws.close(4000,'Idle connection');},120000);
 ws.on('pong',()=>ws.alive=true);
 ws.on('error',()=>{});
 ws.on('message',(raw,isBinary)=>{
  if(isBinary)return ws.close(1003,'Text messages only');
  if(Date.now()-start>=1000){start=Date.now();count=0;}
  if(++count>50)return ws.close(1008,'Too many messages');
  try{handle(ws,JSON.parse(raw.toString()));}catch(e){send(ws,{type:'error',message:e instanceof SyntaxError?'Invalid message':e.message});}
 });
 ws.on('close',()=>{clearTimeout(authTimeout);const p=ws.player;if(p&&p.ws===ws){p.ws=null;p.disconnectedAt=Date.now();p.ready=false;p.actions=[];p.lastInput=p.lastReceived;if(!p.room.players.some(q=>q.ws))p.room.emptySince=Date.now();lobby(p.room);}});
 send(ws,{type:'hello',protocol:1});
});
setInterval(()=>{for(const ws of wss.clients){if(!ws.alive)ws.terminate();else{ws.alive=false;ws.ping();}}},15000).unref();
let last=performance.now(),acc=0;
setInterval(()=>{
 const now=performance.now();acc+=Math.min(.15,(now-last)/1000);last=now;
 while(acc>=1/60){
  acc-=1/60;
  for(const room of rooms.values()){
   if(room.phase!=='racing')continue;
   const actions=Object.fromEntries(room.players.map((p,i)=>[i,p.actions.splice(0)]));
   const acted=room.players.some((p,i)=>actions[i].length>0||p.lastInput!==p.lastReceived);
   stepRace(room.race,1/60,[],actions);room.tick++;
   // Ack only after the input was evaluated (even if blocked by a hurdle,
   // cooldown or invalid movement). This prevents a local replayed jump.
   for(const p of room.players)p.lastInput=p.lastReceived;
   if(room.race.runners.every(r=>r.finished||r.withdrawn)||room.race.time>180){finish(room);continue;}
   if(room.tick%3===0||(acted&&room.tick-(room.lastSnapshotTick??0)>=2))snapshot(room);
  }
 }
},10).unref();
setInterval(()=>{
 const now=Date.now();
 for(const [c,r] of rooms){
  if(r.phase==='loading'&&now>r.loadDeadline){reset(r);broadcast(r,{type:'error',message:'Some athletes did not load in time. Ready up and try again.'});}
  for(const p of [...r.players])if(!p.left&&!p.ws&&p.disconnectedAt&&now-p.disconnectedAt>90000)removePlayer(r,p);
  if((r.emptySince&&now-r.emptySince>90000)||(r.phase==='lobby'&&now-r.activity>3600000)||(r.phase==='results'&&now-r.finishedAt>600000)){
   for(const p of r.players){sessions.delete(p.token);if(p.ws){send(p.ws,{type:'error',message:'Room expired.'});p.ws.player=null;p.ws.close(4000,'Room expired');}}
   rooms.delete(c);
  }
 }
},5000).unref();
server.listen(PORT,'0.0.0.0',()=>console.log('Hurdle Rivals race server listening on '+PORT));
