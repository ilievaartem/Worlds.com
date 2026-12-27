import {test,expect} from '@playwright/test';
test('classic chrome, third person preset and compact yellow chat remain usable',async({page})=>{
  await page.goto('/?play=1');await expect(page.getByTestId('current-room')).toHaveText('Reception');
  await page.getByTestId('classic-view').click();
  await expect(page.getByTestId('camera-mode')).toHaveAttribute('aria-pressed','true');
  const rail=await page.locator('.sidebar').boundingBox();expect(rail!.width).toBe(112);
  await expect(page.getByTestId('chat-messages')).toHaveCSS('background-color','rgb(255, 255, 200)');
  await page.getByTestId('room-search').fill('ChatHall');await page.getByTestId('room-ChatHall').click();
  await expect(page.getByTestId('current-room')).toHaveText('ChatHall');
  await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready','true');
  await page.screenshot({path:'artifacts/classic-desktop.png'});
});

test('right rail menu stays inside the rail and leaves chat and viewport unobstructed',async({page})=>{
  await page.setViewportSize({width:1024,height:600});await page.goto('/?play=1');
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  const boxes=await page.locator('.sidebar,.menubar,.viewport').evaluateAll(nodes=>nodes.map(n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom};}));
  const [viewport,rail,menu]=boxes;
  expect(menu.x).toBeGreaterThanOrEqual(rail.x);
  expect(menu.right).toBeLessThanOrEqual(rail.right);
  expect(menu.bottom).toBeLessThanOrEqual(rail.bottom);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByTestId('settings').click();await expect(page.getByTestId('info-dialog')).toBeVisible();
  await page.keyboard.press('Escape');await expect(page.getByTestId('settings')).toBeFocused();
  await expect(page.getByTestId('chat-input')).toBeVisible();
  expect(viewport.right).toBeLessThanOrEqual(rail.x+1);
});

test('mobile menu, room search and chat remain reachable without page overflow',async({page})=>{
  await page.setViewportSize({width:390,height:844});await page.goto('/?play=1');
  await expect(page.getByTestId('current-room')).toHaveText('Reception');
  await page.getByTestId('toggle-rooms').click();
  await page.getByTestId('room-search').fill('ChatHall');await page.getByTestId('room-ChatHall').click();
  await expect(page.getByTestId('current-room')).toHaveText('ChatHall');
  await expect(page.locator('.sidebar')).toBeHidden();
  await page.getByTestId('toggle-rooms').click();await page.getByTestId('settings').click();
  await expect(page.getByTestId('info-dialog')).toBeVisible();await page.getByTestId('close-dialog').click();
  await page.getByTestId('toggle-rooms').click();
  await expect(page.getByTestId('chat-input')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.screenshot({path:'artifacts/classic-mobile-v08.png'});
});
