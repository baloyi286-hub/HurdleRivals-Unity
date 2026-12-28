import {useEffect} from 'react';

// Remote-friendly spatial navigation shared by every TV career/lobby screen.
// Do not intercept racing controls; the native Activity forwards those keys.
export function useTVFocus(){
 useEffect(()=>{
  if(!window.AndroidBridge)return;
  document.body.classList.add('hr-tv');
  const candidates=()=>{
   const modal=document.querySelector('[role="dialog"]');
   return Array.from((modal||document).querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')).filter(e=>{
    const r=e.getBoundingClientRect(),st=getComputedStyle(e);
    return r.width>0&&r.height>0&&st.visibility==='visible'&&st.display!=='none'&&!e.closest('[inert]');
   });
  };
  const focus=(el:HTMLElement|undefined)=>{if(!el)return;el.focus({preventScroll:true});el.scrollIntoView({block:'nearest',inline:'nearest'});};
  const first=()=>{if(window.__HURDLE_RACING__)return;const list=candidates();if(list.includes(document.activeElement as HTMLElement))return;focus(list.find(b=>b.hasAttribute('data-tv-default'))||list.find(b=>b.classList.contains('hr-race-start'))||list[0]);};
  const timer=window.setInterval(first,180);
  const handler=(e:KeyboardEvent)=>{
   if(window.__HURDLE_RACING__)return;
   const keys=['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','NumpadEnter',' '];if(!keys.includes(e.key))return;
   const list=candidates();if(!list.length)return;
   const current=document.activeElement as HTMLElement;
   if(current instanceof HTMLInputElement){
    if(['ArrowLeft','ArrowRight',' '].includes(e.key))return;
    if(['Enter','NumpadEnter'].includes(e.key)){e.preventDefault();current.blur();return;}
   }
   if(current instanceof HTMLSelectElement&&['ArrowUp','ArrowDown','Enter','NumpadEnter',' '].includes(e.key))return;
   e.preventDefault();e.stopImmediatePropagation();
   if(['Enter','NumpadEnter',' '].includes(e.key)){
    if(e.repeat)return;
    if(current instanceof HTMLButtonElement&&list.includes(current))current.click();else first();
    return;
   }
   if(!list.includes(current)){first();return;}
   const a=current.getBoundingClientRect(),x=a.left+a.width/2,y=a.top+a.height/2,h=e.key==='ArrowLeft'||e.key==='ArrowRight',sign=e.key==='ArrowLeft'||e.key==='ArrowUp'?-1:1;
   const next=list.filter(b=>b!==current).map(b=>{const r=b.getBoundingClientRect(),dx=r.left+r.width/2-x,dy=r.top+r.height/2-y,primary=(h?dx:dy)*sign,side=Math.abs(h?dy:dx);return {b,primary,score:primary+side*2};}).filter(q=>q.primary>3).sort((a,b)=>a.score-b.score)[0];
   if(next)focus(next.b);
  };
  window.addEventListener('keydown',handler,true);first();
  return()=>{clearInterval(timer);window.removeEventListener('keydown',handler,true);document.body.classList.remove('hr-tv');};
 },[]);
}
