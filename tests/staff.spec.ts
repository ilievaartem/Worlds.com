import {test,expect} from '@playwright/test';
test('ordinary accounts may report but cannot inspect reports, mute or edit worlds',async({request})=>{
  for(const path of ['studio','moderation'])expect((await request.get('/api/account/'+path)).status()).toBe(401);
  const username='qa'+Date.now(),password='studio-test-long-password';
  const register=async(name:string)=>expect((await request.post('/api/account/register',{data:{username:name,password}})).ok()).toBeTruthy();
  await register(username);
  await request.post('/api/account/logout',{data:{}});
  await register(username+'b');
  for(const path of ['studio','moderation'])expect((await request.get('/api/account/'+path)).status()).toBe(403);
  expect((await request.post('/api/account/studio',{data:{version:0}})).status()).toBe(403);
  const send=(action:string)=>request.post('/api/account/moderation',{data:{username,action,reason:'Test report'}});
  expect((await send('mute')).status()).toBe(403);
  expect((await send('report')).status()).toBe(200);
});
