import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Headphones,Mic,MicOff,Volume2,VolumeX,X,Radio,ChevronDown} from 'lucide-react';
import {VoiceRoom,type VoiceView} from './voiceRoom';
type Ticket={id:string;code:string;token:string};
type Player={id:string;name:string;connected:boolean};
const blank:VoiceView={joined:false,connected:false,mic:false,busy:false,members:[],muted:[],speaking:false,error:'',audioBlocked:false,relayCount:0};
const hosted=location.hostname==='hurdlerivals.online'||location.hostname==='www.hurdlerivals.online'||/\.vercel\.app$/i.test(location.hostname);
const direct=location.hostname==='localhost'||location.hostname==='127.0.0.1'?'ws://'+location.hostname+':8080/voice':'wss://race-server-production-986d8944.up.railway.app/voice';
const endpoints=hosted?[location.origin.replace(/^http/,'ws')+'/api/voice-ws',direct]:[direct];

export function useRoomVoice(code:string,id:string,gameConnected:boolean,ticket:()=>Ticket|null){
 const room=useMemo(()=>code&&id?new VoiceRoom(ticket,endpoints):null,[code,id,ticket]);
 useEffect(()=>()=>room?.dispose(),[room]);
 useEffect(()=>{room?.setGameConnected(gameConnected);},[room,gameConnected]);
 return {room};
}
function useVoiceView(room:VoiceRoom|null){
 const [view,setView]=useState<VoiceView>(blank);
 useEffect(()=>{if(!room){setView(blank);return;}return room.subscribe(setView);},[room]);
 return view;
}
export type RoomVoice=ReturnType<typeof useRoomVoice>;

export function VoiceStatus({id,voice}:{id:string;voice:RoomVoice}){
 const view=useVoiceView(voice.room);
 const member=view.members.find(p=>p.id===id);
 if(!member)return null;
 const speaking=member.mic&&member.speaking;
 return <span aria-label={speaking?'Speaking':member.mic?'Microphone on':'Listening'} title={speaking?'Speaking':member.mic?'Microphone on':'Listening'} className={'hr-voice-indicator'+(speaking?' speaking':'')}>{member.mic?<Mic size={13}/>:<Headphones size={13}/>}</span>;
}
export function VoiceControls({voice,players,id,compact=false,gameConnected}:{voice:RoomVoice;players:Player[];id:string;compact?:boolean;gameConnected:boolean}){
 const {room}=voice;const view=useVoiceView(room);const [expanded,setExpanded]=useState(false);
 const root=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(!compact||!expanded)return;const hide=(e:PointerEvent)=>{if(root.current&&!root.current.contains(e.target as Node))setExpanded(false);};window.addEventListener('pointerdown',hide);return()=>window.removeEventListener('pointerdown',hide);},[compact,expanded]);
 if(!room)return null;
 const others=view.members.filter(m=>m.id!==id);
 const status=view.connected?(view.mic?'Mic on':'Listening'):(view.joined?'Connecting…':'Voice off');
 const panel=<div className="hr-voice-panel">
   <div className="hr-voice-heading"><div className="hr-voice-title"><Headphones size={20}/><h3>Room voice chat</h3></div>{compact&&<button className="hr-voice-icon" aria-label="Close voice controls" onClick={()=>setExpanded(false)}><X size={18}/></button>}</div>
   {!view.joined?<><p className="hr-voice-note">Join to hear your friends. Turn on your mic only when you want to talk.</p><button disabled={!gameConnected} className="hr-primary" onClick={()=>room.join()}><Headphones size={18}/> Join voice chat</button></>:<>
    <div className="hr-voice-state"><span><i className={view.connected?'live':''}/>{status}</span><span>{view.members.length} / 8 in voice</span></div>
    <div className="hr-voice-actions">
     <button className={'hr-secondary hr-voice-mic'+(view.mic?' on':'')} aria-pressed={view.mic} disabled={(!view.connected&&!view.mic)||view.busy} onClick={()=>void room.toggleMic()}>{view.mic?<Mic size={18}/>:<MicOff size={18}/>} {view.busy?'Opening…':view.mic?'Mute mic':'Enable mic'}</button>
     <button className="hr-secondary hr-voice-leave" onClick={()=>room.leave()}>Leave voice</button>
    </div>
    {view.audioBlocked&&<button className="hr-secondary" onClick={()=>void room.unlock()}><Volume2 size={18}/> Enable sound</button>}
    {others.length>0?<div className="hr-voice-members">{others.map(m=>{const muted=view.muted.includes(m.id);return <div className="hr-voice-member" key={m.id}><span className={'hr-voice-avatar'+(m.speaking?' speaking':'')}>{m.mic?<Mic size={16}/>:<Headphones size={16}/>}</span><div><b>{players.find(p=>p.id===m.id)?.name||'Athlete'}</b><small>{muted?'Muted for you':m.speaking?'Speaking':m.mic?'Mic on':'Listening'}</small></div><button className={'hr-voice-icon'+(muted?' muted':'')} title={muted?'Unmute player':'Mute player'} aria-label={(muted?'Unmute ':'Mute ')+(players.find(p=>p.id===m.id)?.name||'player')} aria-pressed={muted} onClick={()=>room.mute(m.id)}>{muted?<VolumeX size={19}/>:<Volume2 size={19}/>}</button></div>;})}</div>:<p className="hr-voice-note">Waiting for your friends to join voice.</p>}
   </>}
   {view.error&&<p role="status" className="hr-voice-error">{view.error}</p>}
 </div>;
 if(!compact)return <section className="hr-panel hr-online-panel hr-voice-card">{panel}</section>;
 return <div className="hr-voice-race" ref={root}>
  <div className="hr-voice-race-bar">
   <button className={'hr-voice-hud-button'+(view.connected?' live':'')} aria-expanded={expanded} aria-label="Voice chat controls" onClick={()=>setExpanded(v=>!v)}><Headphones size={16}/><span>{view.joined?(view.connected?view.members.length:'…'):'Voice'}</span><ChevronDown size={12}/></button>
   {view.joined&&<button className={'hr-voice-hud-button'+(view.mic?' live':'')+(view.speaking?' talking':'')} disabled={(!view.connected&&!view.mic)||view.busy} aria-label={view.mic?'Mute microphone':'Enable microphone'} aria-pressed={view.mic} onClick={()=>void room.toggleMic()}>{view.mic?<Mic size={17}/>:<MicOff size={17}/>}</button>}
   {view.connected&&view.members.some(m=>m.speaking&&m.id!==id)&&<span className="hr-voice-talking" title="Someone is speaking"><Radio size={15}/></span>}
  </div>
  {expanded&&panel}
 </div>;
}
