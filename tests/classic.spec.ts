import {test,expect} from '@playwright/test';
test('classic chrome, third person preset and compact yellow chat remain usable',async({page})=>{
  await page.goto('/');await expect(page.getByTestId('current-room')).toHaveText('Reception');
  await page.getByTestId('classic-view').click();
  await expect(page.getByTestId('camera-mode')).toHaveAttribute('aria-pressed','true');
  const rail=await page.locator('.sidebar').boundingBox();expect(rail!.width).toBe(112);
  await expect(page.getByTestId('chat-messages')).toHaveCSS('background-color','rgb(255, 255, 200)');
  await page.getByTestId('room-search').fill('ChatHall');await page.getByTestId('room-ChatHall').click();
  await expect(page.getByTestId('current-room')).toHaveText('ChatHall');
  await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready','true');
  await page.screenshot({path:'artifacts/classic-desktop.png'});
});
