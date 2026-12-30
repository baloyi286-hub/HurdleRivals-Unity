// Test the exact controller script bundled into the TV APK, with a
// deterministic clock, DOM events and fake WebSocket transport.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
let now=0,sequence=0;
const timers=new Map();
function setTimeout(fn,ms){assert.equal(this,undefined);const id=++sequence;timers.set(id,{fn,at:now+ms});return id}
function clearTimeout(id){assert.equal(this,undefined);timers.delete(id)}
function advance(ms){const target=now+ms;while(true){const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>target)break;timers.delete(next[0]);now=next[1].at;next[1].fn()}now=target}
class Element {
 constructor(){this.listeners={};this.hidden=false;this.value='';this.textContent='';this.classList={toggle(){},add(){},remove(){}}}
 addEventListener(k,fn){(this.listeners[k]??=[]).push(fn)}
 fire(k,event={}){for(const fn of this.listeners[k]??[])fn({preventDefault(){},stopPropagation(){},...event})}
 setPointerCapture(){} focus(){}
}
const actionButtons=['push','boost','throw'].map(action=>Object.assign(new Element(),{dataset:{action}}));
Element.prototype.querySelectorAll=function(){return actionButtons};
const nodes={};const document=new Element();document.getElementById=id=>nodes[id]??=new Element();document.body=new Element();document.hidden=false;
const window=new Element();window.__HURDLE_WS_PORT__=12345;
const messages=[];let socket;
class WebSocket {
 static OPEN=1;static CLOSED=3;
 constructor(){this.readyState=WebSocket.OPEN;socket=this}
 send(msg){messages.push(JSON.parse(msg))}
 close(){this.readyState=WebSocket.CLOSED;this.onclose?.()}
 receive(msg){this.onmessage({data:JSON.stringify(msg)})}
}
const storage={getItem(){return ''},setItem(){}};
vm.runInNewContext(readFileSync(new URL('../public/controllers/controller.js',import.meta.url),'utf8'),{document,window,WebSocket,location:{hostname:'localhost'},localStorage:storage,sessionStorage:storage,crypto:{getRandomValues(a){return a.fill(1)}},performance:{now:()=>now},setTimeout,clearTimeout,setInterval:()=>1,clearInterval:()=>{}});
nodes.name.value='Test Player';nodes.joinButton.fire('click');socket.onopen();assert.equal(messages[0].type,'join');
socket.receive({type:'joined',slot:0,name:'Test Player',athlete:'kai'});
const state=phase=>socket.receive({type:'state',phase,players:[{connected:true}]});
const actionList=()=>messages.filter(x=>x.type==='action').map(x=>x.action);
const clear=()=>{messages.length=0};
const touch=(event,x=100,y=100,id=1,extra={})=>nodes.race.fire(event,{pointerId:id,clientX:x,clientY:y,pointerType:'touch',isPrimary:true,...extra});
const tap=()=>{touch('pointerdown');advance(25);touch('pointerup')};
state('lobby');clear();tap();advance(300);assert.deepEqual(actionList(),[]);
state('playing');assert.equal(nodes.race.hidden,false);
for(const [dx,dy,expected] of [[0,-38,'jump'],[0,38,'roll'],[-38,0,'left'],[38,0,'right']]){
 clear();touch('pointerdown');touch('pointermove',100+dx,100+dy);
 assert.deepEqual(actionList(),[expected], 'first swipe sends immediately, before release');
 touch('pointermove',100+2*dx,100+2*dy);touch('pointerup',100+2*dx,100+2*dy);advance(500);assert.deepEqual(actionList(),[expected]);
}
clear();tap();advance(260);assert.deepEqual(actionList(),['push']);
clear();tap();advance(80);tap();assert.deepEqual(actionList(),['boost']);advance(500);assert.deepEqual(actionList(),['boost']);
clear();touch('pointerdown');advance(449);assert.deepEqual(actionList(),[]);advance(1);assert.deepEqual(actionList(),['throw']);touch('pointermove',180,100);touch('pointerup',180,100);advance(500);assert.deepEqual(actionList(),['throw']);
clear();touch('pointerdown');touch('pointermove',115,100);advance(500);touch('pointerup',115,100);assert.deepEqual(actionList(),[]);
clear();touch('pointerdown');touch('pointercancel');advance(500);touch('pointerup');assert.deepEqual(actionList(),[]);
clear();touch('pointerdown');touch('pointerdown',120,100,2,{isPrimary:false});touch('pointermove',200,100,2);touch('pointerup',200,100,2);touch('pointercancel');advance(500);assert.deepEqual(actionList(),[]);
clear();tap();state('playing');advance(260);assert.deepEqual(actionList(),['push'],'duplicate server state does not interrupt a gesture');
clear();tap();state('paused');assert.equal(nodes.race.hidden,true);state('playing');advance(500);assert.deepEqual(actionList(),[],'pending tap cleared on pause');
clear();touch('pointerdown');state('finished');state('playing');advance(500);assert.deepEqual(actionList(),[],'pending hold cleared on finish');
clear();tap();document.hidden=true;document.fire('visibilitychange');document.hidden=false;document.fire('visibilitychange');advance(500);assert.deepEqual(actionList(),[]);
clear();tap();socket.close();advance(300);assert.deepEqual(actionList(),[],'pending action not sent on disconnect');
// Dedicated targets emit on pointerdown (including a second finger).
state('playing'); // restore a connected fake socket after the disconnect check
advance(1000);socket.onopen();socket.receive({type:'joined',slot:0,name:'Test Player',athlete:'kai'});state('playing');
for(const button of actionButtons){
 clear();button.fire('pointerdown',{pointerId:2,pointerType:'touch',isPrimary:false});
 assert.deepEqual(actionList(),[button.dataset.action]);
 button.fire('pointerup',{pointerId:2});button.fire('click',{detail:1,pointerType:'touch'});advance(500);
 assert.deepEqual(actionList(),[button.dataset.action],'button does not also trigger tap/hold');
}
clear();touch('pointerdown');actionButtons[1].fire('pointerdown',{pointerId:2,pointerType:'touch',isPrimary:false});
 touch('pointermove',100,50);touch('pointerup',100,50);
 assert.deepEqual(actionList(),['boost','jump'],'a second finger can boost while swiping');
clear();actionButtons[0].fire('click',{detail:0,pointerType:''});assert.deepEqual(actionList(),['push']);
clear();state('paused');actionButtons[0].fire('pointerdown',{pointerId:1,pointerType:'touch'});assert.deepEqual(actionList(),[]);
const html=readFileSync(new URL('../public/controllers/index.html',import.meta.url),'utf8');
assert.deepEqual([...html.matchAll(/data-action="(push|boost|throw)"/g)].map(m=>m[1]),['push','boost','throw']);
console.log('PASS: controller WebSocket join; all seven gestures; immediate first swipe; no duplicate actions; pause, disconnect, visibility and cancellation; three independent immediate action buttons and simultaneous gestures.');
