import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';

test('checkpoint follows the account across browsers and rejects invalid writes',async({browser,request,baseURL})=>{
  test.setTimeout(80000);
  const credentials={username:'cp'+randomUUID().replaceAll('-','').slice(0,12),password:randomUUID()};
  const path='/api/account/checkpoint';
  expect((await request.get(path)).status()).toBe(401);
  const first=await browser.newContext({baseURL});
  const second=await browser.newContext({baseURL});
  try{
    const owner=await (await first.request.post('/api/account/register',{data:credentials})).json();
    const save={ownerId:owner.id,world:'GroundZero/groundzero.world',room:'ChatHall',x:110,y:500,z:120,yaw:0,pitch:0};
    for(const bad of [{x:2e6},{z:null},{room:'unknown-room-qa'},{pitch:5}]){
      expect((await first.request.post(path,{data:{...save,...bad}})).status()).toBe(400);
    }
    expect((await first.request.post(path,{data:save})).status()).toBe(200);
    await request.post('/api/account/register',{data:{...credentials,username:credentials.username+'b'}});
    expect(await (await request.get(path)).json()).toBeNull();
    expect((await request.post(path,{data:save})).status()).toBe(403);
    expect((await second.request.post('/api/account/login',{data:credentials})).ok()).toBeTruthy();
    expect(await (await second.request.get(path)).json()).toEqual(save);
    const page=await second.newPage();
    await page.goto('/');
    await expect(page.getByTestId('continue')).toContainText('ChatHall');
    await page.getByTestId('continue').click();
    await expect(page.getByTestId('current-room')).toHaveText('ChatHall');
    await expect(page.getByTestId('connection-status')).toHaveText('Онлайн');
    await page.getByTestId('world-canvas').focus();
    await page.keyboard.press('Escape');
    await page.getByTestId('pause-leave').click();
    await expect(page.getByTestId('checkpoint-status')).toHaveText('Позицію збережено в акаунті');
  }finally{await first.close();await second.close()}
});
