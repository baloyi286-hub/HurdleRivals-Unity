import React,{useEffect,useMemo,useRef} from 'react';
import {useFrame,useThree} from '@react-three/fiber';
import * as T from 'three';
import {splitLayout} from '../../splitLayout';
import type {RaceState} from '../../career/engine';
import {SUN} from './materials';

/**
 * The Android TV renderer owns the sole render callback for solo AND split
 * screen. Each camera renders the same scene and simulation. A single HDR
 * buffer is reused for each pane, so post processing cannot bleed into another
 * player's view and an eight-player race does not allocate eight framebuffers.
 */
export function CinematicTVRenderer({race,cameras,quality}:{race:RaceState;cameras:T.PerspectiveCamera[];quality:React.MutableRefObject<number>}){
 const {gl,scene,camera,size}=useThree(),rects=useMemo(()=>splitLayout(race.humanCount),[race.humanCount]);
 const project=useMemo(()=>new T.Vector3(),[]),velocities=useRef<number[]>([]),unsupported=useRef(false);
 const fx=useMemo(()=>{
  if(!gl.extensions.has('EXT_color_buffer_float'))return null;
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:true,stencilBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  const mat=new T.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{sceneTex:{value:target.texture},velocity:{value:0},sunUv:{value:new T.Vector2(-2,-2)},sunVisible:{value:0}},
   vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}`,
   fragmentShader:`uniform sampler2D sceneTex;uniform float velocity;uniform vec2 sunUv;uniform float sunVisible;varying vec2 vUv;
    vec3 film(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
    void main(){
     vec2 uv=vUv,delta=uv-vec2(.5,.57);float edge=smoothstep(.23,.72,length(delta*vec2(1.05,.9)));
     vec3 c=texture2D(sceneTex,uv).rgb;float amount=edge*velocity*.035;
     if(amount>.001){c=c*.55+texture2D(sceneTex,clamp(uv-delta*amount,0.,1.)).rgb*.25+texture2D(sceneTex,clamp(uv-delta*amount*2.,0.,1.)).rgb*.20;}
     float d=length((uv-sunUv)*vec2(1.,1.2));float haze=exp(-d*5.)*.12*sunVisible;
     c+=vec3(1.,.69,.37)*haze;
     if(sunVisible>.5&&d<.8){vec2 ray=sunUv-uv;float scatter=0.;
       for(int i=1;i<=3;i++){vec3 q=texture2D(sceneTex,clamp(uv+ray*float(i)*.15,0.,1.)).rgb;scatter+=max(0.,dot(q,vec3(.2126,.7152,.0722))-1.8);}
       c+=vec3(1.,.79,.48)*min(.12,scatter*.022)*exp(-d*2.);
     }
     c=film(c*.86);c=clamp((c-.5)*1.06+.5,0.,1.);float l=dot(c,vec3(.2126,.7152,.0722));
     c=mix(vec3(l),c,1.10);c*=mix(vec3(.90,.96,1.045),vec3(1.065,1.012,.935),smoothstep(.22,.82,l));c*=1.-edge*.15;
     gl_FragColor=vec4(c,1.);
     #include <colorspace_fragment>
    }`});
  const passScene=new T.Scene(),passCamera=new T.Camera(),quad=new T.Mesh(new T.PlaneGeometry(2,2),mat);quad.frustumCulled=false;passScene.add(quad);
  return {target,mat,passScene,passCamera,quad};
 },[gl]);
 useEffect(()=>()=>{if(fx){fx.target.dispose();fx.mat.dispose();fx.quad.geometry.dispose();}},[fx]);
 useFrame((_,dt)=>{
  const w=size.width,h=size.height;if(!w||!h||gl.getContext().isContextLost())return;
  const count=rects.length,ratio=gl.getPixelRatio(),venue=scene.getObjectByName('hr-cinematic-venue'),particles=scene.getObjectByName('hr-race-particles') as any;
  let post=!!fx&&quality.current>0&&!unsupported.current;
  if(post&&fx){
   // A single buffer, sized to the largest view. Narrow panes may be slightly
   // oversampled but use their own camera aspect ratio and never reallocate.
   const pw=Math.max(1,Math.ceil(Math.max(...rects.map(r=>r.width))*w*ratio)),ph=Math.max(1,Math.ceil(Math.max(...rects.map(r=>r.height))*h*ratio));
   if(fx.target.width!==pw||fx.target.height!==ph){
    fx.target.setSize(pw,ph);gl.setRenderTarget(fx.target);
    const ctx=gl.getContext();if(ctx.checkFramebufferStatus(ctx.FRAMEBUFFER)!==ctx.FRAMEBUFFER_COMPLETE){unsupported.current=true;post=false;}
    gl.setRenderTarget(null);
   }
  }else if(fx&&(fx.target.width>1||fx.target.height>1))fx.target.setSize(1,1);
  try{
   for(let i=0;i<count;i++){
    const r=rects[i],cam=i===0?camera as T.PerspectiveCamera:cameras[i-1];
    const x=Math.floor(r.x*w),y=Math.floor((1-r.y-r.height)*h),width=Math.floor((r.x+r.width)*w)-x,height=Math.floor((1-r.y)*h)-y;
    if(width<1||height<1)continue;
    const aspect=width/height;if(Math.abs(cam.aspect-aspect)>.0001){cam.aspect=aspect;cam.updateProjectionMatrix();}
    cam.updateMatrixWorld();
    // Keep nearby spectators for every player, not only player one. Render
    // distances are evaluated independently for each view of the shared world.
    if(venue)for(const o of venue.children)if(o.name==='spectators'&&o instanceof T.InstancedMesh)o.visible=quality.current>0||cam.position.distanceTo(o.boundingSphere.center)<74;
    if(particles?.material?.uniforms?.pixelRatio)particles.material.uniforms.pixelRatio.value=Math.min(1.4,(post&&fx?fx.target.height:height*ratio)/540);
    if(post&&fx){
     const runner=race.runners[i],speed=runner.boost>0?1:T.MathUtils.clamp((runner.speed-7)/17,0,.52);
     velocities.current[i]=T.MathUtils.lerp(velocities.current[i]??0,speed,Math.min(1,dt*8));fx.mat.uniforms.velocity.value=velocities.current[i];
     project.copy(cam.position).addScaledVector(SUN,150).project(cam);fx.mat.uniforms.sunUv.value.set(project.x*.5+.5,project.y*.5+.5);fx.mat.uniforms.sunVisible.value=project.z>0&&project.z<1?1:0;
     gl.setScissorTest(false);gl.setRenderTarget(fx.target);gl.render(scene,cam);gl.setRenderTarget(null);
     gl.setViewport(x,y,width,height);gl.setScissor(x,y,width,height);gl.setScissorTest(true);gl.render(fx.passScene,fx.passCamera);
    }else{
     gl.setRenderTarget(null);gl.setViewport(x,y,width,height);gl.setScissor(x,y,width,height);gl.setScissorTest(true);gl.render(scene,cam);
    }
   }
  }finally{
   gl.setRenderTarget(null);gl.setScissorTest(false);gl.setViewport(0,0,w,h);
  }
 },1);
 return null;
}
