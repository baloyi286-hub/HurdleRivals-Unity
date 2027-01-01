// Real GLB skeletons, not a mock skeleton. Check extent, joint convergence,
// finite transforms and recovery blending for every athlete.
import {build} from 'esbuild';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import assert from 'node:assert/strict';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
const r=await build({entryPoints:['components/ImpactRagdoll.ts'],bundle:true,platform:'node',format:'esm',packages:'external',write:false});
const path=new URL('./.ragdoll-test-build.mjs',import.meta.url);
await writeFile(path,r.outputFiles[0].text);
try{
 const {ImpactRagdoll}=await import(path);
 for(const name of ['John','Mary','Kai','Nova','Riley','Jules','Mika','Sam']){
  const data=await readFile('public/models/'+name+'.glb'),g=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  g.scene.rotation.y=Math.PI;g.scene.scale.setScalar(1.1);
  const mixer=new T.AnimationMixer(g.scene);mixer.clipAction(g.animations.find(a=>a.name==='Run')).play();mixer.update(.22);
  const rag=new ImpactRagdoll(g.scene);
  assert.ok(rag.start({serial:1,kind:'hurdle',side:0,force:7,down:.76,recover:.64},0,0),name);
  for(let i=1;i<=90;i++){mixer.update(1/120);rag.advance(i/120,0);rag.apply();}
  assert.ok(rag.points.get('Pelvis').p.y<.5,name+' fell to ground');
  for(const [key,p] of rag.points){assert.ok(p.p.toArray().every(Number.isFinite),name+' '+key);assert.ok(p.p.y>=p.radius-.005);}
  for(const link of rag.links)if(!link.min)assert.ok(Math.abs(link.a.p.distanceTo(link.b.p)-link.length)<.07,name+' constraint');
  for(const [key,b] of rag.bones){assert.ok(b.quaternion.toArray().every(Number.isFinite),name+' bone '+key);}
  mixer.stopAllAction();mixer.clipAction(g.animations.find(a=>a.name==='Getup')).play();mixer.update(.3);
  rag.blendToAnimation(1);assert.equal(rag.active,false);
  console.log(name+': physical fall, constrained limbs, recovery blend PASS');
 }
}finally{await unlink(path);}
