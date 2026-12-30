import React,{useEffect,useMemo} from 'react';
import {useFrame} from '@react-three/fiber';
import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {createTrackSample,sampleTrack,TRACK_TOTAL_LAP,TRACK_HALF_WIDTH,LANE_CENTERS} from '../../trackMath';
import {microSurface,rng,signTexture,canvasTexture} from './materials';

const LAP=TRACK_TOTAL_LAP, H=TRACK_HALF_WIDTH;
const p=createTrackSample();
function ribbon(a:number,b:number,ya:number,yb:number,from=0,to=LAP,spacing=2,tile=3){
 const n=Math.ceil((to-from)/spacing),pos:number[]=[],uv:number[]=[],idx:number[]=[];
 for(let i=0;i<=n;i++){const s=from+(to-from)*i/n;for(const [lat,y] of [[a,ya],[b,yb]]){sampleTrack(s,lat,p);pos.push(p.x,y,p.z);uv.push(s/tile,lat/tile);}}
 for(let i=0;i<n;i++){const j=i*2;idx.push(j,j+1,j+2,j+1,j+3,j+2);}
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);geo.computeVertexNormals();return geo;
}
type Placement={s:number,l:number,y:number,w:number,h:number,d:number,color?:string|number,rot?:number;tilt?:number};
const solidMats=new WeakMap<T.Material,T.Material>();
function solidMaterial(mat:T.Material){if(mat.side!==T.DoubleSide||mat.transparent)return mat;let solid=solidMats.get(mat);if(!solid){solid=mat.clone();solid.side=T.FrontSide;solidMats.set(mat,solid);}return solid;}
function batch(geo:any,mat:T.Material,items:Placement[],shadow=false){
 const mesh=new T.InstancedMesh(geo,geo.type==='BoxGeometry'||geo.type==='SphereGeometry'?solidMaterial(mat):mat,items.length),o=new T.Object3D(),c=new T.Color(),t=createTrackSample();
 items.forEach((v,i)=>{sampleTrack(v.s,v.l,t);o.position.set(t.x,v.y,t.z);o.rotation.set(0,t.rotY+(v.rot||0),0);o.rotateZ(v.tilt??0);o.scale.set(v.w,v.h,v.d);o.updateMatrix();mesh.setMatrixAt(i,o.matrix);if(v.color!==undefined)mesh.setColorAt(i,c.set(v.color));});mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();mesh.receiveShadow=true;mesh.castShadow=shadow;return mesh;
}
const standard=(color:string|number,roughness=.82,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness,side:T.DoubleSide});
function addRibbon(root:T.Group,mat:T.Material,...args:Parameters<typeof ribbon>){const m=new T.Mesh(ribbon(...args),mat);m.receiveShadow=true;root.add(m);return m;}
function box(root:T.Group,mat:T.Material,s:number,l:number,y:number,w:number,h:number,d:number,rot=0){
 const t=createTrackSample();sampleTrack(s,l,t);const m=new T.Mesh(new T.BoxGeometry(w,h,d),solidMaterial(mat));m.position.set(t.x,y,t.z);m.rotation.y=t.rotY+rot;m.receiveShadow=true;root.add(m);return m;
}
const panelMaterials=new WeakMap<T.Texture,T.MeshStandardMaterial>();
function panel(root:T.Group,tex:T.Texture,s:number,l:number,y:number,w:number,h:number){
 // Backboard parallel to the track, facing the athletes.
 let mat=panelMaterials.get(tex);if(!mat){mat=new T.MeshStandardMaterial({map:tex,roughness:.48,metalness:.10,emissiveMap:tex,emissive:0x263342,emissiveIntensity:.23,side:T.DoubleSide});panelMaterials.set(tex,mat);}
 const m=new T.Mesh(new T.PlaneGeometry(w,h),mat);
 sampleTrack(s,l,p);m.position.set(p.x,y,p.z);m.rotation.y=p.rotY-Math.PI/2;root.add(m);return m;
}
function infield(root:T.Group,mat:T.Material){
 const shape=new T.Shape(),s=createTrackSample();
 for(let i=0;i<=220;i++){sampleTrack(i/220*LAP,-H-.68,s);if(i===0)shape.moveTo(s.x,-s.z);else shape.lineTo(s.x,-s.z);}shape.closePath();
 const geo=new T.ShapeGeometry(shape);geo.rotateX(-Math.PI/2);const a=geo.attributes.position;const uv=geo.attributes.uv;for(let i=0;i<a.count;i++)uv.setXY(i,a.getX(i)/5,a.getZ(i)/5);
 const mesh=new T.Mesh(geo,mat);mesh.position.y=-.025;mesh.receiveShadow=true;root.add(mesh);
}
function makeVenue(distance:number,level:number,compact:boolean){
 const root=new T.Group(),random=rng(46543);root.name='hr-cinematic-venue';
 const rubber=microSurface('rubber');rubber.side=T.DoubleSide;
 const turf=microSurface('turf');turf.side=T.DoubleSide;
 const concrete=microSurface('concrete');concrete.side=T.DoubleSide;
 const metal=microSurface('metal');metal.side=T.DoubleSide;
 const white=standard('#f3eee1',.92),navy=standard('#182f40',.64,.12),steel=standard('#637485',.42,.68),shade=standard('#354757',.94),bronze=standard('#d3a65c',.36,.7);
 const seat=standard('#ffffff',.73),crowd=standard('#ffffff',.83),skin=standard('#ffffff',.66);
 addRibbon(root,rubber,-H,H,0,0,0,LAP,1.5,3);
 infield(root,turf);
 // Alternate mowing bands following the oval; subtle natural variation.
 const turfStripe=turf.clone();turfStripe.color.set('#d6e1c9');
 for(let k=0;k<7;k++)addRibbon(root,turfStripe,-H-.7-k*5.2-2.5,-H-.7-k*5.2,-.013,-.013,0,LAP,3,5);
 // Infield athletic warm-up markings, intentionally subdued against the turf.
 const fieldPaint=standard('#c4d3b2',.95);
 addRibbon(root,fieldPaint,-H-1.27,-H-1.20,-.006,-.006,0,LAP,2.4);
 addRibbon(root,concrete,-H-.64,-H,-.01,0);
 addRibbon(root,concrete,H,H+2.6,0,.015);
 addRibbon(root,navy,H+2.4,H+2.8,.02,.02);
 for(let i=0;i<=4;i++){const lat=-H+i*2.4;addRibbon(root,white,lat-.048,lat+.048,.012,.012,0,LAP,1.5);}
 // Recessed curb, grating, lane measurement ticks and genuine graphic decals.
 const kerb:Placement[]=[],ticks:Placement[]=[];
 for(let s=0;s<LAP;s+=1.35)kerb.push({s,l:-H-.24,y:.034,w:.38,h:.07,d:1.29,color:Math.floor(s/1.35)%2?'#e3ddd0':'#93352e'});
 for(let s=10;s<LAP;s+=10)for(const l of [-H+.13,H-.13])ticks.push({s,l,y:.017,w:.22,h:.012,d:.07});
 root.add(batch(new T.BoxGeometry(1,1,1),standard('#ffffff'),kerb),batch(new T.BoxGeometry(1,1,1),white,ticks));
 const seats:Placement[]=[],backs:Placement[]=[],people:Placement[]=[],heads:Placement[]=[],stair:Placement[]=[],rails:Placement[]=[],beams:Placement[]=[],columns:Placement[]=[],lamps:Placement[]=[];
 const colors=['#286273','#2f6d80','#2d4d65','#213d56','#c69e62','#4a6f83'],shirts=['#d6c8ac','#b16c48','#1d4961','#445c6d','#ddbd7d','#587565','#a34b40','#e9dfd0','#546c97'],skins=['#e1b48d','#b67b52','#704a36','#8e583d','#d6a07d'];
 // Twenty-four architectural bays, with stairs, actual seat backs, and
 // spectators seated in small groups rather than floating above the concourse.
 const sections=24;
 for(let b=0;b<sections;b++){
  const start=b*LAP/sections,end=(b+1)*LAP/sections;
  const gap=1.1,lo=start+gap,hi=end-gap;
  for(let row=0;row<11;row++){
   const l=H+3.35+row*.89,y=.58+row*.55+(row>=6?.75:0);
   addRibbon(root,concrete,l-.46,l+.45,y,y,lo,hi,2.6,4);
   addRibbon(root,shade,l+.45,l+.45,y,y+.55,lo,hi,3);
   // Open aisle marking and continuous tread nosing.
   addRibbon(root,navy,l-.46,l-.37,y+.012,y+.012,lo,hi,3);
   for(let s=lo+.33;s<hi-.27;s+=.78){
    const color=colors[(Math.floor(row/3)+b*2)%colors.length];
    seats.push({s,l,y:y+.16,w:.48,h:.13,d:.56,color});backs.push({s,l:l+.20,y:y+.40,w:.12,h:.46,d:.56,color});
    if(random()<(compact?.30:.43)){const shirt=shirts[Math.floor(random()*shirts.length)],head=skins[Math.floor(random()*skins.length)];people.push({s,l:l-.03,y:y+.43,w:.37+random()*.07,h:.45,d:.32,color:shirt});heads.push({s,l:l-.04,y:y+.79,w:.23,h:.26,d:.23,color:head});}
   }
   stair.push({s:start,l,y:y-.025,w:.92,h:.11,d:2.12});
   if(row%2===0){rails.push({s:start+1.03,l,y:y+.63,w:.045,h:1.20,d:.045});if(row<10)rails.push({s:start+1.03,l:l+.78,y:y+1.55,w:1.76,h:.055,d:.055,tilt:row===4?.60:.53});}
  }
  // A mezzanine and a taller rear concrete envelope.
  const rear=H+13.5;addRibbon(root,concrete,rear-1.2,rear+3.3,7,7,start,end,3);addRibbon(root,navy,rear+3.2,rear+3.2,6.8,12.8,start,end,3);
  addRibbon(root,steel,rear-.8,rear+2.65,8.2,8.2,start,end,3);
  // Individual cantilevered canopy roofs, open over the track and infield.
  addRibbon(root,metal,H+4.1,H+18.2,11.8,14.5,start,end,2.2,4);
  addRibbon(root,navy,H+3.98,H+4.19,11.65,11.85,start,end,2.2);
  addRibbon(root,bronze,H+4.0,H+4.12,11.87,11.96,start,end,2.2);
  columns.push({s:start,l:H+17.4,y:7,w:.45,h:14,d:.48});
  beams.push({s:start,l:H+11.1,y:12.88,w:14.2,h:.25,d:.42,tilt:.189});
  for(let i=0;i<3;i++)lamps.push({s:lo+(hi-lo)*(i+.5)/3,l:H+4.64,y:11.73,w:.28,h:.08,d:.84});
 }
 for(let sector=0;sector<8;sector++){
  const filter=(v:Placement)=>Math.floor(v.s/LAP*8)===sector;
  root.add(batch(new T.BoxGeometry(1,1,1),seat,[...seats.filter(filter),...backs.filter(filter)]));
  const bodies=batch(new T.SphereGeometry(.5,6,4),crowd,people.filter(filter)),faces=batch(new T.SphereGeometry(.5,6,4),skin,heads.filter(filter));
  bodies.name=faces.name='spectators';root.add(bodies,faces);
 }
 root.add(batch(new T.BoxGeometry(1,1,1),concrete,stair),batch(new T.BoxGeometry(1,1,1),steel,rails),batch(new T.BoxGeometry(1,1,1),steel,beams),batch(new T.BoxGeometry(1,1,1),navy,columns));
 const lightMat=standard('#f7dfb2',.2);lightMat.emissive.set('#ffdb96');lightMat.emissiveIntensity=1.6;root.add(batch(new T.BoxGeometry(1,1,1),lightMat,lamps));
 // Prebaked penumbra at the foot of the stands. It is geometry-aligned,
 // not a dark blanket over the entire track.
 const occlusion=canvasTexture(4,128,c=>{const g=c.createLinearGradient(0,0,0,128);g.addColorStop(0,'rgba(16,25,38,0)');g.addColorStop(.6,'rgba(16,25,38,.13)');g.addColorStop(1,'rgba(16,25,38,.48)');c.fillStyle=g;c.fillRect(0,0,4,128);});
 const aoGeo=ribbon(H+.12,H+2.75,.022,.022,0,LAP,2.2,1);
 const auv=aoGeo.attributes.uv;for(let j=0;j<auv.count;j++)auv.setXY(j,.5,j%2?0:1);
 const ambientOcclusion=new T.Mesh(aoGeo,new T.MeshBasicMaterial({map:occlusion,transparent:true,depthWrite:false,side:T.DoubleSide}));root.add(ambientOcclusion);
 // Recessed access tunnels and brushed-metal suite windows behind the stands.
 const tunnelDark=standard('#101b24',.85),glass=standard('#42758e',.20,.59);
 const suites:Placement[]=[],frames:Placement[]=[],entry:Placement[]=[];
 for(let k=0;k<sections;k++){
  const s=(k+.5)*LAP/sections;
  entry.push({s,l:H+7.4,y:2.7,w:.66,h:2.3,d:2.45});
  for(let j=-3;j<=3;j++){
    suites.push({s:s+j*1.8,l:H+16.72,y:9.17,w:.08,h:1.23,d:1.60});
    frames.push({s:s+j*1.8-.85,l:H+16.64,y:9.17,w:.14,h:1.42,d:.07});
  }
 }
 root.add(batch(new T.BoxGeometry(1,1,1),tunnelDark,entry),batch(new T.BoxGeometry(1,1,1),glass,suites),batch(new T.BoxGeometry(1,1,1),steel,frames));
 // High contrast fascia marquees provide a recognizable stadium identity.
 const fascia=signTexture('RIVALS ARENA','WORLD ATHLETICS CIRCUIT','dark');
 for(const s of [23,105,190,270,353])panel(root,fascia,s,H+4.0,11.4,9.5,.53);
 // Cloth pennants flutter along the venue's mezzanine in a shared vertex
 // shader. Original pennant graphics alternate warm gold and deep teal.
 const pole:Placement[]=[],flagPlacements:Placement[]=[];
 const flagTex=canvasTexture(256,192,c=>{c.fillStyle='#1b4358';c.fillRect(0,0,256,192);c.fillStyle='#e1b45c';c.fillRect(0,0,256,16);c.fillRect(0,176,256,16);c.fillStyle='#f3e9cf';c.font='italic 900 77px Arial';c.textAlign='center';c.textBaseline='middle';c.fillText('HR',128,97);});
 const flagMat=new T.MeshStandardMaterial({map:flagTex,side:T.DoubleSide,roughness:.93});
 const wind={value:0};flagMat.userData.wind=wind;
 flagMat.onBeforeCompile=(shader:any)=>{shader.uniforms.wind=wind;shader.vertexShader='uniform float wind;\n'+shader.vertexShader;shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
   float edge=position.x+0.5;transformed.z+=sin(wind*3.6+position.x*8.0+position.y*2.0)*edge*.16;transformed.y+=sin(wind*2.8+position.x*4.0)*edge*.035;`);};flagMat.customProgramCacheKey=()=>'hr-cloth-wind-v1';
 for(let s=12;s<LAP;s+=LAP/18){pole.push({s,l:H+10.8,y:8.2,w:.075,h:2.85,d:.075});flagPlacements.push({s:s+.64,l:H+10.71,y:9.15,w:1.25,h:.92,d:1,rot:-Math.PI/2});}
 root.add(batch(new T.BoxGeometry(1,1,1),steel,pole));
 const pennants=batch(new T.PlaneGeometry(1,1,9,3),flagMat,flagPlacements);pennants.name='pennants';root.add(pennants);
 // Continuous dark pit-wall base and separate LED-style advertising panels.
 addRibbon(root,navy,H+2.83,H+2.83,.02,1.25,0,LAP,2);
 addRibbon(root,steel,H+2.79,H+2.93,1.24,1.24,0,LAP,2);
 const signs=[signTexture('HURDLE RIVALS','GRAND CIRCUIT'),signTexture('CHASE YOUR BEST','RIVALS ATHLETICS','gold'),signTexture('RIVALS ATHLETICS','THE FINISH IS YOURS','white'),signTexture('RUN THE CIRCUIT','HURDLE RIVALS')];
 for(let s=3;s<LAP;s+=5.6)panel(root,signs[Math.floor(s/5.6)%signs.length],s,H+2.80,.62,5.35,1.05);
 // Wide finish structure: brushed alloy framing, inset illuminated nameplate and
 // clear height above all jump paths. Exact race distance, no collision changes.
 const gateTex=signTexture('FINISH','HURDLE RIVALS  •  LEVEL '+level,'dark');
 for(const lat of [-H-.53,H+.53]){
  box(root,navy,distance,lat,1.91,.43,3.82,.48);
  box(root,bronze,distance,lat,1.84,.17,3.15,.5);
  box(root,concrete,distance,lat,.11,.77,.22,.82);
 }
 box(root,navy,distance,0,3.97,H*2+1.5,.73,.62);
 const sign=new T.Mesh(new T.PlaneGeometry(H*2+.65,.60),new T.MeshStandardMaterial({map:gateTex,emissiveMap:gateTex,emissive:0xffffff,emissiveIntensity:.3,side:T.DoubleSide,roughness:.6}));sampleTrack(distance,0,p);sign.position.set(p.x-p.tx*.32,3.99,p.z-p.tz*.32);sign.rotation.y=p.rotY;root.add(sign);
 for(const s of [0,distance])addRibbon(root,white,-H,H,.021,.021,s-.10,s+.10,.1);
 // Actual painted lane numbers, not screen overlays.
 const numberMap=canvasTexture(512,128,c=>{c.clearRect(0,0,512,128);c.fillStyle='#f4ede1';c.font='bold 96px Arial';c.textBaseline='middle';c.textAlign='center';for(let i=0;i<4;i++)c.fillText(String(i+1),64+i*128,66);});
 const numGeo=new T.PlaneGeometry(H*2,.92),num=new T.Mesh(numGeo,new T.MeshBasicMaterial({map:numberMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));sampleTrack(-1.25,0,p);num.position.set(p.x,.023,p.z);num.rotation.set(-Math.PI/2,0,0);root.add(num);
 // Starting blocks with two independent foot plates per lane.
 for(const l of LANE_CENTERS){box(root,steel,-.72,l,.055,.16,.11,1.03);for(const side of [-1,1]){const m=box(root,navy,-.80+side*.15,l+side*.13,.13,.24,.24,.39);m.rotateX(-.32);}}
 // Stadium light towers behind the roof at the four corners.
 for(const s of [17,112,230,350]){
  const lat=H+20;
  box(root,steel,s,lat,12.4,.52,24.8,.52);box(root,navy,s,lat,24.4,1.35,2.7,4.5);
  for(let j=0;j<3;j++)for(let k=0;k<4;k++)box(root,lightMat,s+(k-1.5)*.94,lat-.72,23.54+j*.82,.12,.60,.68);
 }
 // Infield scoreboard with weathered metal stanchions and a reflective screen.
 const boardS=48,boardL=-H-9.8;
 for(const delta of [-3.05,3.05])box(root,steel,boardS+delta,boardL,2.1,.37,4.2,.37);
 box(root,navy,boardS,boardL,4.7,.68,2.95,7.25);panel(root,signTexture('RIVALS ARENA',distance+' M   /   LEVEL '+level),boardS,boardL+.35,4.7,6.85,2.47);
 // Landmark display above the turn: physical metal casing, inset glass
 // surface and custom type, sized to read from a chase camera.
 const jS=108,jL=H+12.1;
 box(root,navy,jS,jL,10.0,.75,3.0,10.7);
 box(root,bronze,jS,jL-.41,8.49,.13,.09,10.75);
 panel(root,signTexture('GRAND CIRCUIT','HURDLE RIVALS   •   RACE DAY','dark'),jS,jL-.42,10.0,10.0,2.70);
 // Exterior slab keeps the horizon grounded between venue features.
 const outer=new T.Mesh(new T.PlaneGeometry(410,410),standard('#65776b'));outer.rotateX(-Math.PI/2);outer.position.y=-.15;outer.receiveShadow=true;root.add(outer);
 // Merge static architecture by material. Keep the actual geometry, but avoid
 // hundreds of tiny draw calls on mobile WebGL; instance batches remain separate.
 const sets=new Map<string,T.Mesh[]>();
 for(const child of [...root.children])if(child instanceof T.Mesh&&!(child instanceof T.InstancedMesh)&&!Array.isArray(child.material)){
  // Indexed merging retains shared vertices and the original low draw count.
  // The dense instanced seating/crowd geometry is already sector-culled.
  const key=child.material.uuid+'|'+!!child.geometry.index+'|'+child.receiveShadow;
  if(!sets.has(key))sets.set(key,[]);sets.get(key)!.push(child);
 }
 for(const list of sets.values()){if(list.length<2)continue;const geos=list.map(m=>{m.updateMatrix();const g=m.geometry.clone();g.applyMatrix4(m.matrix);return g;});const merged=mergeGeometries(geos);geos.forEach(g=>g.dispose());if(!merged)continue;list.forEach(m=>{root.remove(m);m.geometry.dispose();});const mesh=new T.Mesh(merged,list[0].material);mesh.receiveShadow=list[0].receiveShadow;root.add(mesh);}
 // All architecture is fixed for the race; avoid recalculating transforms
 // on the CPU every time a split-screen camera draws the same venue.
 root.updateMatrixWorld(true);root.traverse(o=>{o.matrixAutoUpdate=false;o.matrixWorldAutoUpdate=false;if(o instanceof T.Mesh&&!o.geometry.boundingSphere)o.geometry.computeBoundingSphere()});
 return root;
}
function dispose(root:T.Group){const mats=new Set<T.Material>(),geos=new Set<any>(),tex=new Set<T.Texture>();root.traverse(o=>{if(o instanceof T.Mesh){geos.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])mats.add(m);if(o instanceof T.InstancedMesh)o.dispose();}});mats.forEach(m=>{for(const v of Object.values(m))if(v instanceof T.Texture)tex.add(v);m.dispose();});geos.forEach(g=>g.dispose());tex.forEach(t=>t.dispose());}
// Keep exactly one prepared CPU venue for a rematch. Disposal still releases
// context-local GPU buffers and textures; the CPU geometry can be reuploaded.
let lastVenue:{key:string;root:T.Group}|undefined;
function acquireVenue(distance:number,level:number,compact:boolean){const key=distance+'|'+level+'|'+compact;if(lastVenue?.key===key&&!lastVenue.root.parent)return lastVenue.root;const root=makeVenue(distance,level,compact);lastVenue={key,root};return root;}
export function CinematicStadium({raceLength,level,compact}:{raceLength:number;level:number;compact:boolean}){
 const stadium=useMemo(()=>acquireVenue(raceLength,level,compact),[raceLength,level,compact]);
 useEffect(()=>()=>dispose(stadium),[stadium]);
 const pennants=useMemo(()=>stadium.getObjectByName('pennants') as any,[stadium]);
 useFrame(({clock})=>{if(pennants)pennants.material.userData.wind.value=clock.elapsedTime;});
 return <primitive object={stadium} dispose={null}/>;
}
