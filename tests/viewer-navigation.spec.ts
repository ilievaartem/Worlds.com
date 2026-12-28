import { test, expect, type Page } from '@playwright/test';

/** Small synthetic rooms isolate navigation regressions from the large archive.
 * This is test data only; the app continues to render the imported original. */
async function fixture(page: Page, options: { canopy?:boolean; wall?: boolean; door?: boolean; portal?: boolean } = {}) {
  page.on('pageerror', error => console.error(`Navigation fixture: ${error.message}`));
  const matrix = (sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0) => [sx,0,0,0,0,sy,0,0,0,0,sz,0,x,y,z,1];
  const objects: Record<number, unknown> = {
    1: { id:1, type:'Room', name:'Fixture', children:[2, ...(options.canopy?[4]:[]), ...(options.wall ? [3] : []), ...(options.door || options.portal ? [20] : [])], spawn:10 },
    2: { id:2, type:'RectPatch', flags:3, matrix:matrix(1,1,1,-1000,-1000,0), xDim:2000, yDim:2000, heights:[0,0,0,0] },
    4: { id:4,type:'RectPatch',flags:3,matrix:matrix(1,1,1,-120,70,111),xDim:240,yDim:200,heights:[0,0,0,0] },
    3: { id:3, type:'Rect', flags:3, matrix:matrix(1000,1,500,-500,-150,0) },
    10:{ id:10, type:'Point3', xyz:[0,0,120] },
    20:{ id:20, type:options.door?'AnimatingDoor':'Portal', flags:3, name:'Door', matrix:matrix(400,1,300,-200,0,0), farRoom:'Other', farPortal:30, start:21, end:22, perFrame:100 },
    21:{ id:21, type:'Point3', xyz:[-.1,-100,0] },
    22:{ id:22, type:'Point3', xyz:[1.1,100,1] },
    30:{ id:30, type:'Portal', flags:3, name:'Return', matrix:matrix(400,1,300,-200,0,0), farRoom:'Fixture', farPortal:20 },
    40:{ id:40, type:'Room', name:'Other', children:[30], spawn:10 },
  };
  const data = { name:'Navigation fixture', defaultRoom:'Fixture', rooms:[{id:1,name:'Fixture'},{id:40,name:'Other'}],
    graph:{root:1,objects,versions:{}}, models:{},report:{}, avatars:[{id:'one',label:'One',url:'/imported/navigation-avatar.svg',aspect:.6},{id:'two',label:'Two',url:'/imported/navigation-avatar.svg',aspect:1}] };
  await page.route('**/imported/navigation-avatar.svg', route => route.fulfill({ contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="90" height="150"><rect x="10" y="10" width="70" height="130" rx="25" fill="#ffd047"/><rect x="25" y="110" width="40" height="25" fill="#0000ff"/><circle cx="30" cy="50" r="7"/><circle cx="60" cy="50" r="7"/></svg>' }));
  await page.route('**/__viewer-test', route => route.fulfill({ contentType:'text/html', body:`<!doctype html><html><body style="margin:0"><div id="host" data-testid="fixture" style="width:900px;height:600px"></div><script type="module">
    import {WorldViewer} from '/src/WorldViewer.ts';
    const host=document.getElementById('host');
    window.viewer=new WorldViewer(host,${JSON.stringify(data)},{stats:s=>{window.lastStats=s},portal:(name,id)=>{window.lastPortal={name,id}},status:()=>{}});
    ${options.door ? 'window.viewer.setAnimations(false);' : ''}
    window.viewer.setRoom(1);
    </script></body></html>` }));
  await page.goto('/__viewer-test');
  await expect(page.getByTestId('fixture')).toHaveAttribute('data-assets-ready','true');
  await expect(page.getByTestId('world-canvas')).toBeVisible();
}

test('crouch passes under a low canopy and only stands after clearing it',async({page})=>{
  await fixture(page,{canopy:true});
  await page.evaluate(()=>{
    const v=(window as any).viewer;
    v.setModern(true);v.setPose([0,0,120],0,0);v.focus();
  });
  const y=()=>page.evaluate(()=>(window as any).viewer.getPose().position[1]);
  await page.keyboard.down('w');
  await expect.poll(y).toBeGreaterThan(30);
  await page.waitForTimeout(300);
  expect(await y()).toBeLessThan(71);
  await page.keyboard.down('z');
  await expect.poll(y,{intervals:[50,100]}).toBeGreaterThan(110);
  await page.keyboard.up('w');await page.keyboard.up('z');
  await page.waitForTimeout(350);
  await expect(page.getByTestId('fixture')).toHaveAttribute('data-crouched','true');
  await page.keyboard.down('w');
  await expect.poll(y).toBeGreaterThan(300);
  await page.keyboard.up('w');
  await expect(page.getByTestId('fixture')).toHaveAttribute('data-crouched','false');
});

test('hold interaction offers separate sensors and rejects stale out-of-reach choices',async({page})=>{
  await fixture(page,{wall:true});
  await page.evaluate(()=>{
    const v=(window as any).viewer;
    const o=v.data.graph.objects;
    o[3].handlers=[101,102];
    o[101]={id:101,type:'ClickSensor',actions:[111]};
    o[102]={id:102,type:'ClickSensor',actions:[112]};
    o[111]={id:111,name:'Read'};o[112]={id:112,name:'Listen'};
    v.callbacks.choose=(items:unknown[])=>{v.options=items};
    v.runtime.trigger=(ids:number[])=>{v.activated=ids};
    v.setModern(true);v.setCameraMode('first');v.setPose([0,-290,120],0,0);v.focus();
  });
  await page.keyboard.down('e');
  await expect.poll(()=>page.evaluate(()=>(window as any).viewer.options?.length)).toBe(2);
  await page.keyboard.up('e');
  const result=await page.evaluate(()=>{
    const v=(window as any).viewer;
    v.options[0].run();
    const first=v.activated;
    v.setPose([0,-850,120],0,0);
    v.options[1].run();
    return [first,v.activated];
  });
  expect(result).toEqual([[111],[111]]);
});

test('a missing paired portal never resolves to an unnamed background object', async ({page}) => {
  await fixture(page, { portal: true });
  const room = await page.evaluate(() => {
    const viewer = (window as any).viewer;
    viewer.data.graph.objects[20].farPortal = 99999;
    viewer.data.graph.objects[40].background = 60;
    viewer.data.graph.objects[60] = { id: 60, type: 'RoomEnvironment', children: [] };
    viewer.views.delete(40);
    viewer.goPortal(20);
    return viewer.currentRoomId;
  });
  expect(room).toBe(1);
});

test('a live portal shows its destination background instead of the opaque return surface', async ({page}) => {
  await fixture(page, { portal: true });
  await page.evaluate(() => (window as any).viewer.setPose([0, -300, 120], 0, 0));
  await expect(page.getByTestId('fixture')).toHaveAttribute('data-portal-views', /[1-9]/);
  const maximum = await page.evaluate(() => {
    const viewer = (window as any).viewer;
    const target = viewer.portalTargets.get('20');
    const pixel = new Uint8Array(4);
    let maximum = 0;
    for (const x of [.3, .5, .7]) for (const y of [.3, .5, .7]) {
      viewer.renderer.readRenderTargetPixels(target, Math.floor(target.width * x), Math.floor(target.height * y), 1, 1, pixel);
      maximum = Math.max(maximum, pixel[0], pixel[1], pixel[2]);
    }
    return maximum;
  });
  expect(maximum).toBeLessThan(30);
});

test('a planar mirror reflects a coloured wall behind the camera', async ({page}) => {
  await fixture(page);
  await page.evaluate(() => {
    const v=(window as any).viewer, objects=v.data.graph.objects;
    const matrix=(sx:number,sz:number,y:number)=>[sx,0,0,0,0,1,0,0,0,0,sz,0,-sx/2,y,0,1];
    objects[70]={id:70,type:'Mirror',flags:3,matrix:matrix(400,300,0)};
    const wall=matrix(-2000,1000,-600);wall[5]=-1;
    objects[71]={id:71,type:'Rect',flags:1,matrix:wall,material:72};
    objects[72]={id:72,type:'Material',color:[255,0,0]};
    objects[1].children.push(70,71);v.views.delete(1);v.setRoom(1);v.setPose([0,-300,120],0,0);
  });
  await expect.poll(()=>page.evaluate(()=>{
    const v=(window as any).viewer, mirror=[...v.mirrors][0] as any;
    const pixel=new Uint16Array(4);v.renderer.readRenderTargetPixels(mirror.getRenderTarget(),64,450,1,1,pixel);return Array.from(pixel);
  })).toEqual([15360,0,0,15360]);
  await page.screenshot({path:'artifacts/classic-mirror.png'});
});

test('three scaled mirrors all update and include the separate room background', async ({page}) => {
  await fixture(page);
  await page.evaluate(() => {
    const v=(window as any).viewer,objects=v.data.graph.objects;
    objects[1].sky=0x00ff00;
    for (let i=0;i<3;i++) {
      const id=70+i;
      objects[id]={id,type:'Mirror',flags:3,matrix:[180,0,0,0,0,1,0,0,0,0,300,0,(i-1)*200-90,0,0,1]};
      objects[1].children.push(id);
    }
    v.views.delete(1);v.setRoom(1);v.setPose([0,-500,120],0,0);
  });
  await expect.poll(()=>page.evaluate(()=>{
    const v=(window as any).viewer;
    return [...v.mirrors].filter((m:any)=>m.parent?.parent===v.root).map((mirror:any)=>{
      const pixel=new Uint16Array(4);v.renderer.readRenderTargetPixels(mirror.getRenderTarget(),64,450,1,1,pixel);return Array.from(pixel);
    });
  })).toEqual([[0,15360,0,15360],[0,15360,0,15360],[0,15360,0,15360]]);
  expect(await page.evaluate(()=>{const v=(window as any).viewer;return {target:v.renderer.getRenderTarget(),planes:v.renderer.clippingPlanes.length,depth:v.mirrorDepth};})).toEqual({target:null,planes:0,depth:0});
});

test('a rotated and sheared mirror keeps a correct reflected plane', async ({page}) => {
  await fixture(page);
  await page.evaluate(async () => {
    const v=(window as any).viewer,objects=v.data.graph.objects,Matrix=v.root.matrix.constructor;
    const rotation=new Matrix().makeRotationZ(Math.PI/5);
    const mirror=new Matrix().set(400,0,50,-200, 0,1,0,0, 0,0,300,0, 0,0,0,1);
    const wall=new Matrix().set(-2000,0,0,1000, 0,-1,0,-600, 0,0,1000,0, 0,0,0,1);
    objects[70]={id:70,type:'Mirror',flags:3,matrix:rotation.clone().multiply(mirror).toArray()};
    objects[71]={id:71,type:'Rect',flags:1,matrix:rotation.clone().multiply(wall).toArray(),material:72};
    objects[72]={id:72,type:'Material',color:[255,0,0]};objects[1].children.push(70,71);
    const eye=v.camera.position.clone().set(0,-300,120).applyMatrix4(rotation);
    v.views.delete(1);v.setRoom(1);v.setPose(eye.toArray(),Math.PI/5,0);
  });
  await expect.poll(()=>page.evaluate(()=>{
    const v=(window as any).viewer,mirror=[...v.mirrors].find((m:any)=>m.parent?.parent===v.root) as any;
    const pixel=new Uint16Array(4);v.renderer.readRenderTargetPixels(mirror.getRenderTarget(),64,450,1,1,pixel);return Array.from(pixel);
  })).toEqual([15360,0,0,15360]);
});

test('native self-connected mirrored portals reflect and cannot teleport the player', async ({page}) => {
  await fixture(page,{portal:true});
  await page.evaluate(()=>{
    const v=(window as any).viewer,objects=v.data.graph.objects;
    objects[20].flags|=4;objects[20].farPortal=20;objects[20].farRoom='Fixture';objects[1].sky=0x00ff00;
    v.views.delete(1);v.setRoom(1);v.setPose([0,-300,120],0,0);
  });
  expect(await page.evaluate(()=>{const v=(window as any).viewer;return {mirrors:v.mirrors.size,portals:v.getPortals().length};})).toEqual({mirrors:1,portals:0});
  await expect.poll(()=>page.evaluate(()=>{
    const v=(window as any).viewer,mirror=[...v.mirrors][0] as any;
    const pixel=new Uint16Array(4);v.renderer.readRenderTargetPixels(mirror.getRenderTarget(),64,450,1,1,pixel);return Array.from(pixel);
  })).toEqual([0,15360,0,15360]);
  expect(await page.evaluate(()=>{
    const v=(window as any).viewer,mirror=[...v.mirrors][0] as any,pixel=new Uint16Array(4);
    v.renderer.readRenderTargetPixels(mirror.getRenderTarget(),256,256,1,1,pixel);
    return {avatarInReflection:pixel[0]>0,visible:v.selfRoot.visible,opacity:v.selfRoot.children[0].material.opacity};
  })).toEqual({avatarInReflection:true,visible:false,opacity:0});
  await page.evaluate(()=>(window as any).viewer.setKey('KeyW',true));await page.waitForTimeout(1000);
  await page.evaluate(()=>(window as any).viewer.stopMovement());
  expect(await page.evaluate(()=>(window as any).viewer.currentRoomId)).toBe(1);
});

test('a reflection includes a portal behind the player and restores portal materials', async ({page}) => {
  await fixture(page,{portal:true});
  await page.evaluate(()=>{
    const v=(window as any).viewer,o=v.data.graph.objects;
    o[1].sky=0xff0000;o[40].sky=0x0000ff;
    o[20].matrix=[-2000,0,0,0,0,-1,0,0,0,0,1000,0,1000,-600,0,1];
    o[70]={id:70,type:'Mirror',flags:3,matrix:[400,0,0,0,0,1,0,0,0,0,300,0,-200,0,0,1]};
    o[1].children.push(70);v.views.clear();v.setRoom(1);v.setPose([0,-300,120],0,0);
  });
  await expect.poll(()=>page.evaluate(()=>{
    const v=(window as any).viewer,mirror=[...v.mirrors].find((m:any)=>m.parent?.parent===v.root) as any,pixel=new Uint16Array(4);
    v.renderer.readRenderTargetPixels(mirror.getRenderTarget(),64,400,1,1,pixel);return Array.from(pixel);
  })).toEqual([0,0,15360,15360]);
  expect(await page.evaluate(()=>{const v=(window as any).viewer;return {target:v.renderer.getRenderTarget(),planes:v.renderer.clippingPlanes.length};})).toEqual({target:null,planes:0});
});

test('a native mirror seen through a portal updates with the destination background',async({page})=>{
  await fixture(page,{portal:true});
  await page.evaluate(()=>{
    const v=(window as any).viewer,o=v.data.graph.objects;
    o[1].sky=0x0000ff;o[40].sky=0x00ff00;
    o[70]={id:70,type:'Portal',farPortal:70,farRoom:'Other',flags:7,matrix:[-1000,0,0,0,0,-1,0,0,0,0,500,0,500,-200,0,1]};
    o[40].children.push(70);v.views.clear();v.setRoom(1);v.setPose([0,-300,120],0,0);
  });
  await expect.poll(()=>page.evaluate(()=>{
    const v=(window as any).viewer,mirror=[...v.mirrors][0] as any;
    if(!mirror)return [];
    const pixel=new Uint16Array(4);v.renderer.readRenderTargetPixels(mirror.getRenderTarget(),64,450,1,1,pixel);return Array.from(pixel);
  })).toEqual([0,15360,0,15360]);
  await expect.poll(()=>page.evaluate(()=>{
    const v=(window as any).viewer,target=v.portalTargets.get('20');if(!target)return [];
    const pixel=new Uint8Array(4);v.renderer.readRenderTargetPixels(target,Math.floor(target.width/2),Math.floor(target.height/2),1,1,pixel);return Array.from(pixel);
  })).toEqual([0,255,0,255]);
});

test('reflection restores an offscreen viewport at high device pixel ratio',async({page})=>{
  await fixture(page);
  const state=await page.evaluate(()=>{
    const v=(window as any).viewer,o=v.data.graph.objects;
    o[70]={id:70,type:'Mirror',flags:3,matrix:[400,0,0,0,0,1,0,0,0,0,300,0,-200,0,0,1]};
    o[1].children.push(70);v.views.delete(1);v.setRoom(1);v.setPose([0,-300,120],0,0);
    const mirror=[...v.mirrors][0] as any,target=new (mirror.getRenderTarget().constructor)(320,180);
    v.renderer.setPixelRatio(2);v.renderer.setRenderTarget(target);
    const vector=()=>({copy:(p:any)=>[p.x,p.y,p.z,p.w]});
    const before=v.renderer.getCurrentViewport(vector());
    mirror.onBeforeRender(v.renderer,v.scene,v.viewCamera);
    const after=v.renderer.getCurrentViewport(vector());
    const targetRestored=v.renderer.getRenderTarget()===target;
    v.renderer.setRenderTarget(null);v.renderer.setPixelRatio(1);target.dispose();
    return {before,after,targetRestored};
  });
  expect(state).toEqual({before:[0,0,320,180],after:[0,0,320,180],targetRestored:true});
});

test('bitmap avatars render their head above their feet with native world UVs',async({page})=>{
  await fixture(page);
  await page.evaluate(()=>{const v=(window as any).viewer;v.setCameraMode('third');v.setThirdPersonDistance(400);});
  const pixels=await page.evaluate(async()=>{
    const v=(window as any).viewer,sprite=v.selfRoot.children[0];
    v.renderer.clear();v.renderer.render(v.scene,v.viewCamera);
    const image=new Image();image.src=v.renderer.domElement.toDataURL();await image.decode();
    const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
    const ctx=canvas.getContext('2d')!;ctx.drawImage(image,0,0);
    const up=v.camera.position.clone().setFromMatrixColumn(v.viewCamera.matrixWorld,1);
    return [.3,-.3].map(offset=>{
      const point=sprite.getWorldPosition(v.camera.position.clone()).addScaledVector(up,sprite.scale.y*offset).project(v.viewCamera);
      return Array.from(ctx.getImageData(Math.round((point.x+1)*image.width/2),Math.round((1-point.y)*image.height/2),1,1).data);
    });
  });
  expect(pixels[0][0]).toBeGreaterThan(200);expect(pixels[0][1]).toBeGreaterThan(150);expect(pixels[0][2]).toBeLessThan(100);
  expect(pixels[1][2]).toBeGreaterThan(200);expect(pixels[1][0]).toBeLessThan(80);
});

test('an authored spawn outside its floor is repaired without changing source coordinates',async({page})=>{
  await fixture(page);
  const state=await page.evaluate(()=>{
    const v=(window as any).viewer;v.data.graph.objects[10].xyz=[4000,4000,120];v.resetCamera();
    return {position:v.getPose().position,source:v.data.graph.objects[10].xyz,adjusted:v.host.dataset.spawnAdjusted};
  });
  expect(Math.abs(state.position[0])).toBeLessThan(1000);expect(Math.abs(state.position[1])).toBeLessThan(1000);
  expect(state.position[2]).toBeCloseTo(120);expect(state.source).toEqual([4000,4000,120]);expect(state.adjusted).toBe('true');
});

test('third person shows the selected original billboard without moving the logical player', async ({page}) => {
  await fixture(page);
  const before = await page.evaluate(() => (window as any).viewer.getPose());
  await page.evaluate(() => (window as any).viewer.setCameraMode('third'));
  await expect(page.getByTestId('fixture')).toHaveAttribute('data-camera-mode','third');
  await expect(page.getByTestId('fixture')).toHaveAttribute('data-self-avatar-visible','true');
  expect(await page.evaluate(() => (window as any).viewer.getPose())).toEqual(before);
  await page.evaluate(() => { (window as any).viewer.setSelfAvatar('two'); (window as any).viewer.setSelfGesture('wave'); });
  await expect(page.getByTestId('fixture')).toHaveAttribute('data-self-avatar','two');
  await page.screenshot({path:'artifacts/navigation-third-person.png'});
  await page.evaluate(() => (window as any).viewer.setCameraMode('first'));
  await expect(page.getByTestId('fixture')).toHaveAttribute('data-self-avatar-visible','false');
  expect(await page.evaluate(() => (window as any).viewer.getPose())).toEqual(before);
});

test('chase camera stops before walls and hides the avatar when it must collapse close to the eye', async ({page}) => {
  await fixture(page,{wall:true});
  await page.evaluate(() => (window as any).viewer.setCameraMode('third'));
  await expect.poll(async () => Number(await page.getByTestId('fixture').getAttribute('data-camera-distance'))).toBeLessThan(160);
  // The compressed view must fade the full-size sprite instead of filling the screen.
  await expect.poll(async () => Number(await page.getByTestId('fixture').getAttribute('data-self-avatar-opacity'))).toBeLessThan(1);
  await page.evaluate(() => (window as any).viewer.setPose([0,-135,120],0,0));
  await expect(page.getByTestId('fixture')).toHaveAttribute('data-self-avatar-visible','false');
  const pose=await page.evaluate(() => (window as any).viewer.getPose());
  expect(pose.position[0]).toBeCloseTo(0);expect(pose.position[1]).toBeCloseTo(-135);expect(pose.position[2]).toBeCloseTo(120);
});

test('camera options clamp invalid ranges and saved poses reject non-finite or out-of-bounds coordinates', async ({page}) => {
  await fixture(page);
  await page.evaluate(() => { (window as any).viewer.setWalking(false); (window as any).viewer.setFieldOfView(1000); });
  await expect(page.getByTestId('fixture')).toHaveAttribute('data-field-of-view','100');
  await page.evaluate(() => (window as any).viewer.setFieldOfView(0));
  await expect(page.getByTestId('fixture')).toHaveAttribute('data-field-of-view','45');
  const result=await page.evaluate(() => {
    const viewer=(window as any).viewer, original=viewer.getPose();
    const rejected=[viewer.setPose([0,NaN,0]),viewer.setPose([0,0,Infinity]),viewer.setPose([1e9,0,0]),viewer.setPose([0,0])];
    const unchanged=JSON.stringify(viewer.getPose())===JSON.stringify(original);
    const accepted=viewer.setPose([10,20,180],Math.PI*7,100);
    return {rejected,unchanged,accepted,pose:viewer.getPose()};
  });
  expect(result.rejected).toEqual([false,false,false,false]);expect(result.unchanged).toBeTruthy();expect(result.accepted).toBeTruthy();
  expect(result.pose.position).toEqual([10,20,180]);expect(Math.abs(result.pose.yaw)).toBeLessThanOrEqual(Math.PI);expect(result.pose.pitch).toBe(1.4);
});

test('a chase camera stops before an open portal without teleporting the logical player', async ({page}) => {
  await fixture(page,{portal:true});
  await page.evaluate(() => { const viewer=(window as any).viewer;viewer.setPose([0,80,120],0,0);viewer.setCameraMode('third'); });
  const host=page.getByTestId('fixture');
  await expect.poll(async () => Number(await host.getAttribute('data-camera-distance'))).toBeLessThan(100);
  await expect.poll(async () => Number(await host.getAttribute('data-camera-distance'))).toBeGreaterThan(30);
  const state=await page.evaluate(() => ({pose:(window as any).viewer.getPose(),room:(window as any).viewer.currentRoomId}));
  expect(state.room).toBe(1);expect(state.pose.position[0]).toBeCloseTo(0);expect(state.pose.position[1]).toBeCloseTo(80);expect(state.pose.position[2]).toBeCloseTo(120);
});

test('closed animated doors cannot be bypassed by portal crossing, then open and allow passage', async ({page}) => {
  await fixture(page,{door:true});
  await page.evaluate(() => { const viewer=(window as any).viewer;viewer.setAnimations(false);viewer.setPose([0,-2,120],0,0); });
  await page.waitForTimeout(400); // Let the arrival cooldown expire while the closed door stays frozen.
  await page.evaluate(() => (window as any).viewer.setKey('KeyW',true));
  await page.waitForTimeout(120);
  expect(await page.evaluate(() => (window as any).viewer.currentRoomId)).toBe(1);
  await page.evaluate(() => (window as any).viewer.setAnimations(true));
  await expect.poll(() => page.evaluate(() => (window as any).viewer.currentRoomId)).toBe(40);
  expect(await page.evaluate(() => (window as any).lastPortal)).toEqual({name:'Other',id:40});
});

test('cancelled pointer dragging stops changing the view and stopping movement releases every held key', async ({page}) => {
  await fixture(page);
  const canvas=page.getByTestId('world-canvas'),box=(await canvas.boundingBox())!;
  await page.mouse.move(box.x+400,box.y+200);await page.mouse.down();await page.mouse.move(box.x+470,box.y+220,{steps:10});
  const moved=await page.evaluate(() => (window as any).viewer.getPose());expect(Math.abs(moved.yaw)).toBeGreaterThan(.1);
  await canvas.dispatchEvent('pointercancel');
  await page.mouse.move(box.x+600,box.y+300,{steps:10});await page.mouse.up();
  expect(await page.evaluate(() => (window as any).viewer.getPose())).toEqual(moved);
  await page.evaluate(() => { const viewer=(window as any).viewer;viewer.setKey('KeyW',true);viewer.stopMovement(); });
  const stopped=await page.evaluate(() => (window as any).viewer.getPose());
  await page.waitForTimeout(120);
  expect(await page.evaluate(() => (window as any).viewer.getPose())).toEqual(stopped);
});

test('walking through a portal keeps movement and clears it on blur',async({page})=>{
 await fixture(page,{portal:true});
 await page.evaluate(()=>{
   const v=(window as any).viewer;
   v.setModern(true);v.setPose([0,-20,120],0,0);v.focus();
 });
 await page.waitForTimeout(410);
 await page.keyboard.down('w');
 await expect.poll(()=>page.evaluate(()=>(window as any).viewer.currentRoomId)).toBe(40);
 expect(await page.evaluate(()=>(window as any).viewer.keys.has('KeyW'))).toBe(true);
 await page.evaluate(()=>window.dispatchEvent(new Event('blur')));
 expect(await page.evaluate(()=>(window as any).viewer.keys.size)).toBe(0);
 await page.keyboard.up('w');
});

test('classic click and modern interact select the same visible player',async({page})=>{
 await fixture(page);
 await page.evaluate(()=>{
   const w=window as any,v=w.viewer;
   v.callbacks.player=(id:string)=>w.selected=id;
   v.setPose([0,0,120],0,0);
   v.setPeers([{id:'b',name:'Bob',roomId:1,avatarId:'one',position:[0,200,120],yaw:0}],null);
   v.focus();
 });
 await page.getByTestId('world-canvas').click({position:{x:450,y:300}});
 await expect.poll(()=>page.evaluate(()=>(window as any).selected)).toBe('b');
 await page.evaluate(()=>{const w=window as any;w.selected='';w.viewer.setModern(true);w.viewer.focus()});
 await page.keyboard.press('e');
 await expect.poll(()=>page.evaluate(()=>(window as any).selected)).toBe('b');
});
