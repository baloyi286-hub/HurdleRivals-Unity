import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {WebSocket} from 'ws';
const port=8878,clients=[];
const backend=spawn(process.execPath,['.server/main.mjs'],{env:{...process.env,PORT:String(port),RAILWAY_ENVIRONMENT:''},stdio:['ignore','pipe','inherit']});
const delay=ms=>new Promise(r=>setTimeout(r,ms));
function socket(path){
 const ws=new WebSocket('ws://127.0.0.1:'+port+path,{origin:'http://localhost:5173'});clients.push(ws);const messages=[];ws.on('message',raw=>messages.push(JSON.parse(raw.toString())));ws.on('error',()=>{});
 return {ws,messages,send:m=>ws.send(JSON.stringify(m)),async next(type,fn=()=>true,timeout=5000){const end=Date.now()+timeout;while(Date.now()<end){const i=messages.findIndex(m=>m.type===type&&fn(m));if(i>=0)return messages.splice(i,1)[0];await delay(10);}throw Error('Timeout '+type+JSON.stringify(messages.slice(-2)).slice(0,300));}};
}
async function game(athlete,code){const c=socket('/ws');await c.next('hello');c.send({type:code?'join':'create',code,athlete});const joined=await c.next('joined');return {c,joined};}
async function voice(g){const v=socket('/voice');await v.next('hello');v.send({type:'auth',token:g.joined.token,code:g.joined.room.code});await v.next('authorized');return v;}
try{
 await new Promise((resolve,reject)=>{backend.stdout.once('data',resolve);backend.once('exit',reject);});
 const games=[await game('john')];const code=games[0].joined.room.code;for(const athlete of ['mary','kai','nova','riley','jules','mika','sam'])games.push(await game(athlete,code));
 const voices=[];for(const g of games)voices.push(await voice(g));
 const roster=(await voices[0].next('roster',m=>m.peers.length===8)).peers;
 assert.equal(roster.length,8);assert.ok(roster.every(p=>!p.mic));
 const thirdParty=await game('john'),external=await voice(thirdParty);
 await external.next('roster',m=>m.peers.length===1);
 const denied=socket('/voice');await denied.next('hello');
 denied.send({type:'auth',token:games[0].joined.token,code:thirdParty.joined.room.code});
 await new Promise(r=>denied.ws.once('close',(code)=>{assert.equal(code,4003);r();}));
 const id0=games[0].joined.id,id1=games[1].joined.id;
 const target=roster.find(p=>p.id===id1);
 const frame=Buffer.alloc(640,255).toString('base64');
 voices[0].send({type:'audio',to:[id1],data:frame});
 await delay(100);assert.equal(voices[1].messages.some(m=>m.type==='audio'),false,'muted microphones must not transmit relay frames');
 voices[0].send({type:'mic',enabled:true});
 await voices[1].next('roster',m=>m.peers.find(p=>p.id===id0)?.mic);
 voices[0].send({type:'speaking',active:true});
 await voices[1].next('roster',m=>m.peers.find(p=>p.id===id0)?.speaking);
 voices[0].send({type:'signal',to:id1,epoch:target.epoch,signal:{direct:true},from:'spoofed'});
 const sig=await voices[1].next('signal');assert.equal(sig.from,id0);assert.equal(sig.signal.direct,true);
 voices[0].send({type:'audio',to:[id1,thirdParty.joined.id],data:frame});
 const audio=await voices[1].next('audio');assert.equal(audio.from,id0);assert.equal(audio.data,frame);
 await delay(50);assert.equal(external.messages.some(m=>m.type==='audio'),false,'voice frames never cross rooms');assert.equal(voices[2].messages.some(m=>m.type==='audio'),false,'relay is targeted');
 // Voice full fanout remains isolated from race socket and survives starting a race.
 voices[0].send({type:'audio',to:games.slice(1).map(g=>g.joined.id),data:frame});
 await Promise.all(voices.slice(1).map(v=>v.next('audio')));
 games.forEach(g=>g.c.send({type:'ready',ready:true}));await games[0].c.next('room',m=>m.room.players.every(p=>p.ready));games[0].c.send({type:'start'});
 await games[0].c.next('state',m=>m.phase==='loading');voices[0].send({type:'ping'});await voices[0].next('pong');
 assert.equal(games[0].c.messages.some(m=>m.type==='audio'),false);
 const closed=new Promise(r=>voices[1].ws.once('close',r));games[1].c.send({type:'leave'});await closed;
 await voices[0].next('roster',m=>m.peers.length===7);
 console.log('PASS voice: eight players, authorized opt-in, mute, targeted relay, cross-room isolation, spoof protection, race transition, immediate leave cleanup.');
}finally{for(const ws of clients)ws.terminate();backend.kill();}
