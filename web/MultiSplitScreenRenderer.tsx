import {useFrame,useThree} from '@react-three/fiber';
import * as THREE from 'three';
import {splitLayout} from './splitLayout';

/** One scene, one simulation, one WebGL context; one camera per phone. */
export function MultiSplitScreenRenderer({cameras,count}:{cameras:THREE.PerspectiveCamera[];count:number}){
 const {gl,scene,camera,size}=useThree();
 useFrame(()=>{
  const w=size.width,h=size.height;if(!w||!h)return;
  const rects=splitLayout(count);
  gl.setScissorTest(true);
  for(let i=0;i<count;i++){
   const r=rects[i],cam=i===0?camera as THREE.PerspectiveCamera:cameras[i-1];
   const x=Math.floor(r.x*w),y=Math.floor((1-r.y-r.height)*h);
   const width=Math.floor((r.x+r.width)*w)-x,height=Math.floor((1-r.y)*h)-y;
   cam.aspect=width/Math.max(1,height);cam.updateProjectionMatrix();
   gl.setViewport(x,y,width,height);gl.setScissor(x,y,width,height);gl.clear(true,true,true);gl.render(scene,cam);
  }
  gl.setScissorTest(false);gl.setViewport(0,0,w,h);
 },1);
 return null;
}
