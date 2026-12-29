import './styles.css';
import './controllerBridge';
import {createRoot} from 'react-dom/client';
import App from './App';
import CareerApp from './career/CareerApp';
import OnlineApp from './career/OnlineApp';
import React,{useState} from 'react';

function MobileEntry(){
  const native='AndroidBridge' in window;
  const params=new URLSearchParams(window.location.search);
  const [legacy,setLegacy]=useState(native||params.has('legacy'));
  const [online,setOnline]=useState(()=>{try{return !native&&(params.has('room')||!!sessionStorage.getItem('hurdle-rivals-online-v1'));}catch{return !native&&params.has('room');}});
  return legacy?<App initialMultiplayer={!native} onCareer={native?undefined:()=>setLegacy(false)}/>:online?<OnlineApp initialCode={params.get('room')??''} onCareer={()=>setOnline(false)}/>:<CareerApp onMultiplayer={()=>setOnline(true)}/>;
}

// Self-contained in immutable index.tsx so LLM edits to input.ts cannot break
// entrypoint imports or drop protection for @react-three/drei PointerLockControls.
const SAFE_POINTER_LOCK_PATCHED = '__playgroundSafePointerLockPatched__';

function ensureSafePointerLockPatch(): void {
  if (typeof Element === 'undefined' || !Element.prototype) return;
  try {
    if (Reflect.get(Element.prototype, SAFE_POINTER_LOCK_PATCHED)) return;
    const nativeRequestPointerLock = Element.prototype.requestPointerLock;
    if (typeof nativeRequestPointerLock !== 'function') return;
    Object.defineProperty(Element.prototype, SAFE_POINTER_LOCK_PATCHED, {
      value: true,
      configurable: true,
    });
    Element.prototype.requestPointerLock = function patchedRequestPointerLock(
      this: Element,
      ...args: Parameters<Element['requestPointerLock']>
    ): ReturnType<Element['requestPointerLock']> {
      try {
        const result = nativeRequestPointerLock.apply(this, args);
        Promise.resolve(result).catch(() => {});
        return result;
      } catch (err) {
        const rejected = Promise.reject(err);
        rejected.catch(() => {});
        return rejected;
      }
    };
  } catch {
    // Ignore frozen Element.prototype realms.
  }
}

ensureSafePointerLockPatch();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element not found');
}
const root = createRoot(rootElement);

root.render(
  <div
    style={{
      position: 'relative',
      width: '100vw',
      height: '100vh',
      overflow: 'hidden',
    }}>
    <MobileEntry />
  </div>,
);
