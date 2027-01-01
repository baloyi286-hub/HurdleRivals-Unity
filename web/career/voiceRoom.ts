import {decodeVoice,encodeVoice} from './voiceCodec';

export type VoiceMember={id:string;epoch:string;mic:boolean;speaking:boolean};
export type VoiceView={joined:boolean;connected:boolean;mic:boolean;busy:boolean;members:VoiceMember[];muted:string[];speaking:boolean;error:string;audioBlocked:boolean;relayCount:number};
type Ticket={id:string;code:string;token:string};
type Peer={member:VoiceMember;pc:RTCPeerConnection|null;pending:RTCIceCandidateInit[];chain:Promise<void>;remoteDirect:boolean;directReady:boolean;stream:MediaStream|null;node:MediaStreamAudioSourceNode|null;gain:GainNode|null;next:number;sources:Set<AudioBufferSourceNode>};
type Signal={description?:RTCSessionDescriptionInit;candidate?:RTCIceCandidateInit;direct?:boolean};

const initial=():VoiceView=>({joined:false,connected:false,mic:false,busy:false,members:[],muted:[],speaking:false,error:'',audioBlocked:false,relayCount:0});
export class VoiceRoom {
 private view=initial();
 private listeners=new Set<(v:VoiceView)=>void>();
 private socket:WebSocket|null=null;
 private ctx:AudioContext|null=null;
 private stream:MediaStream|null=null;
 private input:MediaStreamAudioSourceNode|null=null;
 private worklet:AudioWorkletNode|null=null;
 private silent:GainNode|null=null;
 private peers=new Map<string,Peer>();
 private ice:RTCIceServer[]=[];
 private reconnect=0;private deadline=0;private ping=0;private retryAt=0;private lastVoice=0;private lastSpeak=false;private generation=0;private micRequest=0;
 private endpointIndex=0;private gameConnected=true;private disposed=false;
 constructor(private ticket:()=>Ticket|null,private endpoints:string[]){}
 subscribe(fn:(v:VoiceView)=>void){this.listeners.add(fn);fn(this.view);return()=>{this.listeners.delete(fn);};}
 private update(p:Partial<VoiceView>){this.view={...this.view,...p};for(const fn of this.listeners)fn(this.view);}
 private emit(m:object,media=false){const ws=this.socket;if(ws?.readyState!==WebSocket.OPEN||ws.bufferedAmount>(media?24576:262144))return false;try{ws.send(JSON.stringify(m));return true;}catch{return false;}}
 private signal(peer:Peer,signal:Signal){this.emit({type:'signal',to:peer.member.id,epoch:peer.member.epoch,signal});}
 private get isActive(){return this.view.joined&&this.view.connected&&!this.disposed;}
 async unlock(){
  try{
   if(!this.ctx){const C=window.AudioContext||(window as any).webkitAudioContext;if(!C)throw Error('Audio is not supported in this browser.');this.ctx=new C();this.ctx.onstatechange=()=>{if(this.view.joined&&this.ctx)this.update({audioBlocked:this.ctx.state!=='running'});};}
   if(this.ctx.state!=='running')await this.ctx.resume();
   this.update({audioBlocked:this.ctx.state!=='running'});
  }catch{this.update({audioBlocked:true,error:'Tap to enable audio, or open the game directly in Safari or Chrome.'});}
 }
 join(){
  if(this.disposed||this.view.joined)return;
  if(!this.ticket()||!this.gameConnected)return this.update({error:'Connect to the private room first.'});
  if(!window.isSecureContext||!window.WebSocket)return this.update({error:'Voice chat requires an HTTPS browser.'});
  this.update({joined:true,error:'',connected:false});void this.unlock();this.connect();
 }
 setGameConnected(connected:boolean){
  this.gameConnected=connected;
  if(!connected&&this.view.joined){this.retire();this.update({connected:false,error:'Voice reconnecting when the race connection returns.'});}
  else if(connected&&this.view.joined&&!this.socket){clearTimeout(this.reconnect);this.connect();}
 }
 private connect(){
  if(!this.view.joined||!this.gameConnected||this.disposed)return;
  const ticket=this.ticket();if(!ticket){this.leave();return;}
  this.retire();const generation=++this.generation;
  let ws:WebSocket;try{ws=new WebSocket(this.endpoints[this.endpointIndex%this.endpoints.length]);}catch{this.retry();return;}this.socket=ws;
  const valid=()=>!this.disposed&&this.socket===ws&&this.generation===generation;
  this.deadline=window.setTimeout(()=>{if(valid())this.retry();},12000);
  ws.onerror=()=>{if(valid())this.retry();};ws.onclose=e=>{if(valid()){if(e.code===4003){this.retire();this.update({joined:false,error:'Voice session expired. Join voice again.'});this.stopMic();}else this.retry();}};
  ws.onmessage=e=>{
   if(!valid())return;let msg:any;try{msg=JSON.parse(e.data);}catch{return;}
   if(msg.type==='hello')this.emit({type:'auth',code:ticket.code,token:ticket.token});
   else if(msg.type==='authorized'){
    if(msg.id!==ticket.id){this.leave();return;}
    clearTimeout(this.deadline);this.retryAt=0;this.ice=Array.isArray(msg.iceServers)?msg.iceServers:[];
    this.update({connected:true,error:''});
    this.ping=window.setInterval(()=>this.emit({type:'ping'}),10000);
    if(this.stream&&this.view.mic){for(const t of this.stream.getAudioTracks())t.enabled=true;this.emit({type:'mic',enabled:true});}
   }else if(msg.type==='roster'&&Array.isArray(msg.peers))this.setRoster(msg.peers);
   else if(msg.type==='signal')this.onSignal(msg.from,msg.epoch,msg.signal);
   else if(msg.type==='audio')this.onAudio(msg.from,msg.epoch,msg.data);
  };
 }
 private retire(){
  clearTimeout(this.deadline);clearTimeout(this.reconnect);clearInterval(this.ping);
  const ws=this.socket;this.socket=null;
  if(ws){ws.onmessage=null;ws.onclose=null;ws.onerror=null;try{ws.close();}catch{}}
  for(const peer of this.peers.values())this.dropPeer(peer);this.peers.clear();
  for(const track of this.stream?.getAudioTracks()??[])track.enabled=false;
  this.lastSpeak=false;this.update({connected:false,members:[],relayCount:0,speaking:false});
 }
 private retry(){
  const wasConnected=this.view.connected;this.retire();if(!wasConnected)this.endpointIndex++;
  if(!this.view.joined||!this.gameConnected)return;
  this.update({error:'Voice reconnecting…'});
  this.reconnect=window.setTimeout(()=>this.connect(),Math.min(6000,600*2**Math.min(this.retryAt++,3)));
 }
 private setRoster(members:VoiceMember[]){
  const id=this.ticket()?.id;if(!id)return;
  const clean=members.filter(m=>m&&typeof m.id==='string'&&typeof m.epoch==='string').slice(0,8);
  for(const [remote,peer] of this.peers)if(!clean.some(m=>m.id===remote&&m.epoch===peer.member.epoch)){this.dropPeer(peer);this.peers.delete(remote);}
  for(const member of clean){if(member.id===id)continue;const existing=this.peers.get(member.id);if(existing){existing.member=member;if(!member.mic)this.stopPlayback(existing);}else this.makePeer(member,id);}
  this.update({members:clean,muted:this.view.muted.filter(m=>clean.some(x=>x.id===m)),relayCount:[...this.peers.values()].filter(p=>!p.directReady).length});
 }
 private makePeer(member:VoiceMember,id:string){
  const peer:Peer={member,pc:null,pending:[],chain:Promise.resolve(),remoteDirect:false,directReady:false,stream:null,node:null,gain:null,next:0,sources:new Set()};
  this.peers.set(member.id,peer);
  if(!window.RTCPeerConnection)return;
  try{
   const pc=new RTCPeerConnection({iceServers:this.ice});peer.pc=pc;
   pc.onicecandidate=e=>{if(e.candidate&&this.peers.get(member.id)===peer)this.signal(peer,{candidate:e.candidate.toJSON()});};
   pc.onconnectionstatechange=()=>this.refreshDirect(peer);
   pc.oniceconnectionstatechange=()=>this.refreshDirect(peer);
   pc.ontrack=e=>{
    if(e.track.kind!=='audio')return;peer.stream=new MediaStream([e.track]);
    this.attachRemote(peer);this.refreshDirect(peer);
   };
   if(id<member.id){
    const transceiver=pc.addTransceiver('audio',{direction:'sendrecv'});
    peer.chain=peer.chain.then(async()=>{
     const track=this.stream?.getAudioTracks()[0];if(track)await transceiver.sender.replaceTrack(track);
     await pc.setLocalDescription(await pc.createOffer());
     if(pc.localDescription)this.signal(peer,{description:pc.localDescription.toJSON()});
    }).catch(()=>this.disableDirect(peer));
   }
  }catch{this.disableDirect(peer);}
 }
 private attachRemote(peer:Peer){
  if(!this.ctx||!peer.stream||peer.node)return;
  try{
   peer.gain=this.ctx.createGain();peer.gain.gain.value=this.view.muted.includes(peer.member.id)?0:1;
   peer.node=this.ctx.createMediaStreamSource(peer.stream);peer.node.connect(peer.gain);peer.gain.connect(this.ctx.destination);
  }catch{peer.node=null;peer.gain?.disconnect();peer.gain=null;}
 }
 private refreshDirect(peer:Peer){
  if(this.peers.get(peer.member.id)!==peer)return;
  const pc=peer.pc;
  const direct=!!(pc&&['connected','completed'].includes(pc.iceConnectionState)&&pc.connectionState!=='failed'&&pc.connectionState!=='closed'&&peer.node);
  if(peer.directReady===direct)return;
  peer.directReady=direct;this.signal(peer,{direct});
  if(direct)this.stopPlayback(peer);
  this.update({relayCount:[...this.peers.values()].filter(p=>!p.directReady).length});
 }
 private disableDirect(peer:Peer){
  peer.pc?.close();peer.pc=null;peer.node?.disconnect();peer.gain?.disconnect();peer.node=null;peer.gain=null;peer.stream=null;
  const was=peer.directReady;peer.directReady=false;peer.remoteDirect=false;this.signal(peer,{direct:false});
  if(was)this.update({relayCount:[...this.peers.values()].filter(p=>!p.directReady).length});
 }
 private onSignal(id:string,epoch:string,signal:Signal){
  const peer=this.peers.get(id);if(!peer||peer.member.epoch!==epoch||!signal)return;
  if(typeof signal.direct==='boolean'){peer.remoteDirect=signal.direct;return;}
  const pc=peer.pc;if(!pc)return;
  peer.chain=peer.chain.then(async()=>{
   if(this.peers.get(id)!==peer||pc.signalingState==='closed')return;
   if(signal.description){
    await pc.setRemoteDescription(signal.description);
    for(const candidate of peer.pending.splice(0))try{await pc.addIceCandidate(candidate);}catch{}
    if(signal.description.type==='offer'){
     const tx=pc.getTransceivers().find(t=>t.receiver.track.kind==='audio');if(tx){tx.direction='sendrecv';await tx.sender.replaceTrack(this.stream?.getAudioTracks()[0]??null);}
     await pc.setLocalDescription(await pc.createAnswer());
     if(pc.localDescription)this.signal(peer,{description:pc.localDescription.toJSON()});
    }
   }else if(signal.candidate){
    if(pc.remoteDescription)try{await pc.addIceCandidate(signal.candidate);}catch{}else if(peer.pending.length<40)peer.pending.push(signal.candidate);
   }
  }).catch(()=>this.disableDirect(peer));
 }
 async toggleMic(){
  if(this.view.mic){this.stopMic();return;}
  if(!this.isActive||this.view.busy)return;
  if(!navigator.mediaDevices?.getUserMedia){this.update({error:'Microphone access is not available. You can still listen.'});return;}
  const request=++this.micRequest;this.update({busy:true,error:''});
  void this.unlock();
  try{
   const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true,channelCount:1},video:false});
   if(request!==this.micRequest||!this.isActive){stream.getTracks().forEach(t=>t.stop());return;}
   if(!this.ctx){stream.getTracks().forEach(t=>t.stop());throw Error('Audio is unavailable');}
   this.stream=stream;const track=stream.getAudioTracks()[0];if(!track)throw Error('No microphone');
   // Capture only while explicitly unmuted. No local monitoring/echo.
   this.input=this.ctx.createMediaStreamSource(stream);
   await this.ctx.audioWorklet.addModule(new URL('voice-capture.js',document.baseURI).href);
   if(request!==this.micRequest||!this.isActive){stream.getTracks().forEach(t=>t.stop());if(this.stream===stream)this.stopMic();return;}
   this.worklet=new AudioWorkletNode(this.ctx,'hurdle-voice-capture',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]});
   this.silent=this.ctx.createGain();this.silent.gain.value=0;this.input.connect(this.worklet);this.worklet.connect(this.silent);this.silent.connect(this.ctx.destination);
   this.worklet.port.onmessage=e=>this.capture(e.data.frame,e.data.rms);
   for(const peer of this.peers.values()){const tx=peer.pc?.getTransceivers().find(t=>t.receiver.track.kind==='audio');if(tx)void tx.sender.replaceTrack(track).catch(()=>{});}
   track.onended=()=>{if(this.stream===stream){this.stopMic();this.update({error:'Microphone disconnected. Tap Mic to enable it again.'});}};
   this.update({mic:true,busy:false});this.emit({type:'mic',enabled:true});
  }catch(e){if(request===this.micRequest){this.stopMic();const name=(e as Error).name;this.update({error:name==='NotAllowedError'?'Microphone permission denied. Enable it in your browser settings, or listen only.':'Could not access the microphone. You can still listen.'});}}
 }
 private stopMic(){
  ++this.micRequest;
  this.worklet?.port.close();this.worklet?.disconnect();this.input?.disconnect();this.silent?.disconnect();this.worklet=null;this.input=null;this.silent=null;
  const stream=this.stream;this.stream=null;for(const t of stream?.getTracks()??[]){t.onended=null;t.stop();}
  for(const peer of this.peers.values())for(const tx of peer.pc?.getTransceivers()??[])void tx.sender.replaceTrack(null).catch(()=>{});
  this.lastSpeak=false;this.lastVoice=0;this.update({mic:false,busy:false,speaking:false});this.emit({type:'mic',enabled:false});
 }
 private capture(frame:Uint8Array,rms:number){
  if(!this.isActive||!this.view.mic||frame.length!==640)return;
  const now=performance.now();if(rms>.009)this.lastVoice=now;
  const speaking=now-this.lastVoice<250;
  if(speaking!==this.lastSpeak){this.lastSpeak=speaking;this.update({speaking});this.emit({type:'speaking',active:speaking});}
  const to=[...this.peers.values()].filter(p=>!p.remoteDirect).map(p=>p.member.id);
  if(to.length&&(speaking||rms>.003))this.emit({type:'audio',to,data:encodeVoice(frame)},true);
 }
 private onAudio(id:string,epoch:string,data:string){
  const peer=this.peers.get(id),ctx=this.ctx;
  if(!peer||peer.member.epoch!==epoch||!peer.member.mic||peer.directReady||this.view.muted.includes(id)||!ctx||ctx.state!=='running'||typeof data!=='string'||data.length!==856)return;
  try{
   const samples=decodeVoice(data);if(samples.length!==640)return;
   if(peer.next>ctx.currentTime+.24)this.stopPlayback(peer);
   const buffer=ctx.createBuffer(1,samples.length,16000);buffer.getChannelData(0).set(samples);
   const source=ctx.createBufferSource();source.buffer=buffer;source.connect(ctx.destination);peer.sources.add(source);
   source.onended=()=>{source.disconnect();peer.sources.delete(source);};
   const start=Math.max(ctx.currentTime+.055,peer.next);source.start(start);peer.next=start+.04;
  }catch{}
 }
 private stopPlayback(peer:Peer){for(const s of peer.sources){try{s.stop();s.disconnect();}catch{}}peer.sources.clear();peer.next=0;}
 private dropPeer(peer:Peer){this.stopPlayback(peer);peer.pc?.close();peer.node?.disconnect();peer.gain?.disconnect();}
 mute(id:string){
  const muted=this.view.muted.includes(id)?this.view.muted.filter(x=>x!==id):[...this.view.muted,id];this.update({muted});
  const peer=this.peers.get(id);if(peer){if(peer.gain)peer.gain.gain.value=muted.includes(id)?0:1;if(muted.includes(id))this.stopPlayback(peer);}
 }
 leave(){
  this.stopMic();this.retire();this.update(initial());
  const ctx=this.ctx;this.ctx=null;if(ctx)void ctx.close().catch(()=>{});
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.leave();this.listeners.clear();}
}
