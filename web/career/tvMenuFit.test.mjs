import {build} from 'esbuild';import assert from 'node:assert/strict';
const {outputFiles}=await build({stdin:{contents:"export * from './career/tvMenuGeometry';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {fitTVMenu}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
for(const [w,h] of [[640,360],[720,480],[854,480],[960,540],[1024,576],[1280,720],[1366,768],[1920,1080],[3840,2160],[2560,1080],[800,600]]){
 const s=fitTVMenu(w,h);
 assert.ok(s.width>=960-1e-6&&s.height>=540-1e-6);
 assert.ok(Math.abs(s.width*s.scale-w)<1e-6);
 assert.ok(Math.abs(s.height*s.scale-h)<1e-6);
 assert.ok(s.scale>0&&Number.isFinite(s.scale));
}
assert.deepEqual(fitTVMenu(960,540),{width:960,height:540,scale:1});
console.log('PASS: 360p through 4K, ultrawide, 4:3 and density-scaled TV menu fit.');
