import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { AvatarAssets, AvatarActor, outfitKey } from './AvatarActor';
import type { AvatarOutfit, WorldData } from './types';

export function AvatarPreview({data,avatarId,outfit,animation}:{data:WorldData;avatarId:string;outfit:AvatarOutfit;animation:string}) {
  const host = useRef<HTMLDivElement>(null);
  const actor = useRef<AvatarActor | null>(null);
  const assets = useRef<AvatarAssets | null>(null);
  const scene = useRef<THREE.Scene | null>(null);
  const texture = useRef<(url:string)=>THREE.Texture>(()=>new THREE.Texture());
  const [notice,setNotice] = useState('Завантаження персонажа…');
  const [paused,setPaused] = useState(false);
  const options = useRef({paused,animation,yaw:0}); options.current.paused=paused; options.current.animation=animation;
  useEffect(()=>{
    const element = host.current!;
    let renderer:THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({antialias:true,alpha:true}); } catch { setNotice('3D-примірка недоступна у цьому браузері'); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio,1.5)); renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.domElement.setAttribute('data-testid','avatar-preview-canvas'); element.appendChild(renderer.domElement);
    const world = new THREE.Scene(); scene.current=world; assets.current=new AvatarAssets(data);
    const camera=new THREE.PerspectiveCamera(33,1,1,2000); camera.position.set(0,100,380); camera.lookAt(0,87,0);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(80,48),new THREE.MeshBasicMaterial({color:0xb8c9ca,transparent:true,opacity:.45,side:THREE.DoubleSide}));
    floor.rotation.x=-Math.PI/2; floor.position.y=-1; world.add(floor);
    const textures = new Map<string,THREE.Texture>(),loader=new THREE.TextureLoader();
    texture.current=url=>{
      if (!textures.has(url)) { const t=loader.load(url); t.colorSpace=THREE.SRGBColorSpace; t.flipY=false; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.magFilter=THREE.NearestFilter; textures.set(url,t); }
      return textures.get(url)!;
    };
    const observer=new ResizeObserver(()=>{ const w=element.clientWidth,h=element.clientHeight; if(!w||!h)return;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix(); }); observer.observe(element);
    let frame=0,last=0;
    const draw=(time:number)=>{const dt=Math.min(.05,(time-(last||time))/1000);last=time;
      if(actor.current){actor.current.object.rotation.y=options.current.yaw; if(!options.current.paused)actor.current.update(dt);
        element.dataset.joints=String(actor.current.skeleton.bones.length);element.dataset.clip=actor.current.clipId;
        element.dataset.animationError=actor.current.error;
      } renderer.render(world,camera);frame=requestAnimationFrame(draw);};frame=requestAnimationFrame(draw);
    return()=>{cancelAnimationFrame(frame);observer.disconnect();actor.current?.dispose();actor.current=null;assets.current?.dispose();assets.current=null;scene.current=null;textures.forEach(t=>t.dispose());floor.geometry.dispose();floor.material.dispose();renderer.dispose();renderer.domElement.remove();};
  },[data]);
  useEffect(()=>{
    let current=true;
    const definition=data.avatars?.find(a=>a.id===avatarId);
    actor.current?.dispose();actor.current=null;setNotice('Завантаження персонажа…');
    if(definition?.kind==='skeletal'&&assets.current) void assets.current.actor(definition,outfit,url=>texture.current(url)).then(value=>{
      if(!current){value.dispose();return;}actor.current=value;scene.current?.add(value.object);void value.play(options.current.animation);setNotice('');
    }).catch(error=>{if(current)setNotice(error.message);});
    return()=>{current=false;};
  },[data,avatarId,outfitKey(outfit)]);
  useEffect(()=>{void actor.current?.play(animation);},[animation]);
  return <div className="avatar-preview-wrap"><div className="avatar-preview" data-testid="avatar-preview" ref={host} role="img" aria-label="Тривимірна примірка оригінального персонажа"/>{notice&&<p role="status" data-testid="avatar-preview-status">{notice}</p>}<div className="avatar-preview-controls"><button type="button" data-testid="avatar-rotate-left" aria-label="Повернути персонажа ліворуч" onClick={()=>{options.current.yaw-=Math.PI/4;}}>↶</button><button type="button" data-testid="avatar-preview-pause" aria-pressed={paused} onClick={()=>setPaused(!paused)}>{paused?'Продовжити рух':'Зупинити кадр'}</button><button type="button" data-testid="avatar-rotate-right" aria-label="Повернути персонажа праворуч" onClick={()=>{options.current.yaw+=Math.PI/4;}}>↷</button></div></div>;
}
