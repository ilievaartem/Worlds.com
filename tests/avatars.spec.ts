import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('all six original models render with joints; original animations change bones and wardrobe changes geometry',async({page})=>{
  test.setTimeout(180000);
  const manifest=JSON.parse(await readFile('public/imported/world.json','utf8'));
  const data={avatars:manifest.avatars,avatarAnimations:manifest.avatarAnimations};
  await page.route('**/__avatar-stage',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html><body style="margin:0;background:#d8e1da"><div id="stage" style="width:800px;height:600px"></div><script type="module">
    import * as THREE from '/node_modules/.vite/deps/three.js';
    import {AvatarAssets} from '/src/AvatarActor.ts';
    window.assets=new AvatarAssets(${JSON.stringify(data)});window.THREE=THREE;
    window.scene=new THREE.Scene();scene.background=new THREE.Color(0xd8e1da);window.renderer=new THREE.WebGLRenderer({antialias:true});renderer.setSize(800,600);document.getElementById('stage').append(renderer.domElement);
    window.camera=new THREE.PerspectiveCamera(33,800/600,1,2000);camera.position.set(0,100,380);camera.lookAt(0,87,0);
    const loader=new THREE.TextureLoader();window.loads=[];window.texture=url=>{let done;loads.push(new Promise(r=>done=r));const t=loader.load(url,()=>done());t.colorSpace=THREE.SRGBColorSpace;t.flipY=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;return t;};
    let last=0;function draw(t){if(window.actor)actor.update(Math.min(.05,(t-(last||t))/1000));last=t;renderer.render(scene,camera);requestAnimationFrame(draw)}requestAnimationFrame(draw);
    window.choose=async(id,outfit={})=>{window.actor?.dispose();window.actor=await assets.actor(assets.data.avatars.find(a=>a.id===id),outfit,texture);scene.add(actor.object);await actor.play('idle');await Promise.all(loads);};
    </script></body></html>`}));
  await page.goto('/__avatar-stage');
  await page.waitForFunction(()=>!!(window as any).choose);
  for(const name of ['tre','simon','paul','jing','julie','roxanne']){
    await page.evaluate(async(name)=>{await (window as any).choose('3d-'+name);},name);
    expect(await page.evaluate(()=>(window as any).actor.skeleton.bones.length)).toBe(16);
    const bounds=await page.evaluate(()=>{const w=window as any;w.actor.update(1/30);const box=new w.THREE.Box3().setFromObject(w.actor.object);return{min:box.min.toArray(),max:box.max.toArray()};});
    expect(bounds.min[1]).toBeGreaterThan(-30);expect(bounds.max[1]).toBeLessThan(210);expect(bounds.max[1]-bounds.min[1]).toBeGreaterThan(140);
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    await expect.poll(()=>page.evaluate(()=>(window as any).actor.error)).toBe('');
    await page.screenshot({path:`artifacts/avatar-${name}.png`});
  }
  await page.evaluate(async()=>{await (window as any).choose('3d-tre');await (window as any).actor.play('wave');});
  const first=await page.evaluate(()=>(window as any).actor.bones.get('rtshoulder').quaternion.toArray());
  await expect.poll(()=>page.evaluate(()=>(window as any).actor.bones.get('rtshoulder').quaternion.toArray())).not.toEqual(first);
  expect(await page.evaluate(()=>(window as any).actor.clipId)).toBe('common_a_wave');
  const before=await page.evaluate(()=>{let count=0;(window as any).actor.object.traverse((c:any)=>{if(c.isMesh&&c.userData.avatarSlot==='upper')count+=c.geometry.attributes.position.count;});return count;});
  await page.evaluate(async()=>{await (window as any).choose('3d-tre',{upper:'3d-paul',shoes:'3d-simon'});});
  const after=await page.evaluate(()=>{let count=0;(window as any).actor.object.traverse((c:any)=>{if(c.isMesh&&c.userData.avatarSlot==='upper')count+=c.geometry.attributes.position.count;});return count;});
  expect(after).not.toBe(before);await page.screenshot({path:'artifacts/avatar-mixed-wardrobe.png'});
  const clipFailures=await page.evaluate(async()=>{
    const w=window as any,errors:string[]=[];
    for(const entry of w.assets.data.avatarAnimations){await w.actor.play(entry.id);w.actor.update(.1);if(w.actor.error)errors.push(entry.id+': '+w.actor.error);}
    return errors;
  });expect(clipFailures).toEqual([]);
  await page.evaluate(async()=>{const a=(window as any).actor;await a.play('sit');a.update(1);});
  expect(await page.evaluate(()=>(window as any).actor.motionRoot.position.y)).toBeLessThan(-1);
});

test('wardrobe preview saves appearance, loads a real self avatar, persists after reload, and supports original poses',async({page})=>{
  test.setTimeout(150000);
  const errors:string[]=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto('/?play=1');
  await expect(page.getByTestId('world-canvas')).toBeVisible({timeout:60000});
  await page.getByTestId('avatar').click();await page.getByTestId('select-avatar-3d-tre').click();
  await expect(page.getByTestId('avatar-preview')).toHaveAttribute('data-joints','16',{timeout:30000});
  await page.getByTestId('wardrobe-upper').selectOption('3d-paul');
  await page.getByTestId('wardrobe-shoes').selectOption('3d-simon');
  await page.getByTestId('avatar-preview-animation').selectOption('wave');
  await expect(page.getByTestId('avatar-preview')).toHaveAttribute('data-clip','common_a_wave');
  await page.screenshot({path:'artifacts/avatar-wardrobe-dialog.png'});
  await page.getByTestId('save-profile').click();
  await expect(page.getByTestId('avatar-motion')).toHaveValue('idle');
  const host=page.locator('[data-self-avatar="3d-tre"]');
  await expect(host).toHaveAttribute('data-self-avatar-joints','16');
  await expect(host).toHaveAttribute('data-self-outfit',/3d-paul/);
  await page.getByTestId('avatar-motion').selectOption('common_a_bow');await page.getByTestId('avatar-pose-hold').click();
  await expect(host).toHaveAttribute('data-self-avatar-clip','common_a_bow');
  await page.getByTestId('avatar-motion-stop').click();await expect(host).toHaveAttribute('data-self-avatar-clip','common_a_wait');
  await page.reload();await expect(page.locator('[data-self-avatar="3d-tre"]')).toHaveAttribute('data-self-avatar-joints','16',{timeout:60000});
  await page.getByTestId('avatar').click();await expect(page.getByTestId('wardrobe-upper')).toHaveValue('3d-paul');
  expect(errors).toEqual([]);
});

test('two browsers see real peer rigs, wardrobe replacements, synchronized gestures and disposal',async({browser,request})=>{
  test.setTimeout(120000);
  const manifest=JSON.parse(await readFile('public/imported/world.json','utf8'));
  const {rooms}=await(await request.get('/api/rooms')).json(),id=rooms.find((r:any)=>r.name==='Reception').id;
  const data={name:'Avatar peers',defaultRoom:'Stage',rooms:[{id,name:'Stage'}],avatars:manifest.avatars,avatarAnimations:manifest.avatarAnimations,
    models:{},report:{},graph:{root:id,versions:{},objects:{[id]:{id,type:'Room',name:'Stage',children:[],spawn:900001},900001:{id:900001,type:'Point3',xyz:[0,0,120]}}}};
  const contexts=await Promise.all([browser.newContext(),browser.newContext()]);
  try{
    for(let i=0;i<contexts.length;i++){
      await contexts[i].route('**/__peer-stage',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><body style="margin:0"><div id="stage" style="width:900px;height:650px"></div><script type="module">
        import {WorldViewer} from '/src/WorldViewer.ts';window.statuses=[];window.viewer=new WorldViewer(document.getElementById('stage'),${JSON.stringify(data)},{stats:()=>{},portal:()=>{},status:value=>statuses.push(value)});viewer.setRoom(${id});
        window.events=[];window.socket=new WebSocket(location.origin.replace(/^http/,'ws')+'/ws');window.send=v=>socket.send(JSON.stringify(v));
        socket.onopen=()=>send({type:'join',roomId:${id},name:'Peer ${i}',avatarId:'3d-tre',outfit:{upper:'3d-paul'}});
        socket.onmessage=event=>{const message=JSON.parse(event.data);events.push(message);if(message.type==='joined'){window.self=message.self;send({type:'pose',roomId:${id},position:[0,${i*400},120],yaw:${i*Math.PI}});}if(message.type==='presence')viewer.setPeers(message.players,window.self?.id??null);};
      </script>`}));
    }
    const a=await contexts[0].newPage(),b=await contexts[1].newPage();await a.goto('/__peer-stage');await b.goto('/__peer-stage');
    const peer=()=>a.evaluate(()=>{const w=window as any;const group=[...w.viewer.peers.values()].find((g:any)=>g.userData.name==='Peer 1') as any;const actor=group?.children[0]?.userData.avatarActor;return actor?{bones:actor.skeleton.bones.length,upper:actor.outfit.upper,clip:actor.clipId}:{room:w.viewer.currentRoomId,peers:w.viewer.peers.size,statuses:w.statuses,events:w.events.slice(-3).map((e:any)=>({type:e.type,error:e.error,players:e.players?.length}))};});
    await expect.poll(peer).toEqual(expect.objectContaining({bones:16,upper:'3d-paul'}));
    await b.evaluate((roomId)=>(window as any).send({type:'join',roomId,name:'Peer 1',avatarId:'3d-tre',outfit:{upper:'3d-simon'}}),id);
    await expect.poll(peer).toEqual(expect.objectContaining({bones:16,upper:'3d-simon'}));
    await b.evaluate(()=>(window as any).send({type:'emote',gesture:'common_a_wave'}));await expect.poll(peer).toEqual(expect.objectContaining({clip:'common_a_wave'}));
    await a.screenshot({path:'artifacts/avatar-peer-wave.png'});
    await b.evaluate(()=>{const w=window as any;w.send({type:'emote',gesture:null});w.send({type:'away',away:true})});
    await expect.poll(peer).toEqual(expect.objectContaining({clip:'snooze'}));
    const signs=()=>a.evaluate(()=>{const viewer=(window as any).viewer;
      const group=[...viewer.peers.values()].find((g:any)=>g.userData.name==='Peer 1') as any;
      return group?.userData.sleep?.visible?group.userData.sleep.children.length:0;});
    await expect.poll(signs).toBe(3);
    await a.screenshot({path:'artifacts/avatar-peer-away.png'});
    await a.evaluate(()=>(window as any).viewer.setModern(true));
    await expect.poll(signs).toBe(2);
    await b.evaluate(()=>(window as any).send({type:'away',away:false}));
    await expect.poll(peer).toEqual(expect.objectContaining({clip:'common_a_wait'}));
    await expect.poll(signs).toBe(0);
    await b.close();await expect.poll(()=>a.evaluate(()=>[...(window as any).viewer.peers.values()].some((group:any)=>group.userData.name==='Peer 1'))).toBe(false);
  }finally{await Promise.all(contexts.map(c=>c.close()));}
});
