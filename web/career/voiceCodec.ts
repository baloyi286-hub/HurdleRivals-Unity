// G.711 mu-law decode for the WebSocket audio relay.
export function decodeVoice(encoded:string):Float32Array {
 const data=atob(encoded),out=new Float32Array(data.length);
 for(let i=0;i<data.length;i++){
  const u=(~data.charCodeAt(i))&255, magnitude=((((u&15)<<3)+132)<<((u>>4)&7))-132;
  out[i]=(u&128?-magnitude:magnitude)/32768;
 }
 return out;
}
export function encodeVoice(frame:Uint8Array){let data='';for(let i=0;i<frame.length;i++)data+=String.fromCharCode(frame[i]);return btoa(data);}
