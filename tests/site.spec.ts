import {test,expect} from '@playwright/test';
import {robots,sitemap,siteOrigin} from '../src/site';

test('public indexing requires an explicit origin and lists only editorial pages',()=>{
 const origin=siteOrigin('https://alpha.example.org/');
 expect(()=>siteOrigin('http://localhost:5173')).toThrow();
 expect(()=>siteOrigin('https://alpha.example.org/api')).toThrow();
 expect(robots(origin)).toContain('Sitemap: '+origin+'/sitemap.xml');
 expect(sitemap(origin).match(/<loc>[^<]+/g)).toEqual(['<loc>'+origin+'/','<loc>'+origin+'/guide/']);
 expect(sitemap('')).not.toContain('<loc>');
});

test('private alpha returns complete HTML and preview files without JavaScript',async({browser,baseURL,request})=>{
 const page=await browser.newPage({javaScriptEnabled:false,viewport:{width:390,height:844}});
 const titles=new Set<string>(),descriptions=new Set<string>();
 for(const path of ['/','/guide/']){
   const response=await page.goto(baseURL+path);
   expect(response?.status()).toBe(200);
   await expect(page.locator('h1')).toHaveCount(1);
   await expect(page.locator('h1')).toContainText('worlds.reboot');
   await expect(page.locator('meta[name=robots]')).toHaveAttribute('content',/noindex/);
   await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content',/worlds-share.jpg$/);
   await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content','summary_large_image');
   titles.add(await page.title());
   descriptions.add(await page.locator('meta[name=description]').getAttribute('content')??'');
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   await page.screenshot({path:'artifacts/site-'+(path==='/'?'home':'guide')+'.png'});
 }
 expect(titles.size).toBe(2);expect(descriptions.size).toBe(2);
 await page.close();
 expect(await (await request.get('/robots.txt')).text()).toContain('Disallow: /');
 expect(await (await request.get('/sitemap.xml')).text()).toBe(sitemap(''));
 for(const path of ['/worlds-share.jpg','/reception.webp']){
   const image=await request.get(path);
   expect(image.headers()['content-type']).toMatch(/^image\//);
   expect((await image.body()).length).toBeLessThan(150000);
 }
});

test('guide stays lightweight and the launcher remains usable',async({page})=>{
 test.setTimeout(80000);
 const errors:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 const imports:string[]=[];
 page.on('request',req=>{if(req.url().includes('/imported/'))imports.push(req.url())});
 await page.goto('/guide/');
 await expect(page.getByTestId('guide-home')).toBeVisible();
 expect(imports).toEqual([]);
 await page.getByTestId('guide-home').click();
 await expect(page.getByTestId('play')).toBeEnabled({timeout:45000});
 await expect(page.locator('h1')).toHaveCount(1);
 await page.getByTestId('launch-guide').click();
 await expect(page.getByTestId('guide-home')).toBeVisible();
 expect(errors).toEqual([]);
});
