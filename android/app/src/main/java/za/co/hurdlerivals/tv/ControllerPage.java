package za.co.hurdlerivals.tv;

final class ControllerPage {
 static final String HTML = """
 <!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"/>
 <style>body{font-family:system-ui;background:#081c30;color:white;text-align:center;touch-action:none;margin:0;padding:15px}button{background:#1d81b2;border:3px solid #fff;color:white;border-radius:20px;font-weight:900;font-size:22px;min-height:75px}button:active,.active{background:#f49c24}select{font-size:22px;padding:12px}main{display:grid;grid-template-columns:1fr 1fr;gap:15px;margin-top:25px}.wide{grid-column:span 2}</style></head><body>
 <h1>HURDLE RIVALS</h1><label>Controller <select id="player"><option value="1">JOHN · PLAYER 1</option><option value="2">MARY · PLAYER 2</option></select></label><p id="status">Connected to TV</p>
 <main><button data-key="left">◀ LEFT</button><button data-key="right">RIGHT ▶</button><button data-key="jump" class="wide">JUMP</button><button data-key="push">PUSH</button><button data-key="surge">SURGE</button></main><script src="/controller.js"></script></body></html>
 """;
 static final String SCRIPT = """
 const keys={left:false,right:false,jump:false,push:false,surge:false};
 document.querySelectorAll('[data-key]').forEach(button=>{
  const key=button.dataset.key;
  const set=(v)=>{keys[key]=v;button.classList.toggle('active',v)};
  button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);set(true)});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,()=>set(false));
 });
 setInterval(()=>fetch('/input?player='+document.querySelector('#player').value,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(keys),cache:'no-store'}).then(()=>document.querySelector('#status').textContent='Connected to TV').catch(()=>document.querySelector('#status').textContent='Connection lost'),70);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)Object.keys(keys).forEach(k=>keys[k]=false)});
 """;
}
