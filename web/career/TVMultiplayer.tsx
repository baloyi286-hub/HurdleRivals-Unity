import React,{useEffect,useState} from 'react';
import QRCode from 'qrcode';
import {ArrowLeft,ChevronLeft,ChevronRight,Gamepad2,Play,RefreshCw,Smartphone,Trophy} from 'lucide-react';
import {readPhoneLobby,type PhoneLobby} from '../controllerBridge';
import TVMenuFit from './TVMenuFit';
import CareerRace from './CareerRace';
import {loadCareer,getLevel,LEVEL_COUNT,type RaceResult} from './progression';
import type {DuelSetup} from './engine';
import {ATHLETE_IDS,athleteName,isAthleteId} from './athletes';

export default function TVMultiplayer({onCareer}:{onCareer:()=>void}){
 const [save]=useState(loadCareer),[lobby,setLobby]=useState(readPhoneLobby),[url,setUrl]=useState(''),[qr,setQr]=useState(''),[error,setError]=useState(''),[level,setLevel]=useState(1),[duel,setDuel]=useState<DuelSetup|null>(null),[result,setResult]=useState<RaceResult|null>(null);
 useEffect(()=>{
  const native=window.AndroidBridge;
  if(!native){setError('Phone controllers are available in the Android TV APK.');return;}
  let lastUrl='',tick=0;
  const poll=()=>{
   const state=readPhoneLobby();setLobby(state);
   if(!state.open)native.openControllerLobby?.(true);
   if(tick++%3===0){
    const current=native.getControllerUrl();if(current!==lastUrl){lastUrl=current;setUrl(current);}
    setError(native.getControllerError?.()||(state.ready&&!current?'Connect the TV to your home Wi-Fi or Ethernet.':''));
   }
  };
  poll();const t=window.setInterval(poll,300);
  return()=>{clearInterval(t);native.openControllerLobby?.(false);};
 },[]);
 useEffect(()=>{let cancelled=false;setQr('');if(url)QRCode.toDataURL(url,{width:260,margin:2,color:{dark:'#101b29',light:'#ffffff'}}).then(v=>{if(!cancelled)setQr(v)}).catch(()=>{if(!cancelled)setError('Could not generate the QR code. Use the address below.')});return()=>{cancelled=true};},[url]);
 useEffect(()=>{if(duel)return;const back=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();onCareer();}};window.addEventListener('keydown',back);return()=>window.removeEventListener('keydown',back);},[duel,onCareer]);
 const connectedCount=lobby.players.filter(p=>p?.connected).length,paired=connectedCount>=2;
 const start=()=>{
  if(!paired||!window.AndroidBridge?.setControllerPhase?.('playing')){setError('At least two phones must be connected before starting.');return;}
  const actual=readPhoneLobby(),slots=actual.activeSlots;
  if(slots.length<2||slots.length>8||slots.some(i=>!actual.players[i]?.connected)){window.AndroidBridge?.setControllerPhase?.('lobby');setError('A phone disconnected before the start. Try again.');return;}
  setError('');setResult(null);setDuel({slots,names:slots.map(i=>actual.players[i]!.name),athletes:slots.map(i=>{const a=actual.players[i]!.athlete;return isAthleteId(a)?a:ATHLETE_IDS[i];})});
 };
 const finish=(r:RaceResult)=>{window.AndroidBridge?.setControllerPhase?.('finished');setDuel(null);setResult(r);};
 const exit=()=>{window.AndroidBridge?.setControllerPhase?.('lobby');setDuel(null);};
 if(duel)return <CareerRace key={level} save={save} level={level} duel={duel} onDone={finish} onExit={exit}/>;
 return <TVMultiplayerMenu lobby={lobby} url={url} qr={qr} error={error} level={level} result={result} onCareer={onCareer} onLevel={setLevel} onStart={start} onReset={()=>{window.AndroidBridge?.resetControllers?.();setError('');}} onSetup={()=>{setResult(null);window.AndroidBridge?.setControllerPhase?.('lobby');}}/>;
}

type MenuProps={lobby:PhoneLobby;url:string;qr:string;error:string;level:number;result:RaceResult|null;onCareer:()=>void;onLevel:(n:number)=>void;onStart:()=>void;onReset:()=>void;onSetup:()=>void};

export function TVMultiplayerMenu({lobby,url,qr,error,level,result,onCareer,onLevel,onStart,onReset,onSetup}:MenuProps){
 const connectedCount=lobby.players.filter(p=>p?.connected).length,paired=connectedCount>=2,spec=getLevel(level);
 const players=result?.duel?.players;
 const columns=players?Math.min(4,players.length):2;
 return <TVMenuFit>
  <header className="hr-header"><div className="hr-brand"><div className="hr-brand-icon"><Gamepad2 size={20}/></div><div><b>HURDLE <span>RIVALS</span></b><small>MULTIPLAYER</small></div></div><button className="hr-multiplayer" onClick={onCareer}><ArrowLeft size={16}/> Single Player</button></header>
  <main className={'hr-main'+(players?' hr-tv-results-main':'')}>
   {result?.duel&&players?<div className="hr-result hr-panel hr-tv-result" role="dialog" aria-label="Race results" data-player-count={players.length}>
    <div className="hr-tv-result-heading"><div className="hr-result-icon"><Trophy size={29}/></div><div><h1>{players[result.duel.winner].name} wins!</h1><p>Level {level} · {spec.distance}m</p></div></div>
    <div className="hr-duel-results" style={{gridTemplateColumns:'repeat('+columns+',minmax(0,1fr))'}}>{[...players].sort((a,b)=>a.rank-b.rank).map(p=><div className="hr-panel hr-tv-result-player" key={p.slot}><img src={'./portraits/'+p.athlete+'.png'} alt=""/><div className="hr-tv-result-player-text"><h2 title={p.name}>P{p.slot+1} · {p.name}</h2><b>Overall #{p.rank}</b><p>{p.time.toFixed(2)} seconds · {p.coins} coins</p></div></div>)}</div>
    <div className="hr-tv-result-actions"><button className="hr-primary" disabled={!paired} onClick={onStart} data-tv-default>REMATCH <RefreshCw size={16}/></button><button className="hr-secondary" onClick={onSetup}>Back to race setup</button></div>
   </div>:
   <div className="hr-tv-pair-grid">
    <section className="hr-panel hr-tv-pair">
     <h1>Connect phones</h1>
     <div className="hr-tv-join">
      <div className="hr-tv-qr">{qr?<img src={qr} alt="Scan to join the TV race"/>:<div>{error||'Starting local controller server…'}</div>}</div>
      <div className="hr-tv-join-info"><p>Scan this same QR on 2–8 phones. Choose your name and athlete. No room code or external server.</p>{url&&<p className="hr-tv-url">{url}</p>}</div>
     </div>
     <h3>{connectedCount} / 8 connected</h3>
     <div className="hr-tv-players">{Array.from({length:8},(_,i)=>lobby.players[i]).map((p,i)=><div className={p?.connected?'hr-phone-online':''} key={i}>{p?.connected&&isAthleteId(p.athlete)?<img src={'./portraits/'+p.athlete+'.png'} alt=""/>:<Smartphone size={16}/>}<div><b title={p?.name||'Available'}>P{i+1} · {p?.name||'Available'}</b><span>{p?.connected?(isAthleteId(p.athlete)?athleteName(p.athlete)+' · Connected':'Connected'):'Waiting for phone'}</span></div></div>)}</div>
     <button className="hr-secondary" onClick={onReset}>Reset phones</button>
    </section>
    <section className="hr-panel hr-tv-level">
     <h2>Select a race</h2>
     <div className="hr-tv-level-choice"><button className="hr-secondary" aria-label="Previous level" disabled={level===1} onClick={()=>onLevel(level-1)}><ChevronLeft/></button><h1>Level {level}</h1><button className="hr-secondary" aria-label="Next level" disabled={level===LEVEL_COUNT} onClick={()=>onLevel(level+1)}><ChevronRight/></button></div>
     <h2>{spec.name}</h2>
     <div className="hr-race-facts"><div><b>{spec.distance}m</b><span>Distance</span></div><div><b>{Math.max(spec.opponents+1,connectedCount)}</b><span>Total runners</span></div><div><b>{level}</b><span>Difficulty</span></div></div>
     <div className="hr-hazards">{spec.hazards.map(h=><span key={h} className={'hr-hazard hr-hazard-'+h}>{h==='roll'?'Roll bars':h==='fire'?'Fire lanes':h==='trap'?'Traps':'Hurdles'}</span>)}</div>
     <p>All 30 levels are available for multiplayer. All human runners use equal race stats; career training remains separate.</p>
     {error&&qr&&<p className="hr-warning">{error}</p>}
     <div className="hr-tv-level-actions"><button className="hr-primary" disabled={!paired} onClick={onStart} data-tv-default><Play fill="currentColor" size={18}/>{paired?'START RACE':'WAITING FOR 2+ PHONES'}</button><button className="hr-secondary" onClick={onCareer}><ArrowLeft size={15}/> Back to career</button></div>
    </section>
   </div>}
  </main>
 </TVMenuFit>;
}
