import {chromium} from '@playwright/test';
import {readFile,writeFile} from 'node:fs/promises';

const {avatars,avatarAnimations}=JSON.parse(await readFile('public/imported/world.json','utf8'));
// Compare the two index ranges on the same rig and the same camera.
const variant=process.env.RUN;
const suffix=variant==='full'||variant==='lod'||variant==='before'?variant:'after';
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try {
 const page=await browser.newPage();
 page.on('pageerror',console.error);
 await page.route('**/__crowd',r=>r.fulfill({contentType:'text/html',body:`<body><script type="module">
 import * as T from '/node_modules/.vite/deps/three.js';
 import {AvatarAssets} from '/src/AvatarActor.ts';
 const assets=new AvatarAssets(${JSON.stringify({avatars,avatarAnimations})});
 const renderer=new T.WebGLRenderer();
 renderer.setSize(960,540);
 document.body.appendChild(renderer.domElement);
 const scene=new T.Scene(), camera=new T.OrthographicCamera(-1200,1200,1100,-250,1,8000);
 camera.position.z=5000;
 scene.add(new T.HemisphereLight(0xffffff,0xddddff,2));
 const actors=[];
 window.run=async n=>{
  const start=performance.now();
  while(actors.length<n){
   const i=actors.length;
   const actor=await assets.actor(assets.data.avatars.find(a=>a.id==='3d-paul'),{suit:'alpine'},()=>null,true);
   await actor.play('dancex2');
   actor.setPeerDistance(${variant==='full'?'0':'camera.position.z'});
   actor.object.position.set((i%15-7)*150,Math.floor(i/15)*180,0);
   scene.add(actor.object);
   actors.push(actor);
  }
  const load=performance.now()-start;
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  let last=await frame(),cpu=0;
  const intervals=[];
  for(let i=-5;i<40;i++){
   const t=performance.now();
   for(const a of actors)a.update(.033);
   renderer.render(scene,camera);
   if(i>=0)cpu+=performance.now()-t;
   const now=await frame();
   if(i>=0)intervals.push(now-last);
   last=now;
  }
  intervals.sort((a,b)=>a-b);
  const {calls,triangles}=renderer.info.render;
  return {n,load,cpu:cpu/40,calls,triangles,textures:renderer.info.memory.textures,fps:40000/intervals.reduce((a,b)=>a+b),p95:intervals[37],p99:intervals[39],low:1000/intervals[39]};
 };
 </script>`}));
 await page.goto((process.env.BASE_URL??'http://127.0.0.1:5173')+'/__crowd');
 const cdp=await page.context().newCDPSession(page);
 const results=[];
 for(const n of [1,10,25,50,100]){
  const row=await page.evaluate(n=>(window as any).run(n),n);
  row.heap=(await cdp.send('Runtime.getHeapUsage')).usedSize;
  results.push(row); console.log(JSON.stringify(row));
  await writeFile('artifacts/crowd-'+suffix+'.json',JSON.stringify(results));
 }
}finally{await browser.close()}
