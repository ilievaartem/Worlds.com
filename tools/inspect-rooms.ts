import {chromium} from '@playwright/test';
import {readFile,mkdir,appendFile} from 'node:fs/promises';
import {cpus} from 'node:os';
import type {WorldData} from '../src/types';

const base=process.env.BASE_URL??'http://127.0.0.1:5173';
const manifest=JSON.parse(await readFile('public/imported/world.json','utf8')) as WorldData;
const file='artifacts/scenes/report.jsonl';
await mkdir('artifacts/scenes',{recursive:true});
const rows=(await readFile(file,'utf8').catch(()=>'' )).trim().split('\n').filter(Boolean).map(s=>JSON.parse(s));
const done=new Set(rows.filter(r=>!r.errors.length).map(r=>r.key));
const rooms=manifest.rooms.filter(room=>!process.env.ROOMS||process.env.ROOMS.split(',').includes(room.name));
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const quality=process.env.QUALITY??'auto';
if(!['auto','low','medium','high'].includes(quality))throw Error('Unsupported quality');
const viewport={width:1280,height:720};
const limit=Number(process.env.LIMIT??4);
let visited=0;
try{
 for(const room of rooms){
  if(visited>=limit)break;
  if(process.env.WORLD&&room.worldId!==process.env.WORLD)continue;
  const rig=process.env.RIG==='1';
  const editions=(rig?[true]:[false,true]).filter(modern=>rig||quality!=='auto'||process.env.REFRESH==='1'||!done.has(room.id+'-'+Number(modern)));
  if(!editions.length)continue;
  visited++;
  for(const modern of editions){
    const key=room.id+'-'+Number(modern)+(quality==='auto'?'':'-'+quality)+(rig?'-rig':'');
    const page=await browser.newPage({viewport});
    const errors:string[]=[];
    const row={key,quality,room:room.name,world:room.worldId,modern,viewport,cpu:cpus()[0]?.model,browser:browser.version(),errors};
    try{
      page.on('pageerror',e=>errors.push(e.message));
      page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
      await page.addInitScript(level=>localStorage.setItem('worlds-quality',JSON.stringify(level)),quality);
      await page.addInitScript(flag=>localStorage.setItem('worlds-modern',JSON.stringify(flag)),modern);
      if(rig)await page.addInitScript(()=>localStorage.setItem('worlds-profile',JSON.stringify({name:'Rig QA',avatarId:'3d-paul',outfit:{suit:'alpine'}})));
      const start=Date.now();
      await page.goto(base+'/?'+new URLSearchParams({world:room.worldId??'',room:room.name}));
      await page.waitForFunction(name=>document.querySelector('[data-testid=current-room]')?.textContent===name&&
        document.querySelector<HTMLElement>('[data-testid=viewport]')?.dataset.assetsReady==='true',room.name,{timeout:30000});
      if(rig)await page.locator('[data-suit="suit-alpine"]').waitFor({timeout:15000});
      const loadMs=Date.now()-start;
      await page.waitForTimeout(2600);
      const image=await page.getByTestId('world-canvas').screenshot();
      const stats=await page.evaluate(async bytes=>{
        const canvas=document.querySelector<HTMLCanvasElement>('[data-testid=world-canvas]')!;
        const frames:number[]=[];
        do{frames.push(await new Promise<number>(resolve=>requestAnimationFrame(resolve)))}
        while(frames.at(-1)!-frames[0]<1800);
        const frameMs=(frames.at(-1)!-frames[0])/(frames.length-1);
        const intervals=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b);
        const p95=intervals[Math.ceil(intervals.length*.95)-1];
        const tile=document.createElement('canvas');tile.width=64;tile.height=36;
        const ctx=tile.getContext('2d')!;
        const img=new Image();img.src='data:image/png;base64,'+bytes;await img.decode();
        ctx.drawImage(img,0,0,64,36);
        const data=ctx.getImageData(0,0,64,36).data;
        const dark=data.every((v,i)=>i%4===3||v<5);
        return {dark,p95,drawCalls:canvas.closest<HTMLElement>(".viewport")?.dataset.drawCalls,scale:canvas.closest<HTMLElement>(".viewport")?.dataset.renderScale,frameMs,fps:1000/frameMs,render:document.querySelector('[data-testid=render-stats]')?.textContent,
          transfer:performance.getEntriesByType('resource').reduce((n,r)=>n+(r as PerformanceResourceTiming).transferSize,0),
          failed:canvas.closest<HTMLElement>(".viewport")?.dataset.failedTextures};
      },image.toString("base64"));
      const cdp=await page.context().newCDPSession(page);
      const heap=await cdp.send('Runtime.getHeapUsage');
      await cdp.detach();
      Object.assign(row,{loadMs,jsHeapBytes:heap.usedSize,...stats});
      if(stats.dark||Number(stats.failed)>0)errors.push('Inspect canvas and assets');
      await page.screenshot({path:'artifacts/scenes/'+key+'.png'});
    }catch(e){errors.push(String(e).slice(0,300))}
    finally{await page.close()}
    console.log(JSON.stringify(row));
    await appendFile(file,JSON.stringify(row)+'\n');
    if(errors.length)process.exitCode=1;
  }
 }
}finally{await browser.close()}
