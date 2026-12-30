import * as T from 'three';

// Original, repeatable surface microgeometry. No network downloads or licensed
// photographs: these maps are generated once, then shared by the whole venue.
export function rng(seed:number){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
export function canvasTexture(w:number,h:number,paint:(c:CanvasRenderingContext2D)=>void,color=true){
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 paint(canvas.getContext('2d')!);const t=new T.CanvasTexture(canvas);
 if(color)t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t;
}
const surfaceCache=new Map<string,T.MeshStandardMaterial>();
export function microSurface(kind:'rubber'|'turf'|'concrete'|'metal'){
 const cached=surfaceCache.get(kind);
 if(cached){const clone=cached.clone();for(const key of ['map','normalMap','roughnessMap'] as const){const t=cached[key]?.clone();if(t){t.needsUpdate=true;clone[key]=t;}}return clone;}
 const size=256,random=rng({rubber:142,turf:524,concrete:912,metal:345}[kind]);
 const heights=new Float32Array(size*size),rough=new Uint8Array(size*size);
 const base=kind==='rubber'?[161,48,39]:kind==='turf'?[74,113,48]:kind==='concrete'?[170,177,177]:[125,138,149];
 const colors=new Uint8ClampedArray(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=y*size+x,n=random(),grain=kind==='metal'?Math.sin(y*2.1)*.13+n*.14:n*.58;
  const broad=Math.sin(x*.11)*Math.cos(y*.067)*.018+Math.sin((x+y)*.17)*.012;
  heights[i]=grain+broad;
  const shade=(grain-.25)*(kind==='rubber'?32:41)+broad*80;
  for(let k=0;k<3;k++)colors[i*4+k]=base[k]+shade+(kind==='rubber'&&n>.89?12:0);
  colors[i*4+3]=255;rough[i]=Math.max(35,Math.min(255,(kind==='metal'?110:kind==='concrete'?220:kind==='rubber'?211:233)+n*31));
 }
 const make=(fn:(pixels:Uint8ClampedArray)=>void,color=false)=>{const t=canvasTexture(size,size,c=>{const image=c.createImageData(size,size);fn(image.data);c.putImageData(image,0,0);},color);t.wrapS=t.wrapT=T.RepeatWrapping;return t;};
 const map=make(p=>p.set(colors),true);
 const normalMap=make(p=>{for(let y=0;y<size;y++)for(let x=0;x<size;x++){const i=y*size+x,l=heights[y*size+(x+size-1)%size],r=heights[y*size+(x+1)%size],a=heights[((y+size-1)%size)*size+x],b=heights[((y+1)%size)*size+x];const nx=(l-r)*.68,ny=(a-b)*.68,inv=1/Math.sqrt(nx*nx+ny*ny+1);p[i*4]=(nx*inv*.5+.5)*255;p[i*4+1]=(ny*inv*.5+.5)*255;p[i*4+2]=(inv*.5+.5)*255;p[i*4+3]=255;}});
 const roughnessMap=make(p=>{for(let i=0;i<rough.length;i++){p[i*4]=p[i*4+1]=p[i*4+2]=rough[i];p[i*4+3]=255;}});
 const material=new T.MeshStandardMaterial({map,normalMap,roughnessMap,roughness:1,metalness:kind==='metal'?.66:0,normalScale:new T.Vector2(.55,.55),color:0xffffff});
 surfaceCache.set(kind,material);return material;
}
export function softContactTexture(){
 return canvasTexture(128,128,c=>{const g=c.createRadialGradient(64,64,5,64,64,64);g.addColorStop(0,'rgba(29,20,26,.62)');g.addColorStop(.35,'rgba(29,20,26,.43)');g.addColorStop(1,'rgba(29,20,26,0)');c.fillStyle=g;c.fillRect(0,0,128,128);});
}
export function signTexture(label:string,sub:string,mode:'dark'|'gold'|'white'='dark'){
 return canvasTexture(1024,256,c=>{
  const g=c.createLinearGradient(0,0,1024,256);g.addColorStop(0,mode==='gold'?'#eeb64b':mode==='white'?'#dce5e6':'#102b40');g.addColorStop(1,mode==='gold'?'#f3da94':mode==='white'?'#f9f8f2':'#071726');c.fillStyle=g;c.fillRect(0,0,1024,256);
  c.fillStyle=mode==='gold'?'#152635':mode==='white'?'#993b31':'#f6c365';c.fillRect(0,0,14,256);c.fillRect(1010,0,14,256);
  c.fillStyle=mode==='dark'?'#f9f5e8':'#162b3b';c.font='italic 900 83px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText(label,512,111,935);
  c.font='700 28px Arial';c.fillStyle=mode==='dark'?'#d6c59c':'#31495a';c.fillText(sub,512,191,935);
 });
}
export const SUN=new T.Vector3(-.22,.30,-.928).normalize();
// Floating point equirectangular radiance field. The HDR sun (values > 1)
// creates real image-based specular lighting through Three's PMREM filter.
const skyCache=new Map<boolean,Uint16Array|Uint8Array>();
export function hdrSky(hdr=true){
 const w=512,h=256,cached=skyCache.get(hdr),data=cached??(hdr?new Uint16Array(w*h*4):new Uint8Array(w*h*4));
 // Layered, continuous cloud noise in 3D avoids repeating visible tiles.
 const hash=(x:number,y:number,z:number)=>{let h=Math.imul(x,374761393)+Math.imul(y,668265263)+Math.imul(z,2246822519);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967295;};
 const noise=(x:number,y:number,z:number)=>{const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z),a=x-X,b=y-Y,c=z-Z,u=a*a*(3-2*a),v=b*b*(3-2*b),w=c*c*(3-2*c),lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
  return lerp(lerp(lerp(hash(X,Y,Z),hash(X+1,Y,Z),u),lerp(hash(X,Y+1,Z),hash(X+1,Y+1,Z),u),v),lerp(lerp(hash(X,Y,Z+1),hash(X+1,Y,Z+1),u),lerp(hash(X,Y+1,Z+1),hash(X+1,Y+1,Z+1),u),v),w);};
 if(!cached)for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const phi=(y+.5)/h*Math.PI,theta=(x+.5)/w*2*Math.PI;
  // Three's equirectUv maps v=0 to the south pole, u=.5 to +X.
  const dx=-Math.sin(phi)*Math.cos(theta),dy=-Math.cos(phi),dz=-Math.sin(phi)*Math.sin(theta);
  const horizon=Math.exp(-Math.abs(dy)*5.0),sky=Math.max(0,dy),dot=dx*SUN.x+dy*SUN.y+dz*SUN.z;
  const glow=Math.pow(Math.max(0,dot),15),disk=Math.pow(Math.max(0,dot),1600)*35;
  let r=.055+.35*horizon+.52*glow,g=.22+.30*horizon+.30*glow,b=.63+.09*horizon+.07*glow;
  if(dy>0){
   const n=5.7/(.26+sky),cx=dx*n,cz=dz*n,cy=3.25;
   const density=noise(cx,cy,cz)*.57+noise(cx*2.1,cy*2,cz*2.1)*.27+noise(cx*4.2,cy*4,cz*4.2)*.11+noise(cx*8,cy*8,cz*8)*.05;
   const c=T.MathUtils.smoothstep(density,.49,.73)*T.MathUtils.smoothstep(dy,.015,.12)*.82;
   const warm=.26+glow*.61;
   r=r*(1-c)+c*(.92+warm);g=g*(1-c)+c*(.86+warm*.58);b=b*(1-c)+c*(.80+warm*.22);
  }else{r*=.47;g*=.52;b*=.56;}
  const i=(y*w+x)*4;const encode=(v:number)=>hdr?T.DataUtils.toHalfFloat(v):Math.min(255,Math.round(v*255));data[i]=encode(r+disk);data[i+1]=encode(g+disk*.79);data[i+2]=encode(b+disk*.47);data[i+3]=encode(1);
 }
 skyCache.set(hdr,data);const t=new T.DataTexture(data,w,h,T.RGBAFormat,hdr?T.HalfFloatType:T.UnsignedByteType);t.mapping=T.EquirectangularReflectionMapping;t.minFilter=t.magFilter=T.LinearFilter;t.colorSpace=T.LinearSRGBColorSpace;t.needsUpdate=true;return t;
}

// Prepare immutable texture pixels in short idle slices while the player is
// choosing a race. No GPU context or WebGL upload is created on the menu.
export function primeCinematicAssets(){
 const tasks=[...(['rubber','turf','concrete','metal'] as const).map(kind=>()=>{const m=microSurface(kind);if(m!==surfaceCache.get(kind)){m.map?.dispose();m.normalMap?.dispose();m.roughnessMap?.dispose();m.dispose()}}),()=>hdrSky(true).dispose(),()=>hdrSky(false).dispose()];
 let cancelled=false,id=0,mode:'idle'|'timeout'='timeout';
 const next=()=>{
  if(cancelled||!tasks.length)return;
  // If the player has already started a race, its own resource setup takes
  // precedence; don't compete with rendering.
  if(document.querySelector('.hr-race')){mode='timeout';id=window.setTimeout(next,1500);return;}
  tasks.shift()?.();schedule();
 };
 const schedule=()=>{if(cancelled||!tasks.length)return;if(typeof window.requestIdleCallback==='function'){mode='idle';id=window.requestIdleCallback(next,{timeout:1200});}else{mode='timeout';id=window.setTimeout(next,80);}};
 schedule();return()=>{cancelled=true;if(mode==='idle')window.cancelIdleCallback?.(id);else clearTimeout(id);};
}
