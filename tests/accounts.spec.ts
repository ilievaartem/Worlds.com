import {test,expect,request} from '@playwright/test';
test('two browsers accept friendship and exchange durable internal mail through React',async({browser,baseURL})=>{
 test.setTimeout(150000);
 const first=await browser.newContext(),second=await browser.newContext();
 const suffix=Date.now().toString(36),a='fa_'+suffix,b='fb_'+suffix,password='friends-ui-password';
 try{
  for(const [context,username]of [[first,a],[second,b]] as const)expect((await context.request.post(baseURL+'/api/account/register',{data:{username,password}})).ok()).toBe(true);
  const alice=await first.newPage(),bob=await second.newPage();
  for(const page of [alice,bob]){await page.goto(baseURL+'/?play=1');
    await expect(page.getByTestId('connection-status')).toHaveText('Онлайн',{timeout:45000});
    await page.getByTestId('account-open').click();}
  await alice.getByTestId('friend-username').fill(b);await alice.getByTestId('friend-send').click();
  await expect(alice.getByTestId('friend-list')).toContainText('Запит надіслано');
  await bob.getByTestId('social-refresh').click();await bob.getByRole('button',{name:'Прийняти',exact:true}).click();
  await expect.poll(async()=> (await (await first.request.get(baseURL+'/api/account/online-friends')).json()).map((p:{name:string})=>p.name)).toContain('@'+b);
  await alice.getByTestId('social-refresh').click();await expect(alice.getByTestId('friend-list')).toContainText('Друзі');
  await alice.getByTestId('mail-to').fill(b);await alice.getByTestId('mail-subject').fill('Offline hello');await alice.getByTestId('mail-body').fill('Stored message <script>plain text</script>');await alice.getByTestId('mail-send').click();
  await expect(alice.getByTestId('mail-list')).toContainText('Offline hello');await bob.reload();await bob.getByTestId('account-open').click();
  await expect(bob.getByTestId('mail-list')).toContainText('Stored message <script>plain text</script>');
  await bob.getByRole('button',{name:'Позначити прочитаним'}).click();await expect(bob.getByTestId('mail-list')).toContainText('Прочитано');
 }finally{await first.close();await second.close();}
});
test('browser registration and login restore the persistent identity',async({page})=>{
 await page.goto('/?play=1');await page.getByTestId('account-open').click();
 const name='ui_'+Date.now().toString(36);
 await page.getByTestId('account-username').fill(name);await page.getByTestId('account-password').fill('browser-test-password');
 await page.getByTestId('account-register').click();await expect(page.getByTestId('account-identity')).toContainText('@'+name);
 await page.getByTestId('account-bio').fill('Saved from React');await page.getByTestId('account-save-bio').click();
 await expect.poll(async()=>(await(await page.request.get('/api/account/me')).json()).bio).toBe('Saved from React');
 await page.reload();await page.getByTestId('account-open').click();await expect(page.getByTestId('account-bio')).toHaveValue('Saved from React');
 await page.screenshot({path:'artifacts/accounts-ui.png'});
 await page.getByTestId('account-logout').click();await expect(page.getByTestId('account-login')).toBeVisible();
 await page.getByTestId('account-username').fill(name);await page.getByTestId('account-password').fill('browser-test-password');await page.getByTestId('account-login').click();await expect(page.getByTestId('account-identity')).toContainText(name);
});

test('websocket identity uses the cookie and logout revokes the connection',async({page,request})=>{
 const username='ws_'+Date.now().toString(36);await page.goto('/?play=1');
 await page.request.post('/api/account/register',{data:{username,password:'socket-test-password'}});
 const rooms=await(await request.get('/api/rooms')).json(),roomId=rooms.rooms[0].id;
 const identity=await page.evaluate(async roomId=>new Promise(resolve=>{
  const ws=new WebSocket('ws://'+location.host+'/ws');(window as any).accountSocket=ws;
  ws.onopen=()=>ws.send(JSON.stringify({type:'join',roomId,name:'Forged',avatarId:'penguin'}));
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.type==='joined')resolve(m.self.name);};
 }),roomId);expect(identity).toBe('@'+username);
 await page.request.post('/api/account/logout',{data:{}});
 await expect.poll(()=>page.evaluate(()=>(window as any).accountSocket.readyState)).toBe(3);
});
test('accounts persist profiles; friend acceptance protects private mail and access',async({baseURL})=>{
 const a=await request.newContext({baseURL}),b=await request.newContext({baseURL}),guest=await request.newContext({baseURL});
 const suffix=Date.now().toString(36),alice='a_'+suffix,bob='b_'+suffix,password='a-test-password-2026';
 const post=(c:any,path:string,data:any)=>c.post('/api/account'+path,{data});
 try{
  expect((await post(a,'/register',{username:alice,password})).ok()).toBe(true);
  expect((await post(b,'/register',{username:bob,password})).ok()).toBe(true);
  expect((await post(guest,'/register',{username:alice,password})).status()).toBe(409);
  expect((await post(guest,'/login',{username:alice,password:'wrong-password'})).status()).toBe(401);
  expect((await guest.post('/api/account/login',{headers:{Origin:'null'},data:{username:alice,password}})).status()).toBe(403);
  expect((await a.patch('/api/account/me',{data:{name:'Alice saved',avatarId:'penguin',outfit:{},bio:'Persistent bio'}})).ok()).toBe(true);
  expect((await a.patch('/api/account/me',{data:{name:'Alice',avatarId:'penguin',outfit:{head:'penguin'}}})).status()).toBe(400);
  expect((await post(a,'/mail',{username:bob,subject:'Hello',body:'Private'})).status()).toBe(403);
  const reciprocal=await Promise.all([post(a,'/friends',{username:bob}),post(b,'/friends',{username:alice})]);
  expect(reciprocal.map(r=>r.status()).sort()).toEqual([200,409]);
  const pending=await(await b.get('/api/account/friends')).json();
  if(pending[0].senderId===(await(await b.get('/api/account/me')).json()).id){
   await b.delete('/api/account/friends/'+pending[0].id,{data:{}});
   expect((await post(a,'/friends',{username:bob})).ok()).toBe(true);
  }
  const friends=await(await b.get('/api/account/friends')).json();const id=friends[0].id;
  expect((await a.patch('/api/account/friends/'+id,{data:{}})).status()).toBe(403);
  expect((await b.patch('/api/account/friends/'+id,{data:{}})).ok()).toBe(true);
  const mail=await(await post(a,'/mail',{username:bob,subject:'Hello',body:'Private body'})).json();
  expect((await guest.get('/api/account/mail')).status()).toBe(401);
  expect((await guest.get('/api/account/online-friends')).status()).toBe(401);
  expect((await a.patch('/api/account/mail/'+mail.id,{data:{}})).status()).toBe(404);
  expect((await b.patch('/api/account/mail/'+mail.id,{data:{}})).ok()).toBe(true);
  expect((await post(a,'/access',{roomId:790,private:true})).status()).toBe(403);
  expect((await(await guest.get('/api/account/room-access?roomId=790')).json()).allowed).toBe(true);
  expect((await post(a,'/logout',{})).ok()).toBe(true);expect(await(await a.get('/api/account/me')).json()).toBe(null);
  expect((await post(a,'/login',{username:alice,password})).ok()).toBe(true);
  expect((await(await a.get('/api/account/me')).json()).bio).toBe('Persistent bio');
 }finally{await a.dispose();await b.dispose();await guest.dispose();}
});
