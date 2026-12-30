import {readFileSync} from 'node:fs';import ts from 'typescript';import assert from 'node:assert/strict';
const js=ts.transpileModule(readFileSync(new URL('./tvGraphics.ts',import.meta.url),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext}}).outputText;
const {maxTVScale,initialTVBudget,updateTVBudget,cycleGraphicsMode,normalizeGraphicsMode}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
for(const count of [1,2,3,4,5,6,7,8])for(const mode of ['auto','performance','cinematic']){
 const dpr=maxTVScale(mode,count,3840,2160);assert.ok(dpr>0&&dpr<=1);
 assert.ok(3840*2160*dpr*dpr<=1920*1080+.001);
 const b=initialTVBudget();updateTVBudget(b,mode,count,3840,2160,1/60);assert.equal(b.dpr,dpr);
 for(let i=0;i<100;i++)updateTVBudget(b,mode,count,3840,2160,1/12);
 assert.equal(b.quality,0);assert.ok(b.dpr>0&&b.dpr<dpr);
 for(let i=0;i<800;i++)updateTVBudget(b,mode,count,3840,2160,1/60);
 assert.ok(b.dpr<=dpr+.001);assert.equal(b.quality,mode==='cinematic'?2:mode==='auto'&&count<=2?1:0);
 updateTVBudget(b,'performance',count,1920,1080,1/60);assert.equal(b.quality,0);
}
assert.equal(normalizeGraphicsMode('broken'),'auto');assert.equal(cycleGraphicsMode('performance'),'auto');
console.log('PASS: 24 quality/player-count combinations, 4K pixel cap, automatic load shedding and recovery.');
