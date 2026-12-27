import {test,expect,type Page} from '@playwright/test';

async function mediaScene(page:Page, directional=false, flipped=false) {
  const frames=['red','blue','lime','yellow'].map(color=>`/imported/media-${color}.svg`);
  await page.route('**/imported/media-*.svg',route=>{
    const color=new URL(route.request().url()).pathname.split('media-')[1].split('.')[0];
    return route.fulfill({contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${color}"/></svg>`});
  });
  const objects={
    1:{id:1,type:'Room',name:'Media',children:[2],spawn:10},
    2:{id:2,type:directional?'Hologram':'Rect',flags:1|(flipped?0x180000:0),u:flipped?2:1,v:flipped?3:1,uOff:flipped?.25:0,vOff:flipped?.5:0,textureUrl:frames[0],sideUrls:directional?frames:undefined,material:3,
      matrix:[300,0,0,0,0,1,0,0,0,0,300,0,directional?0:-150,0,directional?150:0,1]},
    3:{id:3,type:'Material',textureUrl:frames[0]},10:{id:10,type:'Point3',xyz:[0,-500,120]},
  };
  const data={name:'Media',defaultRoom:'Media',rooms:[{id:1,name:'Media'}],graph:{root:1,objects,versions:{}},models:{},report:{},
    textureAnimations:directional?{}:{[frames[0]]:{frames:frames.slice(0,3),durations:[140,240,180],loop:0,format:'GIF'}}};
  await page.route('**/__media-test',route=>route.fulfill({contentType:'text/html',body:`<div id="host" data-testid="media" style="width:800px;height:500px"></div><script type="module">
    import {WorldViewer} from '/src/WorldViewer.ts';window.viewer=new WorldViewer(document.getElementById('host'),${JSON.stringify(data)},{stats:()=>{},portal:()=>{},status:()=>{}});window.viewer.setWalking(false);window.viewer.setRoom(1);
    </script>`}));
  await page.goto('/__media-test');
  await expect(page.getByTestId('media')).toHaveAttribute('data-assets-ready','true');
}

test('duration boundaries and finite image loops retain their original timing',async({page})=>{
  await page.goto('/?play=1');
  const frames=await page.evaluate(async()=>{
    const {textureFrame}=await import('/src/textureAnimation.ts');
    const seq={frames:['a','b','c'],durations:[70,210,130],loop:2,format:'GIF'};
    return [...[0,69,70,279,280,409,410,820,1229,1230,2000].map(t=>textureFrame(seq,t)),textureFrame({...seq,loop:-1},410)];
  });
  expect(frames).toEqual([0,0,1,1,2,2,0,0,2,2,2,2]);
});

test('animated material advances, pauses without jumping, then resumes',async({page})=>{
  await mediaScene(page);
  const state=()=>page.evaluate(()=>{const v=(window as any).viewer,material=v.active.meshes[0].material,b=v.animatedMaterials.get(material);return {elapsed:b.elapsed,index:b.index,source:material.map.image.src};});
  await expect.poll(async()=>(await state()).index).toBe(1);
  await page.evaluate(()=>(window as any).viewer.setAnimations(false));
  const paused=await state();
  await page.waitForTimeout(300);
  expect(await state()).toEqual(paused);
  await page.screenshot({path:'artifacts/animated-texture-paused.png'});
  await page.evaluate(()=>(window as any).viewer.setAnimations(true));
  await expect.poll(async()=>(await state()).elapsed).toBeGreaterThan(paused.elapsed+100);
  await expect.poll(async()=>(await state()).index).toBe(2);
  await page.screenshot({path:'artifacts/animated-texture-next.png'});
});

test('hologram images change by viewing direction even while time is paused',async({page})=>{
  await mediaScene(page,true);
  await page.evaluate(()=>(window as any).viewer.setAnimations(false));
  for (const [position,index] of [[[0,-500,120],0],[[500,0,120],1],[[0,500,120],2],[[-500,0,120],3]] as const) {
    await page.evaluate(position=>(window as any).viewer.setPose(position,0,0),position);
    await expect.poll(()=>page.evaluate(()=>(window as any).viewer.active.meshes[0].userData.side)).toBe(index);
  }
});

test('native surface flip flags and tiled offsets preserve UV orientation',async({page})=>{
  await mediaScene(page,false,true);
  const uv=await page.evaluate(()=>{
    const v=(window as any).viewer;
    return Array.from(v.active.meshes[0].geometry.getAttribute('uv').array);
  });
  expect(uv).toEqual([2.5,1.5,.5,1.5,.5,4.5,2.5,1.5,.5,4.5,2.5,4.5]);
});
