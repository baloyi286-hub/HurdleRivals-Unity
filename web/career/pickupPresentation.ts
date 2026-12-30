import type {Pickup} from './engine';

// Presentation only. Collection, inventory and the winning runner are decided
// by stepRace on the server. A speculative local visual is reversible.
export const PICKUP_FLIGHT_SECONDS=.32;
export type PickupVisual={owner:number|undefined;elapsed:number;visible:boolean;progress:number};
export function createPickupVisual():PickupVisual{return {owner:undefined,elapsed:0,visible:true,progress:0};}
export function updatePickupVisual(v:PickupVisual,item:Pickup,dt:number){
 const owner=item.taken?item.collector:item.predictedCollector;
 if(owner===undefined){
  v.owner=undefined;v.elapsed=0;v.progress=0;v.visible=!item.taken;
  return v;
 }
 if(v.owner!==owner){v.owner=owner;v.elapsed=0;}
 else v.elapsed=Math.min(PICKUP_FLIGHT_SECONDS,v.elapsed+Math.max(0,Math.min(dt,.1)));
 v.progress=v.elapsed/PICKUP_FLIGHT_SECONDS;
 v.visible=v.progress<1;
 return v;
}
