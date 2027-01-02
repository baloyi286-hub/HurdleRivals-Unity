// Real network integration test, using eight independent WebSocket clients.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {WebSocket} from 'ws';
const mixed=process.env.MIXED_HTTP==='1',port=mixed?8766:8765;
const {build}=await import('esbuild');
const httpCode= mixed?(await build({entryPoints:['career/httpRaceSocket.ts'],bundle:true,format:'esm',platform:'node',write:false})).outputFiles[0].text:'';
const HttpRaceSocket=mixed?(await import('data:text/javascript;base64,'+Buffer.from(httpCode).toString('base64'))).HttpRaceSocket:null;
const server=spawn(process.execPath,['.server/main.mjs'],{env:{...process.env,PORT:String(port),RAILWAY_ENVIRONMENT:''},stdio:['ignore','pipe','inherit']});
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
const clients=[];
function client(viaHttp=false){
 const ws=viaHttp?new HttpRaceSocket('http://127.0.0.1:'+port+'/transport'):new WebSocket('ws://127.0.0.1:'+port+'/ws',{origin:'http://localhost:5173'});
 const messages=[];if(viaHttp){ws.onmessage=e=>messages.push(JSON.parse(e.data));ws.terminate=()=>ws.close();}else ws.on('message',raw=>messages.push(JSON.parse(raw.toString())));
 const next=async(predicate,timeout=5000)=>{
  const end=Date.now()+timeout;
  while(Date.now()<end){const i=messages.findIndex(predicate);if(i>=0){const m=messages.splice(i,1)[0];return m;}await wait(20);}
  throw Error('Timed out waiting for message. Recent: '+JSON.stringify(messages.slice(-2)).slice(0,500));
 };
 const c={ws,send:m=>ws.send(JSON.stringify(m)),next};clients.push(c);return c;
}
const athletes=['john','mary','kai','nova','riley','jules','mika','sam'];
try{
 await new Promise((resolve,reject)=>{server.once('error',reject);server.stdout.once('data',resolve);server.once('exit',()=>reject(Error('Server exited')));});
 const health=await (await fetch('http://localhost:'+port+'/health')).json();assert.equal(health.maxPlayers,8);assert.ok(health.transports.includes('https'));
 if(mixed){const denied=await fetch('http://localhost:'+port+'/transport/open',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://unrelated.example'},body:'{}'});assert.equal(denied.status,403);const expired=await fetch('http://localhost:'+port+'/transport/poll',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:'invalid'})});assert.equal(expired.status,410);}
 // Reproduce a two-phone race: steer behind the runner in front while
 // rolling briefly to create a realistic longitudinal gap. Push once.
 const rear=client(),ahead=client(mixed);
 await Promise.all([rear.next(m=>m.type==='hello'),ahead.next(m=>m.type==='hello')]);
 rear.send({type:'create',athlete:'john',name:'Rear'});
 const pair=await rear.next(m=>m.type==='joined');
 ahead.send({type:'join',code:pair.room.code,athlete:'mary',name:'Ahead'});await ahead.next(m=>m.type==='joined');
 rear.send({type:'ready',ready:true});ahead.send({type:'ready',ready:true});
 await rear.next(m=>m.type==='room'&&m.room.players.length===2&&m.room.players.every(p=>p.ready));
 rear.send({type:'start'});await rear.next(m=>m.type==='state'&&m.phase==='loading');
 rear.send({type:'loaded',round:1});ahead.send({type:'loaded',round:1});
 await rear.next(m=>m.type==='state'&&m.phase==='racing'&&m.countdown===0,6000);
 rear.send({type:'action',round:1,action:'right',seq:1});rear.send({type:'action',round:1,action:'roll',seq:2});
 await rear.next(m=>m.type==='state'&&m.acks[0]===2&&m.runners[0].roll>0);
 const aligned=await rear.next(m=>m.type==='state'&&m.acks[0]===2&&m.runners[0].roll===0&&m.runners[1].s>m.runners[0].s&&Math.abs(m.runners[0].lat-m.runners[1].lat)<.5);
 rear.send({type:'action',round:1,action:'push',seq:3});
 const pairHit=await rear.next(m=>m.type==='state'&&m.tick>aligned.tick&&m.acks[0]===3&&m.runners[1].impact?.kind==='push');
 assert.equal(pairHit.runners[0].anim.pushDir,0);
 assert.equal(pairHit.runners[1].anim.animState,'fall');assert.equal(pairHit.runners[1].impact.forward,1);
 // HTTPS coalesces snapshots; the next visible snapshot carries the same impact.
 const pairWitness=await ahead.next(m=>m.type==='state'&&m.tick>=pairHit.tick&&m.runners[1].impact?.kind==='push');
 assert.deepEqual(pairWitness.runners[1].impact,pairHit.runners[1].impact);
 await rear.next(m=>m.type==='state'&&m.tick>pairHit.tick&&m.runners[1].anim.animState==='getup');
 rear.send({type:'leave'});ahead.send({type:'leave'});
 console.log('PASS: two real '+(mixed?'mixed-transport':'WebSocket')+' clients, steering behind rival, one push, shared forward fall and get-up.');
 const host=client();await host.next(m=>m.type==='hello');host.send({type:'create',athlete:'john',name:'Host'});
 const joined=await host.next(m=>m.type==='joined');const code=joined.room.code;
 host.send({type:'ping',at:12345});assert.equal((await host.next(m=>m.type==='pong')).at,12345);
 const all=[host],tickets=[joined];
 for(let i=1;i<8;i++){const c=client(mixed&&[1,3,4,6].includes(i));await c.next(m=>m.type==='hello');c.send({type:'join',code,athlete:athletes[i]});tickets.push(await c.next(m=>m.type==='joined'));all.push(c);}
 assert.equal((await host.next(m=>m.type==='room'&&m.room.players.length===8)).room.players.length,8);
 const extra=client();await extra.next(m=>m.type==='hello');extra.send({type:'join',code,athlete:'john'});assert.match((await extra.next(m=>m.type==='error')).message,/full/);
 // Non-host cannot change level or start. Host can set level 1–30, all players become unready.
 all[1].send({type:'level',level:30});host.send({type:'level',level:2});await host.next(m=>m.type==='room'&&m.room.level===2);
 all.forEach(c=>c.send({type:'ready',ready:true}));await host.next(m=>m.type==='room'&&m.room.players.every(p=>p.ready));
 host.send({type:'start'});const prep=await host.next(m=>m.type==='state'&&m.phase==='loading');
 assert.equal(prep.runners.length,8);assert.equal(prep.countdown,3);
 all.slice(0,7).forEach(c=>c.send({type:'loaded',round:1}));await wait(350);
 all[7].send({type:'loaded',round:1});
 await host.next(m=>m.type==='state'&&m.phase==='racing'&&m.countdown===0,6000);
 // Player 5 starts directly behind player 1 in the same lane. A single
 // shove must hit the runner ahead, not the closer sideways runner.
 all[4].send({type:'action',round:1,action:'push',seq:1});
 const rearHit=await host.next(m=>m.type==='state'&&m.acks[4]===1&&m.runners[0].impact?.kind==='push',5000);
 assert.equal(rearHit.runners[4].anim.pushDir,0);
 assert.equal(rearHit.runners[0].impact.side,0);assert.equal(rearHit.runners[0].impact.forward,1);
 assert.equal(rearHit.runners[0].anim.animState,'fall');
 const sharedHit=await all[7].next(m=>m.type==='state'&&m.tick===rearHit.tick,5000);
 assert.deepEqual(sharedHit.runners[0].impact,rearHit.runners[0].impact);
 // Player 2 can steer only their own runner, not spoof another player's identity.
 all[1].send({type:'action',round:1,action:'right',seq:1,id:tickets[0].id});
 const steer=await host.next(m=>m.type==='state'&&m.runners[1].lane===3&&m.acks[1]===1);
 assert.equal(steer.runners[0].lane,1);
 // Duplicate sequence must be ignored, even when it requests a different action.
 all[1].send({type:'action',round:1,action:'left',seq:1});
 all[1].send({type:'action',round:1,action:'jump',seq:2});
 const jumped=await all[7].next(m=>m.type==='state'&&m.runners[1].y>.05&&m.acks[1]===2);
 assert.ok(jumped.runners[1].y>.05);assert.equal(jumped.runners[1].lane,3);assert.ok(jumped.runners[1].vy>0);
 // Collectibles are claimed once on the server; the animation owner is
 // shared with every phone, not inferred from the receiving player's index.
 const pickup=await host.next(m=>m.type==='state'&&m.pickups.length>0,10000);
 for(const item of pickup.pickups){assert.ok(Number.isInteger(pickup.collectedBy[item]));assert.ok(pickup.collectedBy[item]>=0&&pickup.collectedBy[item]<8);}
 assert.ok(Object.values(pickup.resources).some(r=>r.coins>=5));
 // Physics is authoritative: a missed hurdle creates a shared rigid
 // body and a timed fall, followed by a separate get-up state.
 const impact=await host.next(m=>m.type==='state'&&Object.keys(m.hurdles??{}).length>0&&m.runners.some(r=>r.anim.animState==='fall'&&r.anim.impact?.kind==='hurdle'),10000);
 const obstacleId=Object.keys(impact.hurdles)[0];
 const witness=await all[7].next(m=>m.type==='state'&&m.tick===impact.tick,5000);
 assert.deepEqual(witness.hurdles,impact.hurdles);
 const recovered=await host.next(m=>m.type==='state'&&m.tick>impact.tick&&m.runners.some(r=>r.anim.animState==='getup'),10000);
 assert.ok(recovered.hurdles[obstacleId]);
 const settled=await host.next(m=>m.type==='state'&&m.hurdles?.[obstacleId]?.sleep,10000);
 assert.ok(settled.hurdles[obstacleId].pitch>1.2);
 // Resume with the private session token while a room is racing.
 all[7].ws.close();await host.next(m=>m.type==='room'&&m.room.players.length===8&&!m.room.players[7].connected);
 const resumed=client(mixed);await resumed.next(m=>m.type==='hello');
 resumed.send({type:'resume',token:tickets[7].token,code});assert.equal((await resumed.next(m=>m.type==='joined')).id,tickets[7].id);
 await resumed.next(m=>m.type==='state'&&m.round===1);
 // All eight get the same authoritative final leaderboard.
 const result=await host.next(m=>m.type==='results',35000);assert.equal(result.results.length,8);assert.equal(result.results[0].rank,1);
 const other=await resumed.next(m=>m.type==='results',5000);assert.deepEqual(result.results,other.results);
 // Results selection is host-only, leaves the completed race untouched,
 // and is applied to the next lobby on rematch.
 all[1].send({type:'level',level:30});
 host.send({type:'level',level:31});
 host.send({type:'level',level:7});
 const selected=await host.next(m=>m.type==='room'&&m.room.phase==='results'&&m.room.nextLevel===7);
 assert.equal(selected.room.level,2);
 assert.equal((await resumed.next(m=>m.type==='room'&&m.room.phase==='results'&&m.room.nextLevel===7)).room.level,2);
 host.send({type:'rematch'});
 const next=(await host.next(m=>m.type==='room'&&m.room.phase==='lobby'&&m.room.round===1)).room;
 assert.equal(next.players.length,8);assert.equal(next.level,7);assert.ok(next.players.every(p=>!p.ready));
 const round2=[...all.slice(0,7),resumed];round2.forEach(c=>c.send({type:'ready',ready:true}));await host.next(m=>m.type==='room'&&m.room.phase==='lobby'&&m.room.level===7&&m.room.players.every(p=>p.ready));
 host.send({type:'start'});
 const nextRace=await host.next(m=>m.type==='room'&&m.room.phase==='loading'&&m.room.round===2);assert.equal(nextRace.room.level,7);
 const nextState=await host.next(m=>m.type==='state'&&m.round===2&&m.phase==='loading');assert.equal(nextState.pickups.length,0);assert.deepEqual(nextState.collectedBy,{});assert.equal(nextState.countdown,3);
 console.log('PASS: '+(mixed?'mixed WebSocket/HTTPS':'WebSocket')+' — 8 live clients, ninth rejected, shared level, load barrier, front shove and shared forward impact, authoritative isolated action, reconnect, shared rankings, input acknowledgements, duplicate rejection, ping, pickup ownership, host-selected rematch level and fresh round.');
}finally{for(const c of clients)c.ws.terminate();server.kill();}
