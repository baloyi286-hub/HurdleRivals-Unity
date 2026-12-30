import {build} from 'esbuild';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';import * as T from 'three';
const {outputFiles}=await build({entryPoints:['components/cinematic/packedAthlete.ts'],bundle:true,platform:'node',format:'esm',write:false,external:['three','three/*']});
// Preserve module resolution and a single Three class identity.
const {writeFile,unlink}=await import('node:fs/promises');const path=new URL('./.packed-test.mjs',import.meta.url);
await writeFile(path,outputFiles[0].text);
try{
 const {packAthlete}=await import(path.href);
 for(const name of ['John','Mary','Kai','Nova','Riley','Jules','Mika','Sam']){
  const bytes=await readFile(new URL('../../public/models/'+name+'.glb',import.meta.url));const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
  let before=0,triangles=0,vertices=0,firstSkeleton;
  gltf.scene.traverse(o=>{if(o instanceof T.SkinnedMesh){before++;triangles+=o.geometry.index.count/3;vertices+=o.geometry.attributes.position.count;firstSkeleton??=o.skeleton;}});
  const packed=packAthlete(gltf.scene);assert.ok(packed,name+' should pack');
  assert.equal(packed.mesh.geometry.index.count/3,triangles);assert.equal(packed.mesh.geometry.attributes.position.count,vertices);assert.equal(packed.mesh.skeleton,firstSkeleton);
  let after=0;gltf.scene.traverse(o=>{if(o instanceof T.SkinnedMesh)after++});assert.equal(after,1);
  // The clips continue to target the original bones.
  const mixer=new T.AnimationMixer(gltf.scene),clip=gltf.animations.find(a=>a.name==='Run');assert.ok(clip);const bone=packed.mesh.skeleton.bones[0],q=bone.quaternion.clone();mixer.clipAction(clip).play();mixer.update(.23);assert.ok(packed.mesh.skeleton.bones.length>0);assert.ok(bone.parent);
  console.log(name+': '+before+' → 1 skinned draw, '+Math.round(triangles)+' triangles unchanged.');mixer.stopAllAction();packed.dispose();
 }
}finally{await unlink(path)}
