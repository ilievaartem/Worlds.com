import * as T from 'three';
import type {LegacyObject} from './types';

type Finish='deck'|'wall'|'roof';
const finishes:Record<string,Finish>={
 'tex/hubflr1a.rwx':'deck','tex/flr1c.cmp':'deck','tex/hubceil1c.rwx':'roof',
 'tex/enwall1a.cmp':'wall','tex/enwall1b.cmp':'wall','tex/enwall2.cmp':'wall'
};

// World-space scale follows the original RenderWare UV coordinates.
function panel(kind:Finish){
 const canvas=document.createElement('canvas');
 canvas.width=canvas.height=512;
 const c=canvas.getContext('2d')!;
 const floor=kind==='deck',wall=kind==='wall';
 c.fillStyle='#192832';c.fillRect(0,0,512,512);
 const g=c.createLinearGradient(0,0,0,512);
 g.addColorStop(0,wall?'#bcd4d8':floor?'#637782':'#dedbce');
 g.addColorStop(.55,wall?'#507382':floor?'#566c78':'#c1c6bf');
 g.addColorStop(1,wall?'#344a58':floor?'#60737c':'#d7d1c2');
 c.fillStyle=g;c.fillRect(3,3,506,506);
 c.strokeStyle='#ffffff65';c.lineWidth=2;c.strokeRect(4,4,504,504);
 if(floor){
   c.translate(256,256);c.rotate(Math.PI/4);
   for(const [size,color] of [[346,'#394e5a'],[338,'#82969b'],[305,'#667e88']] as const){
     c.strokeStyle=color;c.lineWidth=4;c.strokeRect(-size/2,-size/2,size,size);
   }
   c.resetTransform();
 }else{
   c.fillStyle='#25323b';c.fillRect(0,35,512,23);
   c.fillStyle='#fff3c9';c.fillRect(14,39,484,12);
   c.fillStyle='#24303a';c.fillRect(0,465,512,38);
 }
 const pixels=c.getImageData(0,0,512,512);
 let seed=42;
 for(let i=0;i<pixels.data.length;i+=4){
   seed=Math.imul(seed,1664525)+1013904223|0;
   const grain=(seed>>>28)-8;
   for(let j=0;j<3;j++)pixels.data[i+j]+=grain;
 }
 c.putImageData(pixels,0,0);
 const map=new T.CanvasTexture(canvas);map.wrapS=map.wrapT=T.RepeatWrapping;
 map.colorSpace=T.SRGBColorSpace;map.flipY=false;return map;
}

export class ExpeditionMaterials{
 private materials=new Map<string,T.MeshStandardMaterial|T.MeshLambertMaterial>();
 private maps=new Map<Finish,T.Texture>();
 private packed=new Map<Finish,T.DataTexture>();
 private surface(kind:Finish,map:T.Texture){
   const existing=this.packed.get(kind);
   if(existing)return existing;
   const canvas=map.image as HTMLCanvasElement;
   const pixels=canvas.getContext('2d')!.getImageData(0,0,512,512).data;
   const data=new Uint8Array(pixels.length);
   for(let i=0;i<data.length;i+=4){
     const shade=pixels[i+1]/255;
     data[i]=Math.round(140*shade); // bump
     data[i+1]=Math.round(245-102*shade); // roughness
     data[i+2]=Math.round(85+144*shade); // metallic
     data[i+3]=255;
   }
   const texture=new T.DataTexture(data,512,512);
   texture.wrapS=texture.wrapT=T.RepeatWrapping;
   texture.magFilter=T.LinearFilter;texture.minFilter=T.LinearMipmapLinearFilter;
   texture.generateMipmaps=true;texture.needsUpdate=true;
   this.packed.set(kind,texture);
   return texture;
 }
 apply(mesh:T.Mesh,source:LegacyObject|undefined,enabled:boolean,anisotropy:number,physical:boolean){
   const original=mesh.userData.originalFinish as T.MeshBasicMaterial|undefined;
   if(original){
     if(!mesh.userData.actionMaterial)mesh.material=original;
     delete mesh.userData.originalFinish;
   }
   const node=mesh.userData.node as LegacyObject|undefined;
   if(!enabled||!node||mesh.userData.actionMaterial||!['Rect','Shape'].includes(node.type))return;
   const kind=finishes[(node.url??source?.texture??'').toLowerCase()];
   const base=mesh.material;
   if(!kind||!(base instanceof T.MeshBasicMaterial||base instanceof T.MeshLambertMaterial)||base.transparent)return;
   if(!this.maps.has(kind))this.maps.set(kind,panel(kind));
   const map=this.maps.get(kind)!;
   if(map.anisotropy!==anisotropy){map.anisotropy=anisotropy;map.needsUpdate=true}
   const key=kind+base.side+String(physical);
   if(!this.materials.has(key))this.materials.set(key,physical?new T.MeshStandardMaterial({
     roughnessMap:this.surface(kind,map),metalnessMap:this.surface(kind,map),
     bumpMap:this.surface(kind,map),bumpScale:.38,
     map,side:base.side,roughness:kind==='deck'?.46:.72,metalness:kind==='deck'?.19:.08,
     emissive:kind==='roof'?0x26231c:0x06090b
   }):new T.MeshLambertMaterial({map,side:base.side,emissive:0x0c1016}));
   mesh.userData.originalFinish=base;
   mesh.material=this.materials.get(key)!;
 }
 wireframe(value:boolean){this.materials.forEach(m=>m.wireframe=value)}
 dispose(){this.materials.forEach(m=>m.dispose());this.maps.forEach(t=>t.dispose());this.packed.forEach(t=>t.dispose())}
}
