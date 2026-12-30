import {type ReactNode,useLayoutEffect,useRef,useState} from 'react';
import {fitTVMenu} from './tvMenuGeometry';

export default function TVMenuFit({children,variant='lobby'}:{children:ReactNode;variant?:'lobby'|'career-results'}){
 const frame=useRef<HTMLDivElement>(null);
 const [size,setSize]=useState(()=>fitTVMenu(window.innerWidth,window.innerHeight));
 useLayoutEffect(()=>{
  const measure=()=>{
   const el=frame.current;if(!el||!el.clientWidth||!el.clientHeight)return;
   const next=fitTVMenu(el.clientWidth,el.clientHeight);
   setSize(prev=>prev.width===next.width&&prev.height===next.height&&prev.scale===next.scale?prev:next);
  };
  measure();window.addEventListener('resize',measure);
  // Older Android WebViews can still use the window resize listener.
  const observer=typeof ResizeObserver!=='undefined'?new ResizeObserver(measure):null;
  if(observer&&frame.current)observer.observe(frame.current);
  window.visualViewport?.addEventListener('resize',measure);
  return()=>{observer?.disconnect();window.removeEventListener('resize',measure);window.visualViewport?.removeEventListener('resize',measure);};
 },[]);
 return <div className={'hr-career hr-tv-'+variant} ref={frame}>
  <div className="hr-tv-menu-fit" style={{width:size.width,height:size.height,transform:'scale('+size.scale+')'}}>
   {children}
  </div>
 </div>;
}
