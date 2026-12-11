export interface PhoneButtons {left:boolean; right:boolean; jump:boolean; push:boolean; surge:boolean}
declare global {
  interface Window {
    AndroidBridge?: {getControllerState: () => string; getControllerUrl: () => string};
    HurdleControllers?: {get: (player: 1 | 2) => PhoneButtons | null};
  }
}
const empty = (): PhoneButtons => ({left:false,right:false,jump:false,push:false,surge:false});
const states: Record<number, PhoneButtons | null> = {1:null,2:null};
window.HurdleControllers = {get: (player) => states[player]};
if (window.AndroidBridge) {
  setInterval(() => {
    try {
      const all = JSON.parse(window.AndroidBridge!.getControllerState());
      for (const player of [1,2]) states[player] = all[player] ? {...empty(), ...all[player]} : null;
    } catch (error) {console.warn('Controller bridge unavailable', error);}
  }, 40);
}
