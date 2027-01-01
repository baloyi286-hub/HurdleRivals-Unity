// WebSocket-compatible adapter using ordinary JSON HTTPS POSTs. One long
// poll receives ordered messages; a separate ordered send queue keeps
// controls responsive without waiting for the receive request.
export class HttpRaceSocket {
 readyState=0;
 onopen:(()=>void)|null=null;
 onmessage:((event:{data:string})=>void)|null=null;
 onerror:(()=>void)|null=null;
 onclose:(()=>void)|null=null;
 private id='';
 private queue:unknown[]=[];
 private sending=false;
 private controllers=new Set<AbortController>();
 constructor(private base:string){void this.open();}
 private async request(path:string,body:object,timeout=7500){
  const controller=new AbortController();this.controllers.add(controller);
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
   const response=await fetch(this.base+'/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'omit',signal:controller.signal});
   if(!response.ok)throw Error('HTTP '+response.status);
   return await response.json();
  }finally{clearTimeout(timer);this.controllers.delete(controller);}
 }
 private deliver(messages:any){
  if(!Array.isArray(messages))throw Error('Invalid response');
  for(const m of messages){if(this.readyState!==1)return;this.onmessage?.({data:JSON.stringify(m)});}
 }
 private async open(){
  try{
   const data=await this.request('open',{});
   if(typeof data.id!=='string'||!/^[a-f0-9]{48}$/.test(data.id))throw Error('Invalid connection');
   if(this.readyState!==0){this.closeRemote(data.id);return;}
   this.id=data.id;this.readyState=1;this.onopen?.();this.deliver(data.messages);void this.poll();
  }catch{this.fail();}
 }
 private async poll(){
  while(this.readyState===1){
   try{
    const packet=await this.request('poll',{id:this.id},18000);
    if(this.readyState===1)this.deliver(packet.messages);
   }catch{this.fail();return;}
  }
 }
 send(data:string){
  if(this.readyState!==1)throw Error('Not connected');
  if(this.queue.length>=48){this.fail();throw Error('Connection overloaded');}
  this.queue.push(JSON.parse(data));void this.flush();
 }
 private async flush(){
  if(this.sending||this.readyState!==1)return;
  this.sending=true;
  try{
   while(this.queue.length&&this.readyState===1){
    const messages=this.queue.splice(0,16);
    await this.request('send',{id:this.id,messages});
   }
  }catch{this.fail();}finally{this.sending=false;}
 }
 private closeRemote(id:string){
  // Best effort; the server expires abandoned HTTP connections anyway.
  void fetch(this.base+'/close',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id}),keepalive:true,credentials:'omit'}).catch(()=>{});
 }
 close(){
  if(this.readyState>=2)return;
  this.readyState=3;this.queue.length=0;
  for(const c of this.controllers)c.abort();this.controllers.clear();
  if(this.id)this.closeRemote(this.id);
 }
 private fail(){
  if(this.readyState>=2)return;
  this.close();this.onerror?.();this.onclose?.();
 }
}
