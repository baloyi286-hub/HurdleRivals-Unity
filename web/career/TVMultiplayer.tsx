import React,{useEffect,useState} from 'react';
import QRCode from 'qrcode';
import {ArrowLeft,Check,ChevronLeft,ChevronRight,Gamepad2,Play,RefreshCw,Smartphone,Trophy} from 'lucide-react';
import {readPhoneLobby} from '../controllerBridge';
import CareerRace from './CareerRace';
import {loadCareer,getLevel,LEVEL_COUNT,type RaceResult} from './progression';
import type {DuelSetup} from './engine';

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
 const paired=!!lobby.players[0]?.connected&&!!lobby.players[1]?.connected;
 const spec=getLevel(level);
 const start=()=>{
  if(!paired||!window.AndroidBridge?.setControllerPhase?.('playing')){setError('Both phones must be connected before starting.');return;}
  setError('');setResult(null);setDuel({names:[lobby.players[0]!.name,lobby.players[1]!.name]});
 };
 const finish=(r:RaceResult)=>{window.AndroidBridge?.setControllerPhase?.('finished');setDuel(null);setResult(r);};
 const exit=()=>{window.AndroidBridge?.setControllerPhase?.('lobby');setDuel(null);};
 if(duel)return <CareerRace key={level} save={save} level={level} duel={duel} onDone={finish} onExit={exit}/>;
 return <div className="hr-career hr-tv-lobby">
 <header className="hr-header"><div className="hr-brand"><div className="hr-brand-icon"><Gamepad2 size={24}/></div><div><b>HURDLE <span>RIVALS</span></b><small>MULTIPLAYER</small></div></div><button className="hr-multiplayer" onClick={onCareer}><ArrowLeft size={17}/> Single Player</button></header>
 <main className="hr-main">
 {result?.duel?<div className="hr-result hr-panel" role="dialog"><div className="hr-result-icon"><Trophy size={46}/></div><h1>{result.duel.players[result.duel.winner].name} wins!</h1><p>Level {level} · {spec.distance}m</p><div className="hr-duel-results">{result.duel.players.map((p,i)=><div className="hr-panel" key={i}><h2>{p.name}</h2><b>Overall #{p.rank}</b><p>{p.time.toFixed(2)} seconds · {p.coins} coins picked up</p></div>)}</div><button className="hr-primary" disabled={!paired} onClick={start} data-tv-default>REMATCH <RefreshCw size={18}/></button><button className="hr-secondary" onClick={()=>{setResult(null);window.AndroidBridge?.setControllerPhase?.('lobby');}}>Back to race setup</button></div>:
 <div className="hr-tv-pair-grid"><section className="hr-panel hr-tv-pair"><h1>Connect two phones</h1><p>Scan this QR with both phones. Enter a name and join. No room code or external server.</p><div className="hr-tv-qr">{qr?<img src={qr} alt="Scan to join the TV race"/>:<div>{error||'Starting local controller server…'}</div>}</div>{url&&<p className="hr-tv-url">{url}</p>}<div className="hr-tv-players">{lobby.players.map((p,i)=><div className={p?.connected?'hr-phone-online':''} key={i}>{p?.connected?<Check size={20}/>:<Smartphone size={20}/>}<div><b>{p?.name||'Player '+(i+1)}</b><span>{p?.connected?'Connected':'Waiting for phone'}</span></div></div>)}</div><button className="hr-secondary" onClick={()=>{window.AndroidBridge?.resetControllers?.();setError('');}}>Reset phones</button></section>
 <section className="hr-panel hr-tv-level"><h2>Select a race</h2><div className="hr-tv-level-choice"><button className="hr-secondary" aria-label="Previous level" disabled={level===1} onClick={()=>setLevel(n=>n-1)}><ChevronLeft/></button><h1>Level {level}</h1><button className="hr-secondary" aria-label="Next level" disabled={level===LEVEL_COUNT} onClick={()=>setLevel(n=>n+1)}><ChevronRight/></button></div><h2>{spec.name}</h2><div className="hr-race-facts"><div><b>{spec.distance}m</b><span>Distance</span></div><div><b>{spec.opponents+1}</b><span>Total runners</span></div><div><b>{level}</b><span>Difficulty</span></div></div><div className="hr-hazards">{spec.hazards.map(h=><span key={h} className={'hr-hazard hr-hazard-'+h}>{h==='roll'?'Roll bars':h==='fire'?'Fire lanes':h==='trap'?'Traps':'Hurdles'}</span>)}</div><p>All 30 levels are available for multiplayer. Both human runners use equal race stats; career training remains separate.</p><button className="hr-primary" disabled={!paired} onClick={start} data-tv-default><Play fill="currentColor" size={20}/>{paired?'START RACE':'WAITING FOR BOTH PHONES'}</button>{error&&<p className="hr-warning">{error}</p>}<button className="hr-secondary" onClick={onCareer}><ArrowLeft size={17}/> Back to career</button></section></div>}
 </main></div>;
}
