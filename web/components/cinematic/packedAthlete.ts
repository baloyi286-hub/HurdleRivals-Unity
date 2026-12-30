import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Original GLBs contain separate primitives for each solid-colour material.
// They use the same skeleton and node transform with no individual morph or
// animation tracks. Pack the exact vertices, indices, joint weights and
// material parameters into one GPU draw; no decimation or texture baking.
export function packAthlete(scene:T.Object3D){
 const meshes:any[]=[];
 scene.traverse(o=>{if(o instanceof T.SkinnedMesh)meshes.push(o)});
 if(meshes.length<2)return;
 const first=meshes[0],parent=first.parent;
 if(!parent||!first.skeleton)return;
 for(const m of meshes){
  m.updateMatrix();
  const mat=m.material;
  if(m.parent!==parent||m.children.length||!m.matrix.equals(first.matrix)||!m.bindMatrix.equals(first.bindMatrix)||m.bindMode!==first.bindMode||
    m.skeleton.bones.length!==first.skeleton.bones.length||m.skeleton.bones.some((b,i)=>b!==first.skeleton.bones[i]||!m.skeleton.boneInverses[i].equals(first.skeleton.boneInverses[i]))||
    m.morphTargetInfluences?.length||m.geometry.morphAttributes.position?.length||
    !(mat instanceof T.MeshStandardMaterial)||mat.transparent||mat.opacity!==1||mat.map||mat.normalMap||mat.roughnessMap||mat.metalnessMap||mat.vertexColors||mat.side!==(first.material as T.MeshStandardMaterial).side)return;
 }
 const geometries:any[]=[];
 let merged:any=null;
 try{
  for(const m of meshes){
   const mat=m.material as T.MeshStandardMaterial,g=m.geometry.clone(),n=g.attributes.position.count;
   const color=new Float32Array(n*3),params=new Float32Array(n*3);
   const skin=String(mat.name).startsWith('Skin |')?1:0;
   for(let i=0;i<n;i++){const j=i*3;color[j]=mat.color.r;color[j+1]=mat.color.g;color[j+2]=mat.color.b;params[j]=mat.roughness;params[j+1]=mat.metalness;params[j+2]=skin}
   g.setAttribute('color',new T.BufferAttribute(color,3));g.setAttribute('hrSurface',new T.BufferAttribute(params,3));geometries.push(g);
  }
  merged=mergeGeometries(geometries,false);
 }finally{geometries.forEach(g=>g.dispose())}
 if(!merged)return;
 const material=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:1,metalness:1,side:(first.material as T.MeshStandardMaterial).side});
 material.name='Packed athlete materials';
 material.onBeforeCompile=shader=>{
  shader.vertexShader='attribute vec3 hrSurface; varying vec3 vHrSurface;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvHrSurface=hrSurface;');
  shader.fragmentShader='varying vec3 vHrSurface;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=vHrSurface.x;').replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=vHrSurface.y;').replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*.025*vHrSurface.z;').replace('#include <opaque_fragment>',`
    vec3 skinSun=normalize((viewMatrix*vec4(-0.22,0.30,-0.928,0.0)).xyz);
    float skinTransmission=pow(max(0.0,dot(-normal,skinSun)),2.1);
    outgoingLight+=diffuseColor.rgb*vec3(0.22,0.075,0.025)*skinTransmission*vHrSurface.z;
    #include <opaque_fragment>`);
 };
 material.customProgramCacheKey=()=>'hr-athlete-packed-pbr-v1';
 const mesh=new T.SkinnedMesh(merged,material);mesh.name='hr-packed-athlete';
 mesh.position.copy(first.position);mesh.quaternion.copy(first.quaternion);mesh.scale.copy(first.scale);
 mesh.bindMode=first.bindMode;mesh.bind(first.skeleton,first.bindMatrix);
 mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;mesh.frustumCulled=false;
 meshes.forEach(m=>parent.remove(m));parent.add(mesh);
 return {mesh,dispose(){merged?.dispose();material.dispose();mesh.skeleton.dispose()}};
}
