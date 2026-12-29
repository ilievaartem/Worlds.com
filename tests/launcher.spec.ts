import {test,expect} from '@playwright/test';

test('preview stays offline, play connects, escape returns to launcher and resume restores room',async({page})=>{
  test.setTimeout(120000);
  const ui=(id:string)=>page.getByTestId(id);
  const errors:string[]=[];
  let joins=0;
  page.on('pageerror',e=>errors.push(e.message));
  page.on('websocket',ws=>ws.on('framesent',e=>{if(String(e.payload).includes('"join"'))joins++}));
  await page.goto('/');
  await expect(ui('play')).toBeEnabled();
  await page.screenshot({path:'artifacts/launch.png'});
  expect(joins).toBe(0);
  await ui('launch-modern').click();
  await expect(ui('viewport')).toHaveAttribute('data-self-avatar-kind','expedition');
  await ui('launch-settings').click();
  await expect(ui('quality')).toHaveValue('auto');
  await page.screenshot({path:'artifacts/settings.png',animations:'disabled'});
  await ui('mouse-mode').selectOption('hybrid');
  await ui('close-dialog').click();
  for(const [width,height] of [[390,844],[768,1024],[2560,1440],[3440,1440],[1366,768],[1920,1080],[1280,720]]){
    await page.setViewportSize({width,height});
    await expect(ui('play')).toBeInViewport();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    if(width===390)await page.screenshot({path:'artifacts/launch-mobile.png'});
  }
  await ui('play').click();
  await expect(ui('connection-status')).toHaveText('Online');
  expect(joins).toBeGreaterThan(0);
  await expect(ui('room-search')).toBeHidden();
  await expect(ui('chat-input')).toBeHidden();
  await page.screenshot({path:'artifacts/modern-hud.png'});
  await page.keyboard.press('Enter');
  await expect(ui('chat-input')).toBeFocused();
  await ui('chat-input').fill('himc');
  await expect(ui('info-dialog')).toBeHidden();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await ui('pause-rooms').click();
  await ui('room-search').fill('ChatHall');
  await ui('room-ChatHall').click();
  await expect(ui('current-room')).toHaveText('ChatHall');
  await ui('toggle-rooms').click();
  await ui('leave-game').click();
  await expect(ui('continue')).toContainText('ChatHall');
  await ui('continue').click();
  await expect(ui('current-room')).toHaveText('ChatHall');
  await expect(ui('connection-status')).toHaveText('Online');
  expect(errors).toEqual([]);
})
