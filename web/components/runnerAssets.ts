import {useEffect,useSyncExternalStore} from 'react';
import {GLTFLoader,type GLTF} from 'three/examples/jsm/loaders/GLTFLoader.js';
import type {AthleteId} from '../types';
import {ATHLETES} from '../career/athletes';

type AssetState='idle'|'loading'|'ready'|'error';
type RecordEntry={status:AssetState;asset?:GLTF;promise?:Promise<GLTF>};
const cache=new Map<AthleteId,RecordEntry>();
const listeners=new Set<()=>void>();
function notify(){for(const listener of listeners)listener();}
function subscribe(listener:()=>void){listeners.add(listener);return()=>listeners.delete(listener);}
export function runnerStatus(id:AthleteId):AssetState{return cache.get(id)?.status??'idle';}
export function getRunner(id:AthleteId):GLTF|undefined{return cache.get(id)?.asset;}
export function loadRunner(id:AthleteId):Promise<GLTF>{
 const existing=cache.get(id);
 if(existing?.asset)return Promise.resolve(existing.asset);
 if(existing?.promise)return existing.promise;
 // All eight GLBs are self-contained and cached once per page session.
 const url=new URL('models/'+ATHLETES[id].file,document.baseURI);
 const controller=new AbortController();
 const timeout=window.setTimeout(()=>controller.abort(),30000);
 const promise=(async()=>{
  const response=await fetch(url.href,{signal:controller.signal});
  if(!response.ok)throw new Error('Model download returned '+response.status);
  const bytes=await response.arrayBuffer();
  const loader=new GLTFLoader() as unknown as {parseAsync(data:ArrayBuffer,path:string):Promise<GLTF>};
  const gltf=await loader.parseAsync(bytes,new URL('.',url).href);
  if(!gltf.scene||!gltf.animations.some(clip=>clip.name==='Run'))throw new Error('Animated model is incomplete');
  return gltf;
 })().then(asset=>{
  cache.set(id,{status:'ready',asset});notify();
  console.info('[HurdleRivals] Rigged athlete ready:',id,asset.animations.map(a=>a.name).join(', '));
  return asset;
 }).catch(error=>{
  cache.set(id,{status:'error'});notify();
  console.warn('[HurdleRivals] Could not load rigged athlete:',id,error);
  throw error;
 }).finally(()=>clearTimeout(timeout));
 cache.set(id,{status:'loading',promise});notify();
 return promise;
}
export function prefetchRunner(id:AthleteId){if(runnerStatus(id)==='idle')void loadRunner(id).catch(()=>{});}
export function prefetchRunners(ids:readonly AthleteId[]){ids.forEach(prefetchRunner);}
export function useRunnerAssets(ids:readonly AthleteId[]){
 const key=ids.join(',');
 const snapshot=()=>ids.map(runnerStatus).join(',');
 // Synchronous cache read: a previously loaded model is visible on the very
 // first render, including when changing characters or remounting the canvas.
 const value=useSyncExternalStore(subscribe,snapshot,snapshot);
 useEffect(()=>{prefetchRunners(ids);},[key]);
 const states=value.split(',') as AssetState[];
 const readyCount=states.filter(s=>s==='ready').length;
 return {ready:readyCount===ids.length,readyCount,failed:states.includes('error'),
  retry:()=>{ids.forEach(id=>{if(runnerStatus(id)==='error')void loadRunner(id).catch(()=>{});else prefetchRunner(id);})}};
}
