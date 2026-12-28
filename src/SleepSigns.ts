import * as T from 'three';

export function createSleepSigns(height:number,modern:boolean){
 const group=new T.Group();
 group.position.y=height+24;
 group.name='sleep-signs';
 for(const color of modern?['#a7ded9','#d6eeff']:['#63ec74','#556bff','#e961dd']){
   const canvas=document.createElement('canvas');
   canvas.width=canvas.height=96;
   const ctx=canvas.getContext('2d')!;
   ctx.font='italic 900 78px Arial';
   ctx.textAlign='center';
   ctx.lineWidth=9;
   ctx.strokeStyle='#171435';
   ctx.strokeText('Z',46,76);
   ctx.fillStyle=color;
   ctx.fillText('Z',46,76);
   const map=new T.CanvasTexture(canvas);
   map.colorSpace=T.SRGBColorSpace;
   const sign=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,transparent:true}));
   sign.userData.label=true; // viewer owns and disposes label textures
   group.add(sign);
 }
 return group;
}

export function animateSleepSigns(group:T.Group,time:number,distance:number,modern:boolean,motion:boolean){
 const scale=modern?.53:1;
 const fade=1-T.MathUtils.smoothstep(distance,modern?900:1600,modern?1500:2500);
 group.children.forEach((child,i)=>{
   const p=((motion?time/2800:.19)+i/group.children.length)%1;
   const size=(39+48*p)*scale;
   child.scale.set(size,size,1);
   child.position.set(Math.sin(p*7)*35*scale,scale*(12+135*p),0);
   (child as T.Sprite).material.opacity=fade*Math.min(1,p*8,(1-p)*6);
 });
}
