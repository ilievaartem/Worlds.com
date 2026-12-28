import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('six rigs accept all three weighted outfits and deform during dance',async({page})=>{
  test.setTimeout(90000);
  const errors:string[]=[];
  page.on('console',message=>{if(message.type()==='error')errors.push(message.text())});
  page.on('pageerror',error=>errors.push(error.message));
  const {avatars,avatarAnimations}=JSON.parse(await readFile('public/imported/world.json','utf8'));
  await page.route('**/__outfits',route=>route.fulfill({contentType:'text/html',body:`<body style="margin:0">
  <script type="module">
    import * as T from '/node_modules/.vite/deps/three.js';
    import {AvatarAssets} from '/src/AvatarActor.ts';
    const assets=new AvatarAssets(${JSON.stringify({avatars,avatarAnimations})});
    const renderer=new T.WebGLRenderer({antialias:true});
    renderer.setSize(1380,490);document.body.appendChild(renderer.domElement);
    const scene=new T.Scene();scene.background=new T.Color(0x162333);
    const light=new T.DirectionalLight(0xffedd8,2.1);light.position.set(1,2,2);
    scene.add(light,new T.HemisphereLight(0xecfaff,0xaccad9,1.55));
    const camera=new T.OrthographicCamera(-327,327,202,-30,1,1000);camera.position.z=500;
    const loader=new T.TextureLoader(),pending=[],textures=new Map();
    const texture=url=>{
      if(!textures.has(url)){
        let t;
        pending.push(new Promise((resolve,reject)=>{t=loader.load(url,resolve,undefined,()=>reject(Error(url)))}));
        t.colorSpace=T.SRGBColorSpace;t.flipY=false;t.wrapS=t.wrapT=T.RepeatWrapping;
        textures.set(url,t);
      }
      return textures.get(url);
    };
    const results=[];
    let i=0;
    for(const avatar of assets.data.avatars.filter(a=>a.kind==='skeletal')){
      for(const suit of ['ember','polar','alpine']){
        const actor=await assets.actor(avatar,{suit},texture,true);
        const mesh=actor.object.getObjectByName('suit-'+suit);
        if(actor.skeleton.bones.length!==41)throw Error('missing suit joints');
        const finger=actor.skeleton.getBoneByName('rtfinger1');
        actor.object.updateMatrixWorld(true);
        actor.skeleton.update();
        const weight=mesh.geometry.attributes.skinWeight;
        const original=new T.Vector3(),posed=new T.Vector3();
        for(let vertex=0;vertex<weight.count;vertex++){
          original.fromBufferAttribute(mesh.geometry.attributes.position,vertex);
          mesh.getVertexPosition(vertex,posed);
          if(!(original.distanceTo(posed)<.001))throw Error('bind pose shifted '+avatar.id+' '+vertex);
        }
        for(const side of ['lf','rt']){
          const toe=actor.skeleton.getBoneByName(side+'toe');
          if(toe.parent.name!=='joint_'+side+'ankle')throw Error('detached toe');
          const index=actor.skeleton.bones.indexOf(toe);
          const skin=mesh.geometry.attributes.skinIndex;
          let tip=-1;
          for(let j=0;j<weight.count;j++)if(skin.getY(j)===index&&weight.getY(j)>.9){tip=j;break}
          if(tip<0)throw Error('missing toe weights');
          mesh.getVertexPosition(tip,original);
          toe.rotation.x=-.35;
          actor.object.updateMatrixWorld(true);
          mesh.getVertexPosition(tip,posed);
          if(!(original.distanceTo(posed)>.1))throw Error('rigid toe');
          toe.rotation.x=0;
          actor.object.updateMatrixWorld(true);
        }
        let blended=0;
        for(let j=0;j<weight.count;j++){
          if(Math.abs(weight.getX(j)+weight.getY(j)+weight.getZ(j)+weight.getW(j)-1)>.0001)throw Error('weight sum');
          if(weight.getY(j)>0)blended++;
        }
        await actor.play('dancex2');actor.update(.3);
        const sample=()=>Array.from({length:50},(_,j)=>mesh.getVertexPosition(j*13,new T.Vector3()).toArray()).flat();
        const before=sample(),curl=finger.rotation.z;actor.update(.38);if(curl===finger.rotation.z)throw Error('frozen fingers');
        const after=sample();
        const near=mesh.geometry.drawRange.count;
        actor.setPeerDistance(2000);
        if(mesh.geometry.drawRange.count>=near)throw Error('distant suit did not simplify');
        const middle=mesh.geometry.drawRange.count;
        actor.setPeerDistance(5000);
        const remote=mesh.geometry.drawRange;
        if(!remote.count||remote.count>=middle||remote.start+remote.count!==mesh.geometry.index.count)throw Error('invalid remote range');
        actor.setPeerDistance(2800);
        if(mesh.geometry.drawRange.count>=middle)throw Error('unstable LOD');
        actor.setPeerDistance(400);
        if(mesh.geometry.drawRange.count!==near)throw Error('detail failed to return');
        actor.locomotion.drive({forward:0,side:0,crouch:1,air:false});
        actor.update(.2);
        if(actor.object.position.y>=-10)throw Error('missing knee flex');
        actor.locomotion.drive({forward:0,side:0,crouch:0,air:false});
        actor.update(.4);
        if(Math.abs(actor.object.position.y)>.01)throw Error('pose failed to recover');
        results.push(blended>0&&after.every(Number.isFinite)&&after.some((x,j)=>Math.abs(x-before[j])>.001));
        if(suit===['ember','polar','alpine'][i%3]){
          actor.object.position.x=(i-2.5)*106;
          await actor.play('idle');actor.update(.4);
          scene.add(actor.object);
        }else actor.dispose();
      }
      i++;
    }
    await Promise.all(pending);
    window.results=results;
    window.closeUp=()=>{
      renderer.setSize(1380,320);
      camera.left=-32;camera.right=32;camera.top=197;camera.bottom=108;
      camera.updateProjectionMatrix();
      renderer.setAnimationLoop(null);
      renderer.setScissorTest(true);
      for(let j=0;j<6;j++){
        camera.position.x=(j-2.5)*106;
        renderer.setViewport(j*230,0,230,320);renderer.setScissor(j*230,0,230,320);
        renderer.render(scene,camera);
      }
    };
    renderer.setAnimationLoop(()=>renderer.render(scene,camera));
  </script>`}));
  await page.goto('/__outfits');
  await page.waitForFunction(()=>!!(window as any).results);
  expect(await page.evaluate(()=>(window as any).results)).toEqual(Array(18).fill(true));
  await page.waitForTimeout(600);
  await page.locator('canvas').screenshot({path:'artifacts/expedition-lineup.png'});
  await page.evaluate(()=>(window as any).closeUp());
  await page.locator('canvas').screenshot({path:'artifacts/expedition-heads.png'});
  expect(errors).toEqual([]);
});
