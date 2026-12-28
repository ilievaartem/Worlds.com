import {chromium} from '@playwright/test';

const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try {
  for(const path of ['/guide/','/']){
    const page=await browser.newPage({viewport:{width:390,height:844}});
    await page.addInitScript(()=>{
      new PerformanceObserver(list=>{
        const metric=list.getEntries().at(-1);
        if(metric)document.documentElement.dataset.lcp=String(metric.startTime);
      }).observe({type:'largest-contentful-paint',buffered:true});
    });
    await page.goto(new URL(path,process.env.BASE_URL||'http://realtime:5174').href);
    if(path==='/')await page.getByTestId('play').waitFor({timeout:45000});
    await page.waitForTimeout(1200);
    const metrics=await page.evaluate(()=>({
      lcpMs:document.documentElement.dataset.lcp??null,
      fcpMs:performance.getEntriesByName('first-contentful-paint')[0]?.startTime??null,
      resources:performance.getEntriesByType('resource').length
    }));
    console.log(path,JSON.stringify(metrics));
    await page.close();
  }
}finally{await browser.close()}
