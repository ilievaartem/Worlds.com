import {test,expect} from '@playwright/test';
import {gestureSeconds} from '../src/gestureClock';

test('animation phase follows server time and speed, including late arrivals',()=>{
  expect(gestureSeconds(1000,1.5,3000)).toBe(3);
  expect(gestureSeconds(1000,.75,3000)).toBe(1.5);
  expect(gestureSeconds(3000,1.25,2000)).toBe(0);
});

test('mouse shortcuts are conflict checked, persistent, scoped to the canvas and individually resettable',async({page})=>{
  test.setTimeout(110000);
  const ui=(id:string)=>page.getByTestId(id);
  await page.addInitScript(()=>localStorage.setItem('worlds-modern','true'));
  await page.goto('/?play=1');
  await expect(ui('connection-status')).toHaveText('Онлайн',{timeout:45000});
  const settings=async()=>{
    await ui('world-canvas').focus();
    await page.keyboard.press('Escape');
    await ui('pause-keys').click();
  };
  await settings();
  await ui('bind-KeyG1').click({button:'middle'});
  await expect(ui('bind-KeyG1')).toHaveValue('M3');
  await ui('bind-KeyM1').click({button:'middle'});
  await expect(page.getByText('Ця клавіша вже зайнята')).toBeVisible();
  await ui('bindings-save').click();
  await page.reload();
  await expect(ui('connection-status')).toHaveText('Онлайн',{timeout:45000});
  await ui('world-canvas').click({button:'middle'});
  await expect(ui('step-stop')).toBeVisible();
  await page.keyboard.press('Escape');
  await settings();
  await ui('reset-KeyG').click();
  await expect(ui('bind-KeyG1')).toHaveValue('—');
  await ui('bindings-save').click();
  await page.keyboard.press('Escape');
  await ui('resume-play').click();
  await ui('world-canvas').click({button:'middle'});
  await expect(ui('step-stop')).toHaveCount(0);
  await ui('world-canvas').focus();
  await page.keyboard.press('g');
  await expect(ui('step-stop')).toBeVisible();
});
