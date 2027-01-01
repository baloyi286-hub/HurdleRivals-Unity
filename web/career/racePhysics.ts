// Track-local rigid-body dynamics. The same solver runs on the phone and
// authoritative race server. Only struck hurdles get a dynamic body.
// s = direction of travel; x = across track; y = height of centre of mass.
export type ImpactKind='hurdle'|'roll'|'fire'|'push'|'ball';
export type Impact={serial:number;kind:ImpactKind;side:number;forward?:number;force:number;down:number;recover:number};
export type HurdleBody={s:number;x:number;y:number;pitch:number;yaw:number;vs:number;vx:number;vy:number;omega:number;spin:number;sleep:boolean;age:number};
export const HURDLE_COM=.565;
export const newHurdleBody=(speed:number,offset:number):HurdleBody=>({s:0,x:0,y:HURDLE_COM,pitch:0,yaw:0,vs:Math.min(3.8,Math.max(1.1,speed*.22)),vx:offset*.6,vy:.15,omega:Math.min(10,3+speed*.31),spin:offset*2.3,sleep:false,age:0});
const GRAVITY=9.81, INV_INERTIA=6.8;
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
// Four extreme corners of the hurdle's side profile. A strong forward
// impulse topples it; floor contact creates counter-torque and friction.
// Contact uses a convex support approximation of the complete hurdle.
const corners=[[-.43,-.565],[.11,-.565],[-.09,.55],[.09,.55]];
export function stepHurdle(b:HurdleBody,dt:number){
 if(b.sleep)return;
 // Substepping makes contact and friction stable on slow phones.
 const steps=Math.max(1,Math.ceil(dt/(1/120))),h=dt/steps;
 for(let i=0;i<steps;i++){
  b.age+=h;b.vy-=GRAVITY*h;b.y+=b.vy*h;b.s+=b.vs*h;b.x+=b.vx*h;
  b.pitch+=b.omega*h;b.yaw+=b.spin*h;
  b.omega*=Math.exp(-.8*h);b.spin*=Math.exp(-1.7*h);b.vs*=Math.exp(-.45*h);b.vx*=Math.exp(-.65*h);
  const c=Math.cos(b.pitch),s=Math.sin(b.pitch);
  let min=Infinity,contactS=0,contactY=0;
  for(const [z,y] of corners){const f=c*z+s*y,up=c*y-s*z;if(up<min){min=up;contactS=f;contactY=up;}}
  if(b.y+min<0){
   b.y=-min;
   const vn=b.vy-b.omega*contactS;
   if(vn<0){const j=-(1+(Math.abs(vn)>1?.14:0))*vn/(1+contactS*contactS*INV_INERTIA);b.vy+=j;b.omega-=contactS*j*INV_INERTIA;
    const tangential=b.vs+b.omega*contactY;
    const friction=clamp(-tangential/(1+contactY*contactY*INV_INERTIA),-.76*j,.76*j);
    b.vs+=friction;b.omega+=contactY*friction*INV_INERTIA;
   }
   const drag=Math.exp(-8*h);b.vx*=drag;b.spin*=drag;b.omega*=Math.exp(-2.2*h);b.vs*=Math.exp(-2*h);
  }
  // Once the obstacle has fallen, stop tiny numerical contact jitter. It
  // persists exactly where it came to rest for the remainder of the race.
  if(b.age>1.25&&Math.abs(b.vs)+Math.abs(b.vx)+Math.abs(b.vy)+Math.abs(b.omega)+Math.abs(b.spin)<.44&&b.y<.48){
   b.sleep=true;b.vs=b.vx=b.vy=b.omega=b.spin=0;return;
  }
  // Finite solver lifetime; settle on the broad side instead of keeping a
  // nearly stationary rigid body awake for hundreds of race ticks.
  if(b.age>3.2){b.pitch=Math.PI/2;b.y=.11;b.vs=b.vx=b.vy=b.omega=b.spin=0;b.sleep=true;return;}
 }
}
export function copyHurdle(b:HurdleBody|undefined){return b?{...b}:undefined;}
export const nearestLane=(x:number)=>clamp(Math.round((x+3.6)/2.4),0,3);
