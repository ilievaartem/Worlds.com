import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {PrismaClient} from '@prisma/client';

test('creator draft, action preview, revision conflict and moderation audit',async({page,request,baseURL})=>{
  test.skip(process.env.WORLDS_TEST_DB!=='local','Requires local PostgreSQL fixture');
  test.setTimeout(90000);page.setDefaultTimeout(15000);
  const db=new PrismaClient();
  const username='qa_'+randomUUID().replaceAll('-','').slice(0,12),password=randomUUID();
  const ui=(name:string)=>page.getByTestId(name);
  const ids:string[]=[];
  try{
    for(const [client,name] of [[page.request,username],[request,username+'b']] as const){
      const response=await client.post(baseURL+'/api/account/register',{data:{username:name,password}});
      expect(response.status()).toBe(200);ids.push((await response.json()).id);
    }
    await db.user.update({where:{id:ids[0]},data:{role:'ADMIN'}});
    await page.goto('/');
    await ui('launch-studio').click();
    await ui('studio-add').click();
    await ui('studio-action').selectOption('spin');
    await ui('studio-preview').click();
    await ui('studio-save').click();
    await expect(ui('studio-status')).toContainText('v1');
    await page.screenshot({path:'artifacts/studio.png'});
    const draft=await (await page.request.get('/api/account/studio')).json();
    expect(draft.document.rooms[0].pieces[0].action).toBe('spin');
    expect((await page.request.post('/api/account/studio',{data:{...draft,version:0}})).status()).toBe(409);
    expect((await page.request.post('/api/account/studio',{data:{version:1,document:{}}})).status()).toBe(400);
    await ui('close-dialog').click();await ui('launch-studio').click();
    await expect(ui('studio-action')).toHaveValue('spin');
    await ui('close-dialog').click();await ui('launch-account').click();await ui('staff-open').click();
    await ui('staff-user').fill(username+'b');await ui('staff-reason').fill('Regression fixture');
    page.once('dialog',d=>d.accept());
    await ui('staff-mute').click();
    await expect(ui('account-identity')).toBeVisible();
    await expect.poll(async()=> (await db.user.findUniqueOrThrow({where:{id:ids[1]}})).muted).toBeTruthy();
    await page.screenshot({path:'artifacts/staff.png'});
  }finally{
    await db.staffEvent.deleteMany({where:{actor:{in:ids}}});
    await db.user.deleteMany({where:{id:{in:ids}}});await db.$disconnect();
  }
})
