import * as T from 'three';
import {SHOVE_DURATION} from '../career/engine';

// Analytic two-bone inverse kinematics. The athlete's existing running legs,
// torso and head continue animating; both arms reach toward the contact.
export class TwoHandShove {
 private arms:{upper:T.Object3D;lower:T.Object3D;hand:T.Object3D;sign:number}[]=[];
 private v=Array.from({length:11},()=>new T.Vector3());
 private q=Array.from({length:4},()=>new T.Quaternion());
 constructor(private scene:T.Object3D,bones:Map<string,T.Object3D>){
  for(const [side,sign] of [['L',1],['R',-1]] as const){
   const upper=bones.get('UpperArm'+side),lower=bones.get('Forearm'+side),hand=bones.get('Hand'+side);
   if(upper&&lower&&hand)this.arms.push({upper,lower,hand,sign});
  }
 }
 private aim(bone:T.Object3D,child:T.Object3D,goal:T.Vector3,weight:number){
  const [a,b,c]=this.v.slice(8);
  bone.getWorldPosition(a);child.getWorldPosition(b);
  b.sub(a).normalize();c.copy(goal).sub(a).normalize();
  const [delta,parent,local]=this.q;
  delta.setFromUnitVectors(b,c);
  bone.parent!.getWorldQuaternion(parent);
  local.copy(parent).invert().multiply(delta).multiply(parent).multiply(bone.quaternion);
  bone.quaternion.slerp(local,weight).normalize();bone.updateWorldMatrix(true,true);
 }
 apply(dir:number,elapsed:number){
  // Quick thrust, brief extension, and a smooth release back into the stride.
  const t=T.MathUtils.clamp(elapsed/SHOVE_DURATION,0,1);
  const weight=T.MathUtils.smoothstep(t,0,.20)*(1-T.MathUtils.smoothstep(t,.53,1));
  if(weight<=0)return;
  this.scene.updateWorldMatrix(true,true);
  const [shoulder,elbow,hand,goal,pole,axis,offset,elbowGoal]=this.v;
  const modelQ=this.scene.getWorldQuaternion(this.q[3]);
  for(const arm of this.arms){
   const {upper,lower,hand:handBone,sign}=arm;
   upper.getWorldPosition(shoulder);lower.getWorldPosition(elbow);handBone.getWorldPosition(hand);
   const a=shoulder.distanceTo(elbow),b=elbow.distanceTo(hand);
   // Model faces +Z, while game track right is model -X. The two palms
   // reach in parallel, with bent elbows and a small outward separation.
   axis.set(dir===0?sign*.025:-dir*.87,-.12,dir===0?1:.50).applyQuaternion(modelQ).normalize();
   const reach=(a+b)*.93;
   goal.copy(shoulder).addScaledVector(axis,reach);
   pole.set(sign*.20,-1,-.14).applyQuaternion(modelQ);
   pole.addScaledVector(axis,-pole.dot(axis)).normalize();
   const along=(a*a-b*b+reach*reach)/(2*reach);
   const bend=Math.sqrt(Math.max(0,a*a-along*along));
   elbowGoal.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,bend);
   // Solve at full strength, then blend to preserve the live running pose.
   this.aim(upper,lower,elbowGoal,weight);
   this.aim(lower,handBone,goal,weight);
  }
 }
}
