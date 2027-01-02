/// <reference types="vite/client" />
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,Copy,Flag,Users,Wifi,Share2,Check,RefreshCw} from 'lucide-react';
import {ATHLETE_IDS,athleteName,defaultOutfit,type Outfit} from './athletes';
import {loadCareer,getLevel,LEVEL_COUNT,type CareerSave} from './progression';
import {createOnlineRace,findShoveTarget,shoveDirection,type Action,type RaceResources,type Shot} from './engine';
import {copyHurdle,stepHurdle,type HurdleBody} from './racePhysics';
import {OnlinePrediction,type WireRunner} from './onlinePrediction';
import {HttpRaceSocket} from './httpRaceSocket';
import {useRoomVoice,VoiceControls,VoiceStatus} from './VoiceControls';
import type {AthleteId} from '../types';
import {useRunnerAssets} from '../components/runnerAssets';
import {LoadedCareerRace} from './CareerRace';
import './career.css';
import './online.css';

const SERVICE='wss://race-server-production-986d8944.up.railway.app/ws';
const ENDPOINT=import.meta.env.VITE_MULTIPLAYER_WS||(location.hostname==='localhost'||location.hostname==='127.0.0.1'?'ws://'+location.hostname+':8080/ws':SERVICE);
const SESSION_KEY='hurdle-rivals-online-v1';
const CONNECT_TIMEOUT=10000,HEARTBEAT_TIMEOUT=15000;
type RaceSocket=WebSocket|HttpRaceSocket;
type Transport='websocket'|'same-origin-ws'|'https'|'direct';
const HOSTED_GAME=location.hostname==='hurdlerivals.online'||location.hostname==='www.hurdlerivals.online'||/\.vercel\.app$/i.test(location.hostname);
const SAME_ORIGIN_WS=location.origin.replace(/^http/, 'ws')+'/api/race-ws';
const DIRECT_HTTP=ENDPOINT.replace(/^ws:/,'http:').replace(/^wss:/,'https:').replace(/\/ws$/,'/transport');
const SAME_ORIGIN_HTTP=HOSTED_GAME?location.origin+'/race-api':DIRECT_HTTP;
const TRANSPORT_PARAM=new URLSearchParams(location.search).get('transport');
const FORCE_HTTPS=TRANSPORT_PARAM==='https', FORCE_WS=TRANSPORT_PARAM==='websocket';
const transportOrder:Transport[]=HOSTED_GAME?['same-origin-ws','websocket','https','direct']:['websocket','https'];
const order=transportOrder.filter(t=>FORCE_HTTPS?t==='https'||t==='direct':FORCE_WS?t==='websocket'||t==='same-origin-ws':true);
const firstTransport=():Transport=>order[0];
const isSocket=(t:Transport)=>t==='websocket'||t==='same-origin-ws';

type Profile={id:string;name:string;athlete:AthleteId;outfit:Outfit;connected:boolean;ready:boolean};
type Room={code:string;host:string;phase:'lobby'|'loading'|'racing'|'results';level:number;nextLevel?:number;round:number;players:Profile[]};
type State={type:'state';round:number;tick:number;phase:Room['phase'];time:number;countdown:number;receivedAt:number;runners:WireRunner[];acks?:number[];pickups:number[];hurdles?:Record<number,HurdleBody>;collectedBy?:Record<number,number>;shots:Shot[];resources:Record<number,RaceResources>};
type Result={id:string;name:string;athlete:AthleteId;time:number|null;distance:number;rank:number};
type Session={id:string;code:string;token:string};
const getSession=():Session|null=>{try{return JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');}catch{return null;}};
const setSession=(s:Session|null)=>{try{s?sessionStorage.setItem(SESSION_KEY,JSON.stringify(s)):sessionStorage.removeItem(SESSION_KEY);}catch{}};
const portrait=(id:AthleteId)=>new URL('portraits/'+id+'.png',document.baseURI).href;
function LevelSelector({label,level,host,connected,onChange}:{label:string;level:number;host:boolean;connected:boolean;onChange:(level:number)=>void}){
 return <label className="hr-name-label">{label}{host?<select disabled={!connected} value={level} onChange={e=>onChange(Number(e.target.value))}>{Array.from({length:LEVEL_COUNT},(_,i)=><option key={i+1} value={i+1}>Level {i+1} · {getLevel(i+1).distance} m</option>)}</select>:<b>Level {level} · {getLevel(level).distance} m</b>}</label>;
}

function useOnline(){
 const wsRef=useRef<RaceSocket|null>(null),retryRef=useRef<()=>void>(()=>{}),session=useRef<Session|null>(getSession()),state=useRef<State|null>(null),rtt=useRef(100);
 const [room,setRoom]=useState<Room|null>(null),[id,setId]=useState(session.current?.id??''),[connected,setConnected]=useState(false),[error,setError]=useState(''),[connectionMessage,setConnectionMessage]=useState('Connecting to the race server…'),[transport,setTransport]=useState<Transport>(firstTransport),[results,setResults]=useState<Result[]>([]);
 const send=useCallback((m:object)=>{const ws=wsRef.current;if(ws?.readyState===1){try{ws.send(JSON.stringify(m));return true;}catch{}}setError('Not connected yet. Please try again.');return false;},[]);
 const leave=useCallback(()=>{if(session.current){send({type:'leave'});session.current=null;setSession(null);}state.current=null;setRoom(null);setId('');setResults([]);setError('');},[send]);
 useEffect(()=>{
  let disposed=false,retryTimer=0,deadline=0,retries=0,pingTimer=0,lastMessage=0,samples=0;
  let ws:RaceSocket|null=null,ready=false,hello=false,resuming=false,mode=firstTransport();
  const current=(socket:RaceSocket)=>!disposed&&ws===socket;
  const clearTimers=()=>{clearTimeout(retryTimer);clearTimeout(deadline);clearInterval(pingTimer);};
  const retire=()=>{
   clearTimers();ready=false;hello=false;resuming=false;
   const old=ws;ws=null;wsRef.current=null;
   if(old){
    // Safari may leave a CONNECTING socket pending for a long time.
    // Detach the old callbacks before retrying so it cannot disconnect
    // the replacement connection if its close/error arrives later.
    old.onopen=null;old.onmessage=null;old.onerror=null;old.onclose=null;
    try{old.close();}catch{}
   }
  };
  const advanceTransport=()=>{
   mode=order[(order.indexOf(mode)+1)%order.length];
  };
  const scheduleRetry=(message:string)=>{
   if(disposed)return;
   const wasReady=ready;retire();if(!wasReady)advanceTransport();setConnected(false);setConnectionMessage(isSocket(mode)?message:'Reconnecting to the race server…');
   retryTimer=window.setTimeout(connect,Math.min(4000,500*2**Math.min(retries++,3)));
  };
  const markReady=()=>{
   clearTimeout(deadline);ready=true;retries=0;setConnected(true);setConnectionMessage('');setTransport(mode);
  };
  const ping=(socket:RaceSocket)=>{
   if(!current(socket)||socket.readyState!==WebSocket.OPEN)return;
   try{socket.send(JSON.stringify({type:'ping',at:performance.now()}));}catch{scheduleRetry('Connection interrupted. Retrying…');}
  };
  function connect(){
   if(disposed)return;
   retire();setConnected(false);
   if(!navigator.onLine)setConnectionMessage('No internet connection. Reconnecting when available…');
   else setConnectionMessage(retries?'Reconnecting to the race server…':'Connecting to the race server…');
   let socket:RaceSocket;
   try{socket=isSocket(mode)?new WebSocket(mode==='same-origin-ws'?SAME_ORIGIN_WS:ENDPOINT):new HttpRaceSocket(mode==='direct'?DIRECT_HTTP:SAME_ORIGIN_HTTP);}catch{scheduleRetry('Could not connect to the race server. Retrying…');return;}
   ws=socket;wsRef.current=socket;samples=0;lastMessage=performance.now();
   deadline=window.setTimeout(()=>{
    if(current(socket)&&!ready)scheduleRetry('Connection timed out. Retrying automatically…');
   },CONNECT_TIMEOUT);
   socket.onopen=()=>{if(current(socket))lastMessage=performance.now();};
   socket.onmessage=e=>{
    if(!current(socket))return;let m;try{m=JSON.parse(e.data);}catch{return;}
    lastMessage=performance.now();
    if(m.type==='hello'){
     if(hello)return;hello=true; samples=0;setError('');
     clearInterval(pingTimer);ping(socket);
     if(!current(socket))return;
     pingTimer=window.setInterval(()=>{
      if(!current(socket))return;
      if(document.visibilityState!=='hidden'&&performance.now()-lastMessage>HEARTBEAT_TIMEOUT){scheduleRetry('Connection lost. Reconnecting…');return;}
      ping(socket);
     },1500);
     resuming=!!session.current;
     if(session.current){
      try{socket.send(JSON.stringify({type:'resume',code:session.current.code,token:session.current.token}));}
      catch{scheduleRetry('Connection interrupted. Retrying…');}
     }else markReady();
    }
    else if(m.type==='joined'){resuming=false;session.current={id:m.id,token:m.token,code:m.room.code};setSession(session.current);setId(m.id);setRoom(m.room);setError('');markReady();}
    else if(m.type==='room'){setRoom(m.room);if(m.room.phase==='lobby')setResults([]);}
    else if(m.type==='state'){if(!state.current||m.round!==state.current.round||m.tick>=state.current.tick)state.current={...m,receivedAt:performance.now()};}
    else if(m.type==='pong'&&Number.isFinite(m.at)){const ms=performance.now()-m.at;if(ms>=0&&ms<3000){rtt.current=samples++===0?ms:rtt.current*.8+ms*.2;}}
    else if(m.type==='results')setResults(m.results);
    else if(m.type==='error'){setError(m.message);if(resuming){resuming=false;session.current=null;setSession(null);setRoom(null);setId('');state.current=null;markReady();}}
   };
   socket.onclose=()=>{if(current(socket))scheduleRetry('Connection closed. Retrying automatically…');};
   socket.onerror=()=>{if(current(socket))scheduleRetry('Unable to reach the race server. Retrying automatically…');};
  }
  const retryNow=()=>{if(!disposed){retries=0;advanceTransport();connect();}};
  const resumeConnection=()=>{
   if(disposed||document.visibilityState==='hidden')return;
   if(!ready||!ws||ws.readyState!==WebSocket.OPEN||performance.now()-lastMessage>HEARTBEAT_TIMEOUT){retries=0;connect();}
   else ping(ws);
  };
  retryRef.current=retryNow;
  window.addEventListener('online',resumeConnection);document.addEventListener('visibilitychange',resumeConnection);
  connect();
  return()=>{disposed=true;window.removeEventListener('online',resumeConnection);document.removeEventListener('visibilitychange',resumeConnection);retire();retryRef.current=()=>{};};
 },[]);
 const voiceTicket=useCallback(()=>session.current,[]);
 return {room,id,connected,error,setError,results,state,rtt,send,leave,connectionMessage,transport,voiceTicket,retry:()=>retryRef.current()};

}

function OnlineRace({room,id,save,network,onLeave}:{room:Room;id:string;save:CareerSave;network:ReturnType<typeof useOnline>;onLeave:()=>void}){
 const serverIndex=room.players.findIndex(p=>p.id===id);
 const order=useMemo(()=>[serverIndex,...room.players.map((_,i)=>i).filter(i=>i!==serverIndex)],[room.code,room.round,id]);
 const profiles=useMemo(()=>order.map(i=>room.players[i]),[order]);
 const race=useMemo(()=>{
  const r=createOnlineRace(room.players,room.level);r.runners=order.map((i,n)=>({...r.runners[i],id:n}));return r;
 },[order,room.level]);
 const outfits=useMemo(()=>profiles.map(p=>p.outfit),[profiles]);
 const ids=profiles.map(p=>p.athlete),assets=useRunnerAssets(ids);
 const predictor=useMemo(()=>new OnlinePrediction(race.runners[0],room.level),[race]);
 const target=useRef<State|null>(null),readySent=useRef(false),correction=useRef(0);
 const phase=room.phase;
 const [renderReady,setRenderReady]=useState(false);
 const onRenderReady=useCallback(()=>setRenderReady(true),[]);
 useEffect(()=>{if(assets.ready&&renderReady&&network.connected&&phase==='loading'&&!readySent.current){readySent.current=network.send({type:'loaded',round:room.round});}if(!network.connected)readySent.current=false;},[assets.ready,renderReady,network.connected,phase,room.round]);
 useEffect(()=>{if(!network.connected){predictor.disconnect();correction.current=0;}},[network.connected,predictor]);
 const readSnapshot=()=>{
  const incoming=network.state.current;
  if(!incoming||incoming.round!==room.round||incoming===target.current)return;
  const previous=target.current;
  target.current=incoming;
  race.time=incoming.time;race.countdown=incoming.countdown;
  const h=incoming.resources[serverIndex];if(h)Object.assign(race,h);
  const taken=new Set(incoming.pickups);
  for(const p of race.pickups){
   // The wire owner uses server order; the local scene puts this phone first.
   // Historical pickups on a resumed race stay hidden, not animated again.
   if(!p.taken&&taken.has(p.id)&&previous){
    const owner=incoming.collectedBy?.[p.id];
    const local=owner===undefined?-1:order.indexOf(owner);
    if(local>=0)p.collector=local;
   }
   p.taken=taken.has(p.id);
   if(!p.taken)p.collector=undefined;
  }
  for(const o of race.obstacles)o.body=copyHurdle(incoming.hurdles?.[o.id]);
  race.shots=incoming.shots.map(q=>({...q,target:order.indexOf(q.target)})).filter(q=>q.target>=0);
  const w=incoming.runners[serverIndex];
  if(w&&h&&incoming.acks){
   const before=predictor.player.s,wasReady=predictor.ready;
   predictor.reconcile({tick:incoming.tick,time:incoming.time,countdown:incoming.countdown,runner:w,resources:h,pickups:incoming.pickups,hurdles:incoming.hurdles,ack:incoming.acks[serverIndex]??0},incoming.receivedAt,network.rtt.current);
   // Smooth only longitudinal reconciliation, not jump/roll/steering. A large
   // correction (e.g. a real collision) must still be shown immediately.
   if(wasReady&&previous&&incoming.countdown<=0){
    const diff=before-predictor.player.s;
    correction.current=Math.abs(diff)<1.4?Math.max(-1.4,Math.min(1.4,correction.current+diff)):0;
   }
  }
 };
 const frame=(dt:number)=>{
  readSnapshot();
  const t=target.current;if(!t)return;
  const now=performance.now(),age=Math.max(0,now-t.receivedAt)/1000;
  if(network.connected)predictor.advance(now);
  const hasPrediction=!!t.acks&&predictor.ready&&network.connected;
  const factor=1-Math.exp(-Math.min(dt,.1)*22);
  for(let n=0;n<order.length;n++){
   const r=race.runners[n],from=t.runners[order[n]];if(!from)continue;
   if(n===0&&hasPrediction){
    const predicted=predictor.player;
    correction.current*=Math.exp(-Math.min(dt,.1)*18);
    r.s=Math.min(race.spec.distance,predicted.s+correction.current);r.fall=predicted.fall;
    r.lat=predicted.lat;r.y=predicted.y;r.lane=predicted.lane;r.speed=predicted.speed;r.cooldown=predicted.cooldown;r.roll=predicted.roll;
    r.finished=from.finished;r.withdrawn=from.withdrawn;
    Object.assign(r.anim,predicted.anim);r.anim.y=r.y;
    race.power=predictor.resources.power;
   }else{
    // Other runners remain server-driven. Brief extrapolation compensates
    // snapshot transit and prevents them from trailing the predicted runner.
    const lead=from.finished||from.withdrawn||t.countdown>0?0:Math.min(.45,age+Math.min(.45,network.rtt.current/1000));
    const s=Math.min(race.spec.distance,from.s+from.speed*lead);
    const y=from.y>0?Math.max(0,from.y+from.anim.vy*lead-13*lead*lead):from.y;
    const snap=t.countdown>0||Math.abs(r.s-s)>6||t.tick===0||!!from.finished;
    r.s=snap?s:r.s+(s-r.s)*factor;r.lat=snap?from.lat:r.lat+(from.lat-r.lat)*factor;r.y=snap?y:r.y+(y-r.y)*factor;
    r.lane=from.lane;r.fall=from.fall??0;r.cooldown=from.cooldown??0;r.roll=from.roll??0;r.finished=from.finished;r.speed=from.speed;r.withdrawn=from.withdrawn;
    Object.assign(r.anim,from.anim);r.anim.y=r.y;r.anim.stateTime=from.anim.stateTime+Math.min(.1,age);
   }
  }
  // Cosmetic anticipation only. Keep the inventory and ownership from
  // snapshots. If the server disagrees, restore the item or animate it to
  // the actual winner of the pickup.
  // Interpolate motion between authoritative impact snapshots. Local
  // anticipation remains visual; the server decides which hurdles topple.
  for(let i=0;i<race.obstacles.length;i++){
   const o=race.obstacles[i],auth=t.hurdles?.[o.id],predicted=predictor.sim.obstacles[i]?.body;
   if(auth){if(!o.body)o.body=copyHurdle(auth);if(o.body&&!o.body.sleep)stepHurdle(o.body,Math.min(dt,.1));}
   else o.body=hasPrediction?copyHurdle(predicted):undefined;
  }
  for(const shot of race.shots){const wire=t.shots.find(q=>q.id===shot.id);if(wire)shot.age=Math.min(shot.duration,wire.age+Math.min(.18,age));}
  const local=race.runners[0];
  for(let i=0;i<race.pickups.length;i++){
   const p=race.pickups[i],predicted=predictor.sim.pickups[i];
   p.predictedCollector=hasPrediction&&!p.taken&&predicted?.taken&&local.s>=p.s-1.5?0:undefined;
  }
 };
 const action=(a:Action)=>{
  if(!network.connected)return;
  readSnapshot();
  const incoming=target.current;
  if(!incoming?.acks){network.send({type:'action',action:a,round:room.round});return;}
  // Use the same visible runner position as the button's in-range cue.
  // Only the pose is predicted; the server still awards all impacts.
  const p=race.runners[0];
  const near=a==='push'?findShoveTarget(race.runners,p):undefined;
  predictor.input(a,performance.now(),seq=>network.send({type:'action',action:a,round:room.round,seq}),near?shoveDirection(p,near):undefined);
 };
 if(!assets.ready)return <div className="hr-career"><main className="hr-main hr-online-main"><section className="hr-panel hr-online-panel"><div className="hr-preload-portraits">{ids.map((a,i)=><img key={i} alt="" src={portrait(a)}/>)}</div><h2>{assets.failed?'Unable to load athletes':!assets.ready?'Preparing your athletes':'Waiting for everyone'}</h2><p>{assets.readyCount} / {ids.length} athletes ready. The race starts when all phones are ready.</p><div className="hr-progress-track"><i style={{width:100*assets.readyCount/ids.length+'%'}}/></div>{assets.failed&&<button className="hr-primary" onClick={assets.retry}>Retry loading</button>}{room.host===id&&phase==='loading'&&<button className="hr-secondary" onClick={()=>network.send({type:'cancel'})}>Cancel start</button>}<button className="hr-secondary" onClick={onLeave}>Leave room</button></section></main></div>;
 return <LoadedCareerRace race={race} save={save} level={room.level} onDone={()=>{}} onExit={onLeave} online={{frame,action,connected:network.connected,outfits,loading:phase==='loading',onRenderReady,cancel:room.host===id?()=>network.send({type:'cancel'}):undefined}}/>;
}

export default function OnlineApp({onCareer,initialCode=''}:{onCareer:()=>void;initialCode?:string}){
 const [save]=useState(loadCareer),[athlete,setAthlete]=useState<AthleteId>(save.selected),[name,setName]=useState(save.name||''),[code,setCode]=useState(initialCode.toUpperCase().slice(0,6)),[copied,setCopied]=useState(false);
 const net=useOnline(),{room,id,connected,error,send,results}=net;
 const me=room?.players.find(p=>p.id===id),host=room?.host===id;
 const voice=useRoomVoice(room?.code??'',id,connected,net.voiceTicket);
 const leaveRoom=()=>{voice.room?.leave();net.leave();};
 const profile={athlete,name:name.trim()||athleteName(athlete),outfit:save.athletes[athlete]?.outfit??defaultOutfit(athlete)};
 const leave=()=>{leaveRoom();if(location.search.includes('room='))history.replaceState(null,'',location.pathname);onCareer();};
 const share=async()=>{
  if(!room)return;const url='https://hurdlerivals.online/?room='+room.code;
  try{if(navigator.share){await navigator.share({title:'Hurdle Rivals',text:'Race me! Room '+room.code,url});}else{await navigator.clipboard.writeText(url);setCopied(true);setTimeout(()=>setCopied(false),2000);}}catch(e){if((e as Error)?.name!=='AbortError')net.setError('Share this link: '+url);}
 };
 const copy=async()=>{if(!room)return;try{await navigator.clipboard.writeText(room.code);setCopied(true);setTimeout(()=>setCopied(false),2000);}catch{net.setError('Room code: '+room.code);}};
 if(room&&(room.phase==='loading'||room.phase==='racing')&&me)return <><OnlineRace key={room.code+':'+room.round} room={room} id={id} save={save} network={net} onLeave={leave}/><VoiceControls voice={voice} players={room.players} id={id} gameConnected={connected} compact/></>;
 const level=getLevel(room?.level??1);
 return <div className="hr-career"><header className="hr-header"><button className="hr-text-button" onClick={leave}><ArrowLeft size={20}/> Career</button><div className="hr-brand"><div><b>HURDLE <span>RIVALS</span></b><small>ONLINE MULTIPLAYER</small></div></div><span className={'hr-connection '+(connected?'online':'')} title={connected?(isSocket(net.transport)?'WebSocket':'HTTPS'):'Connecting'} data-transport={net.transport}><Wifi size={16}/>{connected?'Online':'Connecting'}</span></header>
 <main className="hr-main hr-online-main">
 {error&&<div role="alert" className="hr-warning">{error}</div>}
 {!connected&&<p className="hr-online-status" role="status">Connecting to the race server. Reconnecting automatically…</p>}
 {!room?<><section className="hr-panel hr-online-panel"><div className="hr-online-title"><Users size={30}/><div><h1>Race your friends</h1><p>2–8 players · Play together over the internet</p></div></div><label className="hr-name-label">Your name<input value={name} maxLength={20} placeholder={athleteName(athlete)} onChange={e=>setName(e.target.value)}/></label><h3>Choose athlete</h3><div className="hr-online-athletes">{ATHLETE_IDS.map(a=><button aria-label={athleteName(a)} aria-pressed={a===athlete} className={a===athlete?'selected':''} onClick={()=>setAthlete(a)} key={a}><img src={portrait(a)} alt=""/>{athleteName(a)}</button>)}</div><p>Balanced online races: everyone starts with equal speed and strength. Your career upgrades stay in single player.</p><button disabled={!connected} className="hr-primary" onClick={()=>send({type:'create',...profile})}>Create private room</button></section><section className="hr-panel hr-online-panel"><h2>Join a room</h2><label className="hr-name-label">Room code<input value={code} autoCapitalize="characters" maxLength={6} placeholder="ABC234" onChange={e=>setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''))}/></label><button className="hr-secondary" disabled={!connected||code.length!==6} onClick={()=>send({type:'join',code,...profile})}>Join room</button></section></>:
 room.phase==='results'?<><section className="hr-panel hr-online-panel"><div className="hr-online-title"><Flag size={28}/><h1>Race results</h1></div>{results.length===0?<p>Waiting for final rankings…</p>:<div className="hr-online-players">{results.map(r=><div className="hr-player" key={r.id}><b className="hr-place">#{r.rank}</b><img src={portrait(r.athlete)} alt=""/><div><b>{r.name}{r.id===id?' (you)':''} <VoiceStatus id={r.id} voice={voice}/></b><small>{r.time===null?'DNF · '+r.distance+' m':r.time.toFixed(2)+' s'}</small></div></div>)}</div>}<LevelSelector label="Rematch level" level={room.nextLevel??room.level} host={host} connected={connected} onChange={level=>send({type:'level',level})}/>{host?<button className="hr-primary" disabled={!connected} onClick={()=>send({type:'rematch'})}><RefreshCw size={17}/> Rematch</button>:<p>Waiting for the host to start a rematch.</p>}<button className="hr-secondary" onClick={leave}>Back to career</button></section><VoiceControls voice={voice} players={room.players} id={id} gameConnected={connected}/></>:
 <><section className="hr-panel hr-online-panel"><div className="hr-online-title"><Users size={28}/><div><h2>Private room</h2><p>{room.players.length} / 8 players</p></div></div><div className="hr-code">{room.code}</div><div className="hr-online-buttons"><button className="hr-secondary" onClick={copy}><Copy size={16}/>{copied?'Copied':'Copy code'}</button><button className="hr-secondary" onClick={share}><Share2 size={16}/> Invite friends</button></div></section><section className="hr-panel hr-online-panel"><h2>Players</h2><div className="hr-online-players">{room.players.map(p=><div className="hr-player" key={p.id}><img src={portrait(p.athlete)} alt=""/><div><b>{p.name}{id===p.id?' (you)':''} <VoiceStatus id={p.id} voice={voice}/></b><small>{p.id===room.host?'Host · ':''}{athleteName(p.athlete)}</small></div><span className={p.ready&&p.connected?'ready':''}>{!p.connected?'Disconnected':p.ready?<><Check size={14}/> Ready</>:'Not ready'}</span></div>)}</div></section><VoiceControls voice={voice} players={room.players} id={id} gameConnected={connected}/><section className="hr-panel hr-online-panel"><h2>Race settings</h2><LevelSelector label="Track" level={room.level} host={host} connected={connected} onChange={level=>send({type:'level',level})}/><p>{level.distance} m · {level.hazards.join(' · ')}</p><button disabled={!connected} className={me?.ready?'hr-secondary':'hr-primary'} onClick={()=>send({type:'ready',ready:!me?.ready})}>{me?.ready?'Not ready':'Ready to race'}</button>{host?<button className="hr-primary" disabled={!connected||room.players.length<2||room.players.some(p=>!p.connected||!p.ready)} onClick={()=>send({type:'start'})}>Start race</button>:<p>The host starts when everyone is ready.</p>}<button className="hr-secondary" onClick={leaveRoom}>Leave room</button></section></>}
 </main></div>;
}
