import {test,expect} from '@playwright/test';
import {bookmarkFile,readBookmarkFile,locationUrl,roomFromUrl} from '../src/navigation';
import {roomPlan} from '../src/RoomMap';
import type {WorldData} from '../src/types';
const tiny={rooms:[{id:1,name:'Lobby',worldId:'a/world.world'},{id:2,name:'Lobby',worldId:'b/world.world'}],graph:{root:1,versions:{},objects:{1:{id:1,type:'Room',worldId:'a/world.world',children:[3]},3:{id:3,type:'Transform',matrix:[100,0,0,0,0,100,0,0,0,0,100,0,10,20,0,1],children:[4,5,3]},4:{id:4,type:'Rect',flags:3},5:{id:5,type:'Portal',farRoom:'Lobby',farWorld:'missing.world',flags:3}}},models:{}} as unknown as WorldData;
test('room URLs and portable bookmarks preserve world namespaces and validate input',()=>{
 const url=locationUrl(tiny,2,'http://localhost:5173/?old=1#test');expect(roomFromUrl(tiny,url)?.id).toBe(2);expect(new URL(url).hash).toBe('');
 expect(readBookmarkFile(tiny,bookmarkFile(tiny,[1,2,2,99]))).toEqual([1,2]);expect(()=>readBookmarkFile(tiny,{places:[]})).toThrow();expect(()=>readBookmarkFile(tiny,{format:'worlds-browser-bookmarks',version:1,places:[{world:4,room:'Lobby'}]})).toThrow();
 expect(readBookmarkFile(tiny,{format:'worlds-browser-bookmarks',version:1,places:[{world:'missing',room:'Lobby'}]})).toEqual([]);
});
test('minimap projects original transforms into native XY, bounds cycles and marks missing worlds unavailable',()=>{
 const plan=roomPlan(tiny,1);expect(plan.outlines).toHaveLength(2);expect(plan.outlines[0][0]).toEqual([10,20]);expect(plan.outlines[0][1]).toEqual([110,20]);expect(plan.portals[0].available).toBe(false);expect(plan.portals[0].x).toBe(60);
});

test('minimap includes authored room environments and shows native mirrors as walls',()=>{
 const data=structuredClone(tiny);data.graph.objects[1].children=[];data.graph.objects[1].environment=3;
 Object.assign(data.graph.objects[5],{flags:7,farPortal:5,farWorld:undefined,farRoom:'Lobby'});
 const plan=roomPlan(data,1);expect(plan.outlines).toHaveLength(2);expect(plan.portals).toEqual([]);
});
test('camera preferences, self avatar and actual room minimap survive a reload',async({page})=>{
 test.setTimeout(90_000);await page.goto('/?play=1');await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready','true');await expect(page.getByTestId('current-room')).toHaveText('Reception');
 await expect(page.getByTestId('viewport')).toHaveAttribute('data-camera-mode','third');await page.getByTestId('camera-mode').click();await expect(page.getByTestId('viewport')).toHaveAttribute('data-camera-mode','first');await page.getByTestId('camera-mode').click();await expect(page.getByTestId('viewport')).toHaveAttribute('data-camera-mode','third');await expect(page.getByTestId('viewport')).toHaveAttribute('data-self-avatar','penguin');
 await page.getByTestId('minimap-toggle').click();await expect(page.getByTestId('room-minimap')).toBeVisible();expect(await page.getByTestId('room-minimap').locator('polyline').count()).toBeGreaterThan(0);
 await page.getByTestId('settings').click();await page.getByTestId('field-of-view').focus();await page.keyboard.press('Home');await expect(page.getByTestId('viewport')).toHaveAttribute('data-field-of-view','45');await page.getByTestId('close-dialog').click();await page.reload();await expect(page.getByTestId('viewport')).toHaveAttribute('data-camera-mode','third');await expect(page.getByTestId('viewport')).toHaveAttribute('data-field-of-view','45');await expect(page.getByTestId('room-minimap')).toBeVisible();
});
test('share links restore a room and portable bookmarks import/export without mixing same-name worlds',async({page,context})=>{
 test.setTimeout(90_000);await context.grantPermissions(['clipboard-read','clipboard-write']);await page.goto('/?play=1');await expect(page.getByTestId('current-room')).toHaveText('Reception');await page.getByTestId('room-AvatarEnter').click();await page.getByTestId('bookmark-current').click();await page.getByTestId('bookmarks').click();await page.getByTestId('share-place').click();
 const link=await page.getByTestId('place-notice').innerText();expect(new URL(link).searchParams.get('room')).toBe('AvatarEnter');expect(new URL(link).searchParams.get('position')?.split(',')).toHaveLength(3);expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(link);
 const download=page.waitForEvent('download');await page.getByTestId('bookmarks-export').click();expect((await download).suggestedFilename()).toBe('worlds-bookmarks.json');
 await page.getByTestId('bookmarks-import').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{"places":[]}')});await expect(page.getByTestId('place-notice')).toContainText('Не вдалося');
 const rooms=await (await page.request.get('/api/rooms')).json();const reception=rooms.rooms.find((r:{name:string})=>r.name==='Reception');await page.getByTestId('bookmarks-import').setInputFiles({name:'places.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'worlds-browser-bookmarks',version:1,places:[{world:reception.worldId,room:'Reception'}]}))});await expect(page.getByTestId('place-notice')).toContainText('Додано місць');
 await page.goto(link);await expect(page.getByTestId('current-room')).toHaveText('AvatarEnter');await expect(page.getByTestId('history-back')).toBeDisabled();await page.getByTestId('home').click();await expect(page.getByTestId('current-room')).toHaveText('Reception');await page.getByTestId('history-back').click();await expect(page.getByTestId('current-room')).toHaveText('AvatarEnter');await page.getByTestId('room-AvatarEnter').click();await page.getByTestId('history-forward').click();await expect(page.getByTestId('current-room')).toHaveText('Reception');
});
test('live directory, public actions, AFK and local chat commands are visible in the client',async({page})=>{
 test.setTimeout(90_000);await page.goto('/?play=1');await expect(page.getByTestId('connection-status')).toHaveText('Онлайн');await page.getByTestId('people').click();await expect(page.getByTestId('directory-total')).not.toContainText('У мережі: 0.');const directory=await(await page.request.get('/api/directory')).json();await expect(page.getByTestId('info-dialog').locator('.directory-list button')).toHaveCount(directory.rooms.length);await page.getByTestId('close-dialog').click();
 const action=`досліджує світ ${Date.now()}`;await page.getByTestId('chat-input').fill(`/me ${action}`);await page.getByTestId('chat-send').click();await expect(page.getByTestId('chat-messages')).toContainText(action);await expect(page.locator('.chat-action').filter({hasText:action})).toBeVisible();await page.getByTestId('away-toggle').click();await expect(page.getByTestId('away-toggle')).toHaveAttribute('aria-pressed','true');
 await page.getByTestId('chat-input').fill('/clear');await page.getByTestId('chat-send').click();await expect(page.getByTestId('chat-messages')).not.toContainText('досліджує світ');await page.getByTestId('chat-input').fill('/where');await page.getByTestId('chat-send').click();await expect(page.getByText('Ви тут:',{exact:false})).toBeVisible();
});
test('malformed and unavailable browser storage never prevents entering the original world',async({page})=>{
 test.setTimeout(90_000);await page.addInitScript(()=>{localStorage.setItem('worlds-profile','{"name":3,"avatarId":null}');localStorage.setItem('worlds-muted-names','{"bad":true}');localStorage.setItem('worlds-bookmarks','[1,null,"bad",{}]');localStorage.setItem('worlds-volume','999');localStorage.setItem('worlds-camera','"unexpected"')});await page.goto('/?play=1');await expect(page.getByTestId('current-room')).toHaveText('Reception');await expect(page.getByTestId('viewport')).toHaveAttribute('data-camera-mode','first');
 await page.addInitScript(()=>{Object.defineProperty(window,'localStorage',{get(){throw new Error('Storage disabled')}})});await page.reload();await expect(page.getByTestId('current-room')).toHaveText('Reception');await page.getByTestId('minimap-toggle').click();await expect(page.getByTestId('room-minimap')).toBeVisible();
});
