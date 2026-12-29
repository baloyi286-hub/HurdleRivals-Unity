import type {AthleteId} from '../types';

export type Outfit = {skin:string;hair:string;shirt:string;pants:string;shoes:string};
type Athlete = {name:string;file:string;fallback:'john'|'mary';outfit:Outfit};
export const ATHLETES:Record<AthleteId,Athlete>={
 john:{name:'John',file:'John.glb',fallback:'john',outfit:{skin:'#d6a279',hair:'#5b412a',shirt:'#2d3c44',pants:'#35424b',shoes:'#35484f'}},
 mary:{name:'Mary',file:'Mary.glb',fallback:'mary',outfit:{skin:'#bf8965',hair:'#2f375e',shirt:'#f87935',pants:'#812d40',shoes:'#4d567c'}},
 kai:{name:'Kai',file:'Kai.glb',fallback:'john',outfit:{skin:'#8b5439',hair:'#231b1c',shirt:'#158c8d',pants:'#1d3046',shoes:'#1c7278'}},
 nova:{name:'Nova',file:'Nova.glb',fallback:'mary',outfit:{skin:'#b67b50',hair:'#2c2029',shirt:'#7956d8',pants:'#33264d',shoes:'#6251b5'}},
 riley:{name:'Riley',file:'Riley.glb',fallback:'mary',outfit:{skin:'#edbfa0',hair:'#a64826',shirt:'#319452',pants:'#263f34',shoes:'#28643d'}},
 jules:{name:'Jules',file:'Jules.glb',fallback:'john',outfit:{skin:'#c18c60',hair:'#282938',shirt:'#dd3b43',pants:'#303141',shoes:'#a52b42'}},
 mika:{name:'Mika',file:'Mika.glb',fallback:'john',outfit:{skin:'#e3ae78',hair:'#ce9b43',shirt:'#3279ce',pants:'#283b5c',shoes:'#345a99'}},
 sam:{name:'Sam',file:'Sam.glb',fallback:'mary',outfit:{skin:'#75462e',hair:'#211820',shirt:'#e9ac2c',pants:'#463021',shoes:'#b87d1e'}},
};
export const ATHLETE_IDS=Object.keys(ATHLETES) as AthleteId[];
export function isAthleteId(v:unknown):v is AthleteId{return typeof v==='string'&&Object.prototype.hasOwnProperty.call(ATHLETES,v)}
export const athleteName=(id:AthleteId)=>ATHLETES[id].name;
export const defaultOutfit=(id:AthleteId):Outfit=>({...ATHLETES[id].outfit});
