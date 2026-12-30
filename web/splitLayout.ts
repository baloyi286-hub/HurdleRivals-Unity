// The original duel uses a full-height left/right split.
// Three to eight players share two rows; the shorter row expands to fill the TV.
export type SplitView={x:number;y:number;width:number;height:number};
export function splitLayout(count:number):SplitView[]{
 count=Math.max(1,Math.min(8,Math.floor(count)));
 if(count===1)return [{x:0,y:0,width:1,height:1}];
 if(count===2)return [{x:0,y:0,width:.5,height:1},{x:.5,y:0,width:.5,height:1}];
 const top=Math.ceil(count/2),bottom=Math.floor(count/2);
 return Array.from({length:count},(_,i)=>{
  const isTop=i<top,n=isTop?top:bottom,j=isTop?i:i-top;
  return {x:j/n,y:isTop?0:.5,width:1/n,height:.5};
 });
}
