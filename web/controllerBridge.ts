import type {AthleteId} from './types';
export interface PhoneButtons {left:boolean; right:boolean; jump:boolean; push:boolean; surge:boolean}
export type PhonePlayer={name:string;athlete:AthleteId;connected:boolean}|null;
export type PhoneLobby={type?:string;phase:'lobby'|'playing'|'paused'|'finished';players:PhonePlayer[];activeSlots:number[];maxPlayers:number;ready:boolean;open:boolean};
declare global {
  interface Window {
    AndroidBridge?: {getControllerState:()=>string;getControllerUrl:()=>string;getControllerError?:()=>string;setRaceInputMode?:(enabled:boolean)=>void;openControllerLobby?:(open:boolean)=>boolean;setControllerPhase?:(phase:string)=>boolean;resetControllers?:()=>void;drainControllerActions?:()=>string};
    HurdleControllers?: {get:(player:1|2)=>PhoneButtons|null};
    __HURDLE_RACING__?:boolean;
  }
}
export function readPhoneLobby():PhoneLobby{
 const fallback:PhoneLobby={phase:'lobby',players:Array(8).fill(null),activeSlots:[],maxPlayers:8,ready:false,open:false};
 try{const s=JSON.parse(window.AndroidBridge?.getControllerState()||'{}');return Array.isArray(s.players)?{...fallback,...s}:fallback;}catch{return fallback;}
}
export function drainPhoneActions():Record<string,unknown[]>{
 try{return JSON.parse(window.AndroidBridge?.drainControllerActions?.()||'{}');}catch{return {};}
}
export function setTVRaceInput(active:boolean){window.__HURDLE_RACING__=active;window.AndroidBridge?.setRaceInputMode?.(active);if(active&&document.activeElement instanceof HTMLElement)document.activeElement.blur();}
