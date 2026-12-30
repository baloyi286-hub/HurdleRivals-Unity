export type GraphicsMode='auto'|'cinematic'|'performance';
export type TVBudget={mode:GraphicsMode|null;count:number;width:number;height:number;time:number;frames:number;slow:number;fast:number;dpr:number;quality:number;dprChanged:boolean;};
export function normalizeGraphicsMode(value:unknown):GraphicsMode{return value==='cinematic'||value==='performance'?value:'auto';}
export function cycleGraphicsMode(mode:GraphicsMode):GraphicsMode{return mode==='auto'?'cinematic':mode==='cinematic'?'performance':'auto';}
export function graphicsLabel(mode:GraphicsMode){return mode==='auto'?'Auto (recommended)':mode==='cinematic'?'Cinematic':'Performance';}
export function initialTVBudget():TVBudget{return {mode:null,count:0,width:0,height:0,time:0,frames:0,slow:0,fast:0,dpr:1,quality:0,dprChanged:false};}
// Bound total pixel fill (not multiplied by number of cameras). This also
// prevents a 4K TV's CSS viewport from allocating an enormous HDR framebuffer.
export function maxTVScale(mode:GraphicsMode,count:number,w:number,h:number){
 const cap=mode==='performance'?960*540:count>=5?1366*768:count>=2?1600*900:1920*1080;
 return Math.min(mode==='cinematic'&&count===1?1.2:1,Math.sqrt(cap/Math.max(1,w*h)),4096/Math.max(1,w,h));
}
export function updateTVBudget(b:TVBudget,mode:GraphicsMode,count:number,w:number,h:number,dt:number){
 const limit=maxTVScale(mode,count,w,h),min=Math.min(limit,Math.max(.12,limit*.62)),quality=mode==='performance'?0:mode==='cinematic'?2:count<=2?1:0;
 b.dprChanged=false;
 if(b.mode!==mode||b.count!==count||b.width!==w||b.height!==h){
  Object.assign(b,{mode,count,width:w,height:h,time:0,frames:0,slow:0,fast:0,dpr:limit,quality,dprChanged:true});return b;
 }
 b.time+=Math.min(dt,.5);b.frames++;
 if(b.time>=1.2){
  const fps=b.frames/b.time;
  // Even Cinematic has a guardrail on low-end TV GPUs. Switching modes
  // never resets race state or changes actual simulation/phone input.
  if(fps<(mode==='cinematic'?21:29)){
   b.slow++;b.fast=0;
   if(b.slow>=2)b.quality=0;
   if(b.dpr>min+.01){b.dpr=Math.max(min,b.dpr-.12*limit);b.dprChanged=true;}
  }else if(fps>52){
   b.slow=0;
   if(++b.fast>=4){b.quality=quality;if(b.dpr<limit-.01){b.dpr=Math.min(limit,b.dpr+.08*limit);b.dprChanged=true;}b.fast=0;}
  }else{b.slow=0;b.fast=0;}
  b.time=0;b.frames=0;
 }
 return b;
}
