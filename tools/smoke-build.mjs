/** Run against a Vite production build, not the development module server. */
import {preview} from 'vite';
import {chromium,expect} from '@playwright/test';
const server=await preview({build:{outDir:process.env.WORLDS_BUILD??'dist'},preview:{host:'127.0.0.1',port:5175,strictPort:true}});
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
const errors=[];
try{
 const page=await browser.newPage({viewport:{width:1366,height:768}});
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400)errors.push(`${r.status()} ${r.url()}`);});
 await page.goto('http://127.0.0.1:5175/?play=1');
 await expect(page.getByTestId('current-room')).toHaveText('Reception');
 await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready','true');
 await expect(page.getByTestId('connection-status')).toHaveText('Online');
 await page.getByTestId('room-search').fill('ChatHall');await page.getByTestId('room-ChatHall').click();
 await expect(page.getByTestId('current-room')).toHaveText('ChatHall');
 await expect(page.getByTestId('viewport')).toHaveAttribute('data-spawn-adjusted','true');
 await page.getByTestId('home').click();await expect(page.getByTestId('current-room')).toHaveText('Reception');
 if(errors.length)throw Error(JSON.stringify(errors));
 await page.screenshot({path:'artifacts/production-v08.png'});
 console.log('Production build: renderer, resources, WebSocket, room navigation and repaired spawn passed');
}finally{await browser.close();await new Promise(resolve=>server.httpServer.close(resolve));}
