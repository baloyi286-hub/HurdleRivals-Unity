package za.co.hurdlerivals.tv;

final class ControllerPage {
 static final String HTML = """
 <!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no,viewport-fit=cover"/>
 <meta name="theme-color" content="#081c30"/>
 <style>
 *{box-sizing:border-box}body{font-family:system-ui,-apple-system,sans-serif;background:radial-gradient(ellipse at top,#165b82,#081c30 65%);color:white;text-align:center;touch-action:none;margin:0;min-height:100dvh;padding:14px;user-select:none}
 h1{margin:2px 0 4px;color:#facc15;font-size:clamp(24px,6vw,38px);font-weight:1000;letter-spacing:1px;text-shadow:0 3px 0 #103047}
 .subtitle{font-size:11px;font-weight:900;letter-spacing:2px;color:#7dd3fc} .top{display:flex;align-items:center;justify-content:center;gap:10px;margin:12px auto}
 select{font-weight:900;font-size:16px;padding:10px;border:2px solid #facc15;border-radius:10px;background:#172c43;color:white}
 #status{font-size:12px;color:#86efac;font-weight:800;margin:6px}
 main{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;max-width:650px;margin:12px auto}
 button{border:3px solid rgba(255,255,255,.9);border-radius:17px;color:#081c30;font-weight:1000;font-size:clamp(16px,5vw,24px);min-height:clamp(72px,17vh,120px);box-shadow:0 6px 0 rgba(0,0,0,.35);touch-action:none}
 button:active,.active{transform:translateY(3px);box-shadow:0 2px 0 rgba(0,0,0,.35);filter:brightness(1.2)}
 [data-key=left],[data-key=right]{background:#38bdf8}
 [data-key=jump]{background:#facc15}
 [data-key=push]{background:#fb923c}
 [data-key=surge]{background:#22d3ee}
 .wide{grid-column:span 2}.hint{font-size:11px;color:#bae6fd;margin:10px}
 </style></head><body>
 <div class="subtitle">THE CHAMPIONSHIP RACE</div><h1>HURDLE RIVALS</h1>
 <div class="top"><label for="player">RUNNER</label><select id="player"><option value="1">PLAYER 1 · JOHN</option><option value="2">PLAYER 2 · MARY</option></select></div>
 <label for="name" class="subtitle">YOUR NAME</label><input id="name" maxlength="20" placeholder="Enter your name" autocomplete="off" style="width:min(90%,340px);display:block;margin:8px auto;padding:12px;background:#142c46;border:2px solid #facc15;border-radius:12px;color:white;font-size:18px;font-weight:800;text-align:center"/><p id="status">Connecting to TV...</p>
 <main><button data-key="left">◀ LEFT</button><button data-key="right">RIGHT ▶</button><button data-key="jump" class="wide">▲ JUMP</button><button data-key="push">PUSH</button><button data-key="surge">⚡ BOOST</button></main>
 <p class="hint">Keep this screen open while racing. Both phones must be on the same Wi-Fi as the TV.</p>
 <script src="/controller.js"></script></body></html>
 """;
 static final String SCRIPT = """
 const keys={left:false,right:false,jump:false,push:false,surge:false};
 const nameInput=document.querySelector('#name');
 nameInput.value=localStorage.getItem('hurdle-player-name')||'';
 nameInput.addEventListener('input',()=>localStorage.setItem('hurdle-player-name',nameInput.value));
 document.querySelectorAll('[data-key]').forEach(button=>{
  const key=button.dataset.key;
  const set=(v)=>{keys[key]=v;button.classList.toggle('active',v)};
  button.addEventListener('pointerdown',e=>{e.preventDefault();button.setPointerCapture(e.pointerId);set(true)});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(event,()=>set(false));
 });
 setInterval(()=>fetch('/input?player='+document.querySelector('#player').value,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...keys,name:nameInput.value.trim().slice(0,20)}),cache:'no-store'}).then(()=>document.querySelector('#status').textContent='Connected to TV').catch(()=>document.querySelector('#status').textContent='Connection lost'),70);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)Object.keys(keys).forEach(k=>keys[k]=false)});
 """;
}
