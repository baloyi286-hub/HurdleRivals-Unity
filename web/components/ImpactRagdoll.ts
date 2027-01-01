import * as T from 'three';
import type {Impact} from '../career/racePhysics';

type Point={p:T.Vector3;last:T.Vector3;radius:number;inverseMass:number};
type Link={a:Point;b:Point;length:number;min?:boolean};
type BonePose={bone:T.Object3D;position:T.Vector3;rotation:T.Quaternion};
const NAMES=['Pelvis','Spine','Head','UpperArmL','ForearmL','HandL','UpperArmR','ForearmR','HandR','ThighL','ShinL','FootL','ThighR','ShinR','FootR'];
const JOINTS=[['Pelvis','Spine'],['Spine','Head'],['Spine','UpperArmL'],['UpperArmL','ForearmL'],['ForearmL','HandL'],['Spine','UpperArmR'],['UpperArmR','ForearmR'],['ForearmR','HandR'],['Pelvis','ThighL'],['ThighL','ShinL'],['ShinL','FootL'],['Pelvis','ThighR'],['ThighR','ShinR'],['ShinR','FootR'],['Head','Crown']];
const BRACES=[['ThighL','ThighR'],['UpperArmL','UpperArmR'],['Pelvis','UpperArmL'],['Pelvis','UpperArmR'],['Spine','ThighL'],['Spine','ThighR'],['Head','UpperArmL'],['Head','UpperArmR'],['ThighL','UpperArmL'],['ThighR','UpperArmR'],['ThighL','UpperArmR'],['ThighR','UpperArmL']];
// Inexpensive articulated position-based dynamics: gravity, inertia, limb
// length constraints, torso braces, joint flex limits and ground friction.
// Only a fallen athlete activates this solver; ordinary running uses the rig.
export class ImpactRagdoll {
 readonly bones=new Map<string,T.Object3D>();
 readonly points=new Map<string,Point>();
 readonly links:Link[]=[];
 readonly pose:BonePose[]=[];
 readonly tmp=new T.Vector3();readonly tmp2=new T.Vector3();readonly tmp3=new T.Vector3();
 readonly q=new T.Quaternion();readonly q2=new T.Quaternion();readonly q3=new T.Quaternion();
 readonly mat=new T.Matrix4();
 elapsed=0;active=false;serial=-1;
 constructor(readonly scene:T.Object3D){
  scene.traverse(o=>{if(o instanceof T.Bone){this.bones.set(o.name,o);this.pose.push({bone:o,position:o.position.clone(),rotation:o.quaternion.clone()});}});
 }
 private pointOf(b:T.Object3D,out:T.Vector3){b.getWorldPosition(out);return this.scene.worldToLocal(out);}
 private addLink(a:string,b:string,ratio=1,min=false){
  const p=this.points.get(a),q=this.points.get(b);if(p&&q)this.links.push({a:p,b:q,length:p.p.distanceTo(q.p)*ratio,min});
 }
 start(impact:Impact,elapsed:number,floor:number){
  if(!NAMES.every(n=>this.bones.has(n)))return false;
  this.scene.updateWorldMatrix(true,true);this.points.clear();this.links.length=0;this.elapsed=0;this.serial=impact.serial;this.active=true;
  for(const name of NAMES){
   const b=this.bones.get(name)!;const p=this.pointOf(b,new T.Vector3());
   const radius=name.startsWith('Foot')?.115:name.startsWith('Hand')?.055:name==='Head'?.11:name==='Pelvis'?.15:.085;
   const inverseMass=name==='Pelvis'?.38:name==='Spine'?.45:name==='Head'?.65:1;
   // Impulse from the contact acts mostly on the upper body. The feet lag
   // behind, making hurdle trips rotate forward and shoves roll sideways.
   const upper=name==='Head'||name==='Spine'||name.startsWith('Upper')||name.startsWith('Fore')||name.startsWith('Hand');
   const force=Math.min(2.5,.65+impact.force*.19);
   const lateral=-impact.side*force*(upper?1.25:.30);
   const forward=(impact.kind==='push'?force*(impact.forward??.42):force*(impact.forward??1))*(upper?1.28:name.startsWith('Foot')?-.30:.28);
   const last=p.clone().addScaledVector(new T.Vector3(lateral,upper?-.40:-.15,forward),-1/120);
   this.points.set(name,{p,last,radius,inverseMass});
  }
  const head=this.bones.get('Head')!,p=this.scene.worldToLocal(head.localToWorld(new T.Vector3(0,.30,0)));
  const h=this.points.get('Head')!;
  this.points.set('Crown',{p,last:p.clone().sub(h.p.clone().sub(h.last)),radius:.24,inverseMass:.70});
  for(const [a,b] of JOINTS)this.addLink(a,b);
  for(const [a,b] of BRACES)this.addLink(a,b);
  for(const side of ['L','R']){
   this.addLink('Thigh'+side,'Foot'+side,.46,true);
   this.addLink('UpperArm'+side,'Hand'+side,.38,true);
  }
  this.advance(Math.min(.82,elapsed),floor);return true;
 }
 advance(target:number,floor:number){
  if(!this.active)return;
  const dt=1/120;
  // Resume at an authoritative impact age after a slow frame or reconnect.
  let max=120;
  while(this.elapsed+dt<=target+1e-5&&max-->0){
   this.elapsed+=dt;
   for(const a of this.points.values()){
    const vx=(a.p.x-a.last.x)*.984,vy=(a.p.y-a.last.y)*.998,vz=(a.p.z-a.last.z)*.984;
    a.last.copy(a.p);a.p.x+=vx;a.p.y+=vy-9.81*dt*dt;a.p.z+=vz;
   }
   for(let it=0;it<7;it++){
    for(const link of this.links){
     const {a,b,length,min}=link,d=this.tmp.subVectors(b.p,a.p),len=d.length();
     if(len<1e-6||(min&&len>=length))continue;
     d.multiplyScalar((len-length)/(len*(a.inverseMass+b.inverseMass))*(min?.48:.93));
     a.p.addScaledVector(d,a.inverseMass);b.p.addScaledVector(d,-b.inverseMass);
    }
    for(const a of this.points.values()){
     if(a.p.y<floor+a.radius){
      a.p.y=floor+a.radius;const dx=a.p.x-a.last.x,dz=a.p.z-a.last.z;
      a.last.x=a.p.x-dx*.77;a.last.z=a.p.z-dz*.77;
      a.last.y=Math.min(a.p.y,a.last.y);
     }
    }
   }
  }
 }
 private worldRotation(b:T.Object3D,delta:T.Quaternion){
  // Delta in model coordinates -> actual bone-parent coordinates.
  const world=this.scene.getWorldQuaternion(this.q2);
  this.q3.copy(world).multiply(delta).multiply(world.invert());
  const parent=b.parent!.getWorldQuaternion(this.q2);
  this.q3.premultiply(parent.clone().invert()).multiply(parent);
  b.quaternion.premultiply(this.q3).normalize();b.updateWorldMatrix(true,true);
 }
 private frame(a:T.Vector3,b:T.Vector3,c:T.Vector3,d:T.Vector3,out:T.Quaternion){
  const x=new T.Vector3().subVectors(a,b).normalize(),y=new T.Vector3().subVectors(c,d).normalize(),z=new T.Vector3().crossVectors(x,y).normalize();
  if(z.lengthSq()<.01)return out.identity();
  y.crossVectors(z,x).normalize();
  return out.setFromRotationMatrix(this.mat.makeBasis(x,y,z));
 }
 private bodyFrame(bone:string,left:string,right:string,upper:string,lower:string){
  const b=this.bones.get(bone)!;
  const current=this.frame(this.pointOf(this.bones.get(left)!,new T.Vector3()),this.pointOf(this.bones.get(right)!,new T.Vector3()),this.pointOf(this.bones.get(upper)!,new T.Vector3()),this.pointOf(this.bones.get(lower)!,new T.Vector3()),new T.Quaternion());
  const desired=this.frame(this.points.get(left)!.p,this.points.get(right)!.p,this.points.get(upper)!.p,this.points.get(lower)!.p,new T.Quaternion());
  this.worldRotation(b,desired.multiply(current.invert()));
 }
 private aim(bone:string,child:string){
  const b=this.bones.get(bone)!,to=this.points.get(child)!.p,from=this.pointOf(b,this.tmp2);
  const current=child==='Crown'?this.scene.worldToLocal(b.localToWorld(this.tmp3.set(0,.30,0))):this.pointOf(this.bones.get(child)!,this.tmp3);
  current.sub(from).normalize();this.tmp.subVectors(to,from).normalize();
  if(current.lengthSq()>.1&&this.tmp.lengthSq()>.1)this.worldRotation(b,this.q.setFromUnitVectors(current,this.tmp));
 }
 apply(){
  if(!this.active)return;
  this.scene.updateWorldMatrix(true,true);
  const pelvis=this.bones.get('Pelvis')!;
  pelvis.position.copy(pelvis.parent!.worldToLocal(this.scene.localToWorld(this.tmp.copy(this.points.get('Pelvis')!.p))));
  pelvis.updateWorldMatrix(true,true);
  this.bodyFrame('Pelvis','ThighL','ThighR','Spine','Pelvis');
  this.bodyFrame('Spine','UpperArmL','UpperArmR','Head','Spine');
  this.aim('Head','Crown');
  for(const side of ['L','R']){
   this.aim('Thigh'+side,'Shin'+side);this.aim('Shin'+side,'Foot'+side);
   this.aim('UpperArm'+side,'Forearm'+side);this.aim('Forearm'+side,'Hand'+side);
  }
  for(const p of this.pose){p.position.copy(p.bone.position);p.rotation.copy(p.bone.quaternion);}
 }
 blendToAnimation(progress:number){
  if(!this.active)return;
  const f=Math.max(0,Math.min(1,progress)),w=f*f*(3-2*f);
  for(const p of this.pose){p.bone.position.lerpVectors(p.position,p.bone.position,w);p.bone.quaternion.slerpQuaternions(p.rotation,p.bone.quaternion,w);}
  if(f>=1)this.active=false;
 }
}
