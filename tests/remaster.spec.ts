import {test,expect} from '@playwright/test';

test('map transitions, wardrobe color, manual states and edition-specific bindings',async({page})=>{
 test.setTimeout(150000);
 const ui=(name:string)=>page.getByTestId(name);
 await page.addInitScript(()=>localStorage.setItem('worlds-modern','true'));
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/?play=1');
 await expect(ui('connection-status')).toHaveText('Online');
 await ui('world-canvas').focus();
 await page.keyboard.press('m');
 await ui('atlas-plus').click();
 await ui('atlas-center').click();
 await ui('hub-AvatarGallery/avatar.world').click();
 await ui('atlas-star').click();
 await page.screenshot({path:'artifacts/atlas.png'});
 await ui('atlas-go').click();
 await expect(ui('current-room')).not.toHaveText('Reception');
 await expect(ui('viewport')).toHaveAttribute('data-assets-ready','true');
 await ui('world-canvas').focus();
 await page.keyboard.press('m');
 await expect(ui('atlas-star')).toHaveAttribute('aria-pressed','true');
 await ui('atlas-back').click();
 await expect(ui('current-room')).toHaveText('Reception');
 await ui('world-canvas').focus();
 await page.keyboard.press('i');
 await ui('select-avatar-3d-paul').click();
 await ui('suit-polar').click();
 await ui('suit-accent').fill('#fe8080');
 await ui('suit-pack').selectOption('none');
 await ui('suit-trousers').selectOption('ember');
 await ui('suit-boots').selectOption('alpine');
 await ui('looks-open').click();
 await ui('look-name').fill('Alpine dusk');
 await ui('look-save').click();
 await ui('suit-off').click();
 await ui('look-load-0').click();
 await expect(ui('suit-pack')).toHaveValue('none');
 await expect(ui('suit-trousers')).toHaveValue('ember');
 await ui('save-profile').click();
 await expect(ui('viewport')).toHaveAttribute('data-suit','suit-polar');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('worlds-profile')!).outfit.accent)).toBe('#fe8080');
 await ui('world-canvas').focus();
 await page.keyboard.press('g');
 await ui('motion-speed').selectOption('1.25');
 await ui('motion-loop').click();
 await expect(ui('step-jive')).toHaveCount(0);
 await page.screenshot({path:'artifacts/emote-wheel.png'});
 await ui('motion-search').fill('Waltz');
 await ui('motion-star').click();
 await ui('motion-collection').selectOption('favorites');
 await ui('step-waltza_0').click();
 await expect(ui('viewport')).toHaveAttribute('data-self-avatar-clip','waltza_0');
 await ui('world-canvas').focus();
 await page.keyboard.press('Enter');
 await ui('chat-input').fill('/away');
 await ui('chat-input').press('Enter');
 await expect(ui('away-return')).toBeVisible();
 await ui('away-return').click();
 await expect(ui('away-return')).toBeHidden();
 await ui('world-canvas').click();
 await page.keyboard.press('Escape');
 await ui('edition-classic').click();
 await ui('pause-keys').click();
 await ui('bind-KeyG1').press('x');
 await ui('bindings-save').click();
 await page.keyboard.press('Escape');
 await ui('resume-play').click();
 await ui('world-canvas').focus();
 await page.keyboard.press('x');
 await expect(ui('step-stop')).toBeVisible();
 expect(errors).toEqual([]);
});

test('both editions fit desktop resolutions',async({page})=>{
 test.setTimeout(140000);
 await page.goto('/?play=1');
 await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready','true');
 for(const edition of ['classic','modern']){
   if(edition==='modern'){
     await page.getByTestId('world-canvas').focus();
     await page.keyboard.press('Escape');
     await page.getByTestId('edition-modern').click();
     await page.getByTestId('resume-play').click();
   }
   for(const [width,height] of [[1280,720],[1366,768],[1920,1080],[2560,1440],[2560,1080]]){
     await page.setViewportSize({width,height});
     await page.waitForTimeout(300);
     expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
     await expect(page.getByTestId('world-canvas')).toBeInViewport();
     await page.screenshot({path:'artifacts/layout-'+edition+'-'+width+'x'+height+'.jpg'});
   }
 }
});

test('Modern club uses the archived room and renders without shader errors',async({page})=>{
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&/shader|WebGL/i.test(m.text()))errors.push(m.text())});
 await page.addInitScript(()=>localStorage.setItem('worlds-modern','true'));
 await page.goto('/?world=AnimalHouse%2FAHclub.world&room=CLUB');
 await expect(page.getByTestId('current-room')).toHaveText('CLUB');
 await expect(page.getByTestId('viewport')).toHaveAttribute('data-assets-ready','true');
 await page.waitForTimeout(1200);
 await page.screenshot({path:'artifacts/club-modern.png'});
 expect(errors).toEqual([]);
});
