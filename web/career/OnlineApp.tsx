/// <reference types="vite/client" />
import React,{useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,Copy,Flag,Users,Wifi,Share2,Check,RefreshCw} from 'lucide-react';
import {ATHLETE_IDS,athleteName,defaultOutfit,type Outfit} from './athletes';
import {loadCareer,getLevel,type CareerSave} from './progression';
import {createOnlineRace,type Action,type RaceState,type RaceResources,type Runner,type Shot} from './engine';
import type {AthleteId} from '../types';
import {useRunnerAssets} from '../components/runnerAssets';
import {LoadedCareerRace} from './CareerRace';
import './career.css';
import './online.css';

const SERVICE='wss://race-server-production-986d8944.up.railway.app/ws';
const ENDPOINT=import.meta.env.VITE_MULTIPLAYER_WS||(location.hostname==='localhost'||location.hostname==='127.0.0.1'?'ws://'+location.hostname+':8080/ws':SERVICE);
const SESSION_KEY='hurdle-rivals-online-v1';
type Profile={id:string;name:string;athlete:AthleteId;outfit:Outfit;connected:boolean;ready:boolean};
type Room={code:string;host:string;phase:'lobby'|'loading'|'racing'|'results';level:number;round:number;players:Profile[]};
type State={type:'state';round:number;tick:number;phase:Room['phase'];time:number;countdown:number;runners:Pick<Runner,'s'|'lat'|'lane'|'speed'|'y'|'finished'|'withdrawn'|'anim'>[];pickups:number[];shots:Shot[];resources:Record<number,RaceResources>};
type Result={id:string;name:string;athlete:AthleteId;time:number|null;distance:number;rank:number};
type Session={id:string;code:string;token:string};
const getSession=():Session|null=>{try{return JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null');}catch{return null;}};
const setSession=(s:Session|null)=>{try{s?sessionStorage.setItem(SESSION_KEY,JSON.stringify(s)):sessionStorage.removeItem(SESSION_KEY);}catch{}};
const portrait=(id:AthleteId)=>new URL('portraits/'+id+'.png',document.baseURI).href;

function useOnline(){
 const wsRef=useRef<WebSocket|null>(null),session=useRef<Session|null>(getSession()),state=useRef<State|null>(null);
 const [room,setRoom]=useState<Room|null>(null),[id,setId]=useState(session.current?.id??''),[connected,setConnected]=useState(false),[error,setError]=useState(''),[results,setResults]=useState<Result[]>([]);
 const send=useCallback((m:object)=>{const ws=wsRef.current;if(ws?.readyState===WebSocket.OPEN){ws.send(JSON.stringify(m));return true;}setError('Not connected yet. Please try again.');return false;},[]);
 const leave=useCallback(()=>{if(session.current){send({type:'leave'});session.current=null;setSession(null);}state.current=null;setRoom(null);setId('');setResults([]);setError('');},[send]);
 useEffect(()=>{
  let disposed=false,timeout=0,retry=0,ws:WebSocket;
  let resuming=false;
  const connect=()=>{
   if(disposed)return;
   ws=new WebSocket(ENDPOINT);wsRef.current=ws;
   ws.onopen=()=>{if(disposed)return;retry=0;setConnected(true);setError('');resuming=!!session.current;if(session.current)ws.send(JSON.stringify({type:'resume',code:session.current.code,token:session.current.token}));};
   ws.onmessage=e=>{if(disposed)return;let m;try{m=JSON.parse(e.data);}catch{return;}
    if(m.type==='joined'){resuming=false;session.current={id:m.id,token:m.token,code:m.room.code};setSession(session.current);setId(m.id);setRoom(m.room);setError('');}
    else if(m.type==='room'){setRoom(m.room);if(m.room.phase==='lobby')setResults([]);}
    else if(m.type==='state'){if(!state.current||m.round!==state.current.round||m.tick>=state.current.tick)state.current=m;}
    else if(m.type==='results')setResults(m.results);
    else if(m.type==='error'){setError(m.message);if(resuming){resuming=false;session.current=null;setSession(null);setRoom(null);setId('');state.current=null;}}
   };
   ws.onclose=()=>{if(disposed)return;setConnected(false);timeout=window.setTimeout(connect,Math.min(6000,500*2**retry++));};
   ws.onerror=()=>{if(!disposed)setConnected(false);};
  };
  connect();
  return()=>{disposed=true;clearTimeout(timeout);ws?.close();wsRef.current=null;};
 },[]);
 return {room,id,connected,error,setError,results,state,send,leave};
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
 const lastTick=useRef(-1),target=useRef<State|null>(null),lastAge=useRef(0),readySent=useRef(false);
 const phase=room.phase;
 useEffect(()=>{if(assets.ready&&network.connected&&phase==='loading'&&!readySent.current){readySent.current=network.send({type:'loaded',round:room.round});}if(!network.connected)readySent.current=false;},[assets.ready,network.connected,phase,room.round]);
 const frame=(dt:number)=>{
  const incoming=network.state.current;
  if(incoming&&incoming.round===room.round&&incoming.tick!==lastTick.current){
   lastTick.current=incoming.tick;target.current=incoming;lastAge.current=0;
   const h=incoming.resources[serverIndex];if(h)Object.assign(race,h);
   const taken=new Set(incoming.pickups);race.pickups.forEach(p=>p.taken=taken.has(p.id));
   race.shots=incoming.shots.map(q=>({...q,target:order.indexOf(q.target)})).filter(q=>q.target>=0);
  }
  const t=target.current;if(!t)return;lastAge.current+=dt;
  race.time=t.time;race.countdown=t.countdown;
  const factor=1-Math.exp(-Math.min(dt,.1)*19);
  for(let n=0;n<order.length;n++){
   const r=race.runners[n],from=t.runners[order[n]];if(!from)continue;
   const snap=t.countdown>0||Math.abs(r.s-from.s)>6||t.tick===0;
   r.s=snap?from.s:r.s+(from.s-r.s)*factor;r.lat=snap?from.lat:r.lat+(from.lat-r.lat)*factor;r.y=snap?from.y:r.y+(from.y-r.y)*factor;
   r.lane=from.lane;r.finished=from.finished;r.speed=from.speed;r.withdrawn=from.withdrawn;
   Object.assign(r.anim,from.anim);r.anim.y=r.y;r.anim.stateTime=from.anim.stateTime+Math.min(.1,lastAge.current);
  }
 };
 if(!assets.ready||phase==='loading')return <div className="hr-career"><main className="hr-main hr-online-main"><section className="hr-panel hr-online-panel"><div className="hr-preload-portraits">{ids.map((a,i)=><img key={i} alt="" src={portrait(a)}/>)}</div><h2>{assets.failed?'Unable to load athletes':!assets.ready?'Preparing your athletes':'Waiting for everyone'}</h2><p>{assets.readyCount} / {ids.length} athletes ready. The race starts when all phones are ready.</p><div className="hr-progress-track"><i style={{width:100*assets.readyCount/ids.length+'%'}}/></div>{assets.failed&&<button className="hr-primary" onClick={assets.retry}>Retry loading</button>}{room.host===id&&phase==='loading'&&<button className="hr-secondary" onClick={()=>network.send({type:'cancel'})}>Cancel start</button>}<button className="hr-secondary" onClick={onLeave}>Leave room</button></section></main></div>;
 return <LoadedCareerRace race={race} save={save} level={room.level} onDone={()=>{}} onExit={onLeave} online={{frame,action:a=>network.send({type:'action',action:a,round:room.round}),connected:network.connected,outfits}}/>;
}

export default function OnlineApp({onCareer,initialCode=''}:{onCareer:()=>void;initialCode?:string}){
 const [save]=useState(loadCareer),[athlete,setAthlete]=useState<AthleteId>(save.selected),[name,setName]=useState(save.name||''),[code,setCode]=useState(initialCode.toUpperCase().slice(0,6)),[copied,setCopied]=useState(false);
 const net=useOnline(),{room,id,connected,error,send,results}=net;
 const me=room?.players.find(p=>p.id===id),host=room?.host===id;
 const profile={athlete,name:name.trim()||athleteName(athlete),outfit:save.athletes[athlete]?.outfit??defaultOutfit(athlete)};
 const leave=()=>{net.leave();if(location.search.includes('room='))history.replaceState(null,'',location.pathname);onCareer();};
 const share=async()=>{
  if(!room)return;const url='https://hurdlerivals.online/?room='+room.code;
  try{if(navigator.share){await navigator.share({title:'Hurdle Rivals',text:'Race me! Room '+room.code,url});}else{await navigator.clipboard.writeText(url);setCopied(true);setTimeout(()=>setCopied(false),2000);}}catch(e){if((e as Error)?.name!=='AbortError')net.setError('Share this link: '+url);}
 };
 const copy=async()=>{if(!room)return;try{await navigator.clipboard.writeText(room.code);setCopied(true);setTimeout(()=>setCopied(false),2000);}catch{net.setError('Room code: '+room.code);}};
 if(room&&(room.phase==='loading'||room.phase==='racing')&&me)return <OnlineRace key={room.code+':'+room.round} room={room} id={id} save={save} network={net} onLeave={leave}/>;
 const level=getLevel(room?.level??1);
 return <div className="hr-career"><header className="hr-header"><button className="hr-text-button" onClick={leave}><ArrowLeft size={20}/> Career</button><div className="hr-brand"><div><b>HURDLE <span>RIVALS</span></b><small>ONLINE MULTIPLAYER</small></div></div><span className={'hr-connection '+(connected?'online':'')}><Wifi size={16}/>{connected?'Online':'Connecting'}</span></header>
 <main className="hr-main hr-online-main">
 {error&&<div role="alert" className="hr-warning">{error}</div>}
 {!connected&&<p className="hr-online-status">Connecting to the race server. Reconnecting automatically…</p>}
 {!room?<><section className="hr-panel hr-online-panel"><div className="hr-online-title"><Users size={30}/><div><h1>Race your friends</h1><p>2–8 players · Play together over the internet</p></div></div><label className="hr-name-label">Your name<input value={name} maxLength={20} placeholder={athleteName(athlete)} onChange={e=>setName(e.target.value)}/></label><h3>Choose athlete</h3><div className="hr-online-athletes">{ATHLETE_IDS.map(a=><button aria-label={athleteName(a)} aria-pressed={a===athlete} className={a===athlete?'selected':''} onClick={()=>setAthlete(a)} key={a}><img src={portrait(a)} alt=""/>{athleteName(a)}</button>)}</div><p>Balanced online races: everyone starts with equal speed and strength. Your career upgrades stay in single player.</p><button disabled={!connected} className="hr-primary" onClick={()=>send({type:'create',...profile})}>Create private room</button></section><section className="hr-panel hr-online-panel"><h2>Join a room</h2><label className="hr-name-label">Room code<input value={code} autoCapitalize="characters" maxLength={6} placeholder="ABC234" onChange={e=>setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,''))}/></label><button className="hr-secondary" disabled={!connected||code.length!==6} onClick={()=>send({type:'join',code,...profile})}>Join room</button></section></>:
 room.phase==='results'?<section className="hr-panel hr-online-panel"><div className="hr-online-title"><Flag size={28}/><h1>Race results</h1></div>{results.length===0?<p>Waiting for final rankings…</p>:<div className="hr-online-players">{results.map(r=><div className="hr-player" key={r.id}><b className="hr-place">#{r.rank}</b><img src={portrait(r.athlete)} alt=""/><div><b>{r.name}{r.id===id?' (you)':''}</b><small>{r.time===null?'DNF · '+r.distance+' m':r.time.toFixed(2)+' s'}</small></div></div>)}</div>}{host?<button className="hr-primary" disabled={!connected} onClick={()=>send({type:'rematch'})}><RefreshCw size={17}/> Rematch</button>:<p>Waiting for the host to start a rematch.</p>}<button className="hr-secondary" onClick={leave}>Back to career</button></section>:
 <><section className="hr-panel hr-online-panel"><div className="hr-online-title"><Users size={28}/><div><h2>Private room</h2><p>{room.players.length} / 8 players</p></div></div><div className="hr-code">{room.code}</div><div className="hr-online-buttons"><button className="hr-secondary" onClick={copy}><Copy size={16}/>{copied?'Copied':'Copy code'}</button><button className="hr-secondary" onClick={share}><Share2 size={16}/> Invite friends</button></div></section><section className="hr-panel hr-online-panel"><h2>Players</h2><div className="hr-online-players">{room.players.map(p=><div className="hr-player" key={p.id}><img src={portrait(p.athlete)} alt=""/><div><b>{p.name}{id===p.id?' (you)':''}</b><small>{p.id===room.host?'Host · ':''}{athleteName(p.athlete)}</small></div><span className={p.ready&&p.connected?'ready':''}>{!p.connected?'Disconnected':p.ready?<><Check size={14}/> Ready</>:'Not ready'}</span></div>)}</div></section><section className="hr-panel hr-online-panel"><h2>Race settings</h2><label className="hr-name-label">Track {host?<select disabled={!connected} value={room.level} onChange={e=>send({type:'level',level:Number(e.target.value)})}>{Array.from({length:30},(_,i)=><option key={i+1} value={i+1}>Level {i+1} · {getLevel(i+1).distance} m</option>)}</select>:<b>Level {room.level}</b>}</label><p>{level.distance} m · {level.hazards.join(' · ')}</p><button disabled={!connected} className={me?.ready?'hr-secondary':'hr-primary'} onClick={()=>send({type:'ready',ready:!me?.ready})}>{me?.ready?'Not ready':'Ready to race'}</button>{host?<button className="hr-primary" disabled={!connected||room.players.length<2||room.players.some(p=>!p.connected||!p.ready)} onClick={()=>send({type:'start'})}>Start race</button>:<p>The host starts when everyone is ready.</p>}<button className="hr-secondary" onClick={()=>net.leave()}>Leave room</button></section></>}
 </main></div>;
}
