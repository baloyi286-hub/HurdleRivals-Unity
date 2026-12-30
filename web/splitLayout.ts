// Top and bottom cameras share one canvas. Odd counts use a wider final row.
export type SplitView={x:number;y:number;width:number;height:number};
export function splitLayout(count:number):SplitView[]{
 count=Math.max(1,Math.min(8,Math.floor(count)));
 if(count===1)return [{x:0,y:0,width:1,height:1}];
 const top=Math.ceil(count/2),bottom=Math.floor(count/2);
 return Array.from({length:count},(_,i)=>{
  const isTop=i<top,n=isTop?top:bottom,j=isTop?i:i-top;
  return {x:j/n,y:isTop?0:.5,width:1/n,height:.5};
 });
}
