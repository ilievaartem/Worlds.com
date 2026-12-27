/** Settled original scenes and responsive chrome, independent of fixture tests. */
import {chromium} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
const directory='artifacts/player-v08',base=process.env.BASE_URL??'http://127.0.0.1:5173';
await mkdir(directory,{recursive:true});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const errors=[],assets=[],shots=[];
async function capture(name,width,height,query='?play=1',flight=false){
 const context=await browser.newContext({viewport:{width,height},deviceScaleFactor:1});
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push({name,error:e.message}));
 page.on('response',r=>{if(r.url().includes('/imported/')&&r.status()>=400)assets.push({url:r.url(),status:r.status()});});
 if(flight)await page.addInitScript(()=>{localStorage.setItem('worlds-walking','false');localStorage.setItem('worlds-camera',JSON.stringify('first'));});
 await page.goto(base+'/'+query);
 const wanted=new URLSearchParams(query.replace(/^\?/, '')).get('room')??'Reception';
 await page.getByTestId('current-room').filter({hasText:wanted}).waitFor();
 await page.waitForFunction(()=>document.querySelector('[data-testid="viewport"]')?.dataset.assetsReady==='true');
 await page.waitForTimeout(1500);
 await page.screenshot({path:`${directory}/${name}.png`});
 shots.push({name,room:await page.getByTestId('current-room').textContent(),overflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)});
 if(width<650){await page.getByTestId('toggle-rooms').click();await page.screenshot({path:`${directory}/${name}-menu.png`});}
 await context.close();
}
try{
 await capture('reception',1366,768);
 await capture('chathall',1366,768,'?world=GroundZero%2Fgroundzero.world&room=ChatHall');
 await capture('native-mirror',1366,768,'?world=MountBlue%2Fmountblue.world&room=MENS1&position=92.5,625,155&yaw=0&pitch=0',true);
 await capture('auxiliary-reflection',1366,768,'?world=GroundZero%2Fgroundzero.world&room=ReceptionView1&position=400,-1100,450&yaw=1.57079632679&pitch=0',true);
 await capture('mobile',390,844);
 await writeFile(`${directory}/results.json`,JSON.stringify({shots,errors,assets},null,2));
 console.log(JSON.stringify({shots,errors,assets}));
 if(errors.length||assets.length||shots.some(s=>s.overflow))process.exitCode=1;
}finally{await browser.close();}
