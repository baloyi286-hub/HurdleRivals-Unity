import {build} from 'esbuild';
import {readFile,writeFile,unlink} from 'node:fs/promises';
import assert from 'node:assert/strict';
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
const r=await build({entryPoints:['components/TwoHandShove.ts'],bundle:true,platform:'node',format:'esm',packages:'external',write:false});
const path=new URL('./.shove-test-build.mjs',import.meta.url);await writeFile(path,r.outputFiles[0].text);
try{
 const {TwoHandShove}=await import(path);
 for(const name of ['John','Mary','Kai','Nova','Riley','Jules','Mika','Sam']){
  const data=await readFile('public/models/'+name+'.glb'),g=await new GLTFLoader().parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength),'');
  g.scene.rotation.y=Math.PI;g.scene.scale.setScalar(1.1);
  const bones=new Map();g.scene.traverse(o=>{if(o.isBone)bones.set(o.name,o);});
  const m=new T.AnimationMixer(g.scene);m.clipAction(g.animations.find(a=>a.name==='Run')).play();
  const shove=new TwoHandShove(g.scene,bones);
  for(const dir of [0,-1,1]){
   m.update(.09);shove.apply(dir,.135);
   for(const side of ['L','R']){
    const hand=bones.get('Hand'+side).getWorldPosition(new T.Vector3()),shoulder=bones.get('UpperArm'+side).getWorldPosition(new T.Vector3());
    const rel=g.scene.worldToLocal(hand).sub(g.scene.worldToLocal(shoulder));
    assert.ok(dir===0?rel.z>.29:rel.x*-dir>.25,name+' both arms reach toward target '+dir+' '+side+' '+rel.toArray());
    assert.ok(rel.length()>.30&&rel.length()<.425,name+' anatomically constrained reach');
   }
  }
  console.log(name+': two palms reach forward, left and right without stretching bones');
 }
}finally{await unlink(path);}
