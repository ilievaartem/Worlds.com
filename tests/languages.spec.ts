import {test,expect} from '@playwright/test';
import {messages} from '../src/messages';

test('translations have unique keys and all eight labels',()=>{
  expect(new Set(messages.map(row=>row[0])).size).toBe(messages.length);
  for(const row of messages){
    expect(row).toHaveLength(8);
    expect(row.every(label=>label.trim().length>0)).toBe(true);
  }
});

test('a fresh browser starts in English',async({page})=>{
  await page.goto('/');
  await expect(page.getByTestId('language-launcher')).toHaveValue('en');
  await expect(page.getByTestId('play')).toContainText('Play');
  await expect(page.locator('html')).toHaveAttribute('lang','en');
});

test('launcher and in-game language switches persist without reconnecting',async({page})=>{
  test.setTimeout(150000);
  const ui=(id:string)=>page.getByTestId(id);
  const errors:string[]=[];
  let joins=0;
  page.on('pageerror',e=>errors.push(e.message));
  page.on('websocket',ws=>ws.on('framesent',e=>{if(String(e.payload).includes('"join"'))joins++}));
  await page.addInitScript(()=>{if(!localStorage.getItem('worlds-language'))localStorage.setItem('worlds-language','"unknown"')});
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await expect(ui('play')).toBeEnabled();
  await expect(ui('language-launcher')).toHaveValue('en');
  await expect(ui('language-launcher').locator('option')).toHaveCount(8);
  for(const [code,label] of Object.entries({uk:'Грати',es:'Jugar',fr:'Jouer','pt-BR':'Jogar','zh-CN':'开始游戏',hi:'खेलें',pl:'Graj',en:'Play'})){
    await ui('language-launcher').selectOption(code);
    await expect(ui('play')).toContainText(label);
    await expect(page.locator('html')).toHaveAttribute('lang',code);
    await expect(ui('play')).toBeInViewport();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await ui('language-launcher').selectOption('uk');
  await page.reload();
  await expect(ui('launch-settings')).toHaveText('Налаштування');
  await ui('language-launcher').selectOption('en');
  await expect(ui('launch-settings')).toHaveText('Settings');
  await page.setViewportSize({width:1366,height:768});
  await ui('launch-modern').click();
  await ui('launch-settings').click();
  await ui('language-settings').selectOption('pl');
  await expect(page.locator('#panel-title')).toHaveText('Ustawienia');
  await ui('close-dialog').click();
  await ui('play').click();
  await expect(ui('connection-status')).toHaveText('Online');
  const before=joins;
  const room=await ui('current-room').innerText();
  await ui('game-menu').click();
  await ui('language-pause').selectOption('en');
  await expect(ui('resume-play')).toContainText('Resume');
  await ui('edition-classic').click();
  await ui('language-pause').selectOption('uk');
  await ui('resume-play').click();
  await expect(ui('connection-status')).toHaveText('Онлайн');
  expect(await ui('current-room').innerText()).toBe(room);
  expect(joins).toBe(before);
  expect(errors).toEqual([]);
});
