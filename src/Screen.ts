import * as T from 'three';

export class Screen {
 private mesh?:T.Mesh<T.PlaneGeometry,T.MeshBasicMaterial>;
 get visible(){return !!this.mesh}
 private url='';
 private video=document.createElement('video');
 async open(file:File,scene:T.Scene,camera:T.PerspectiveCamera,failed:()=>void){
  this.clear();
  const v=this.video=document.createElement('video');
  this.url=URL.createObjectURL(file);
  v.playsInline=true;v.muted=true;v.src=this.url;v.volume=.35;
  v.onerror=()=>{if(this.video===v){console.warn(v.error?.message);this.clear();failed()}};
  try{
   await v.play();
   if(this.video!==v||!this.url)return;
   const map=new T.VideoTexture(v);map.colorSpace=T.SRGBColorSpace;
   const width=260, height=Math.min(260,width*v.videoHeight/v.videoWidth);
   const screen=new T.Mesh(new T.PlaneGeometry(height*v.videoWidth/v.videoHeight,height),new T.MeshBasicMaterial({map,side:T.DoubleSide}));
   screen.position.copy(camera.position).addScaledVector(camera.getWorldDirection(new T.Vector3()),310);
   screen.quaternion.copy(camera.quaternion);
   scene.add(screen);this.mesh=screen;
  }catch(error){console.warn(error);if(this.video===v&&this.url){this.clear();failed()}}
 }
 sound(on:boolean){this.video.muted=!on}
 async toggle(){
  if(!this.video.paused)this.video.pause();
  else if(this.url)await this.video.play();
 }
 update(camera:T.Camera){
  if(this.mesh)this.video.volume=.6*Math.max(0,1-camera.position.distanceTo(this.mesh.position)/1000);
 }
 clear(){
  this.video.onerror=null;this.video.pause();
  if(this.url){
    this.video.removeAttribute('src');this.video.load();
    URL.revokeObjectURL(this.url);this.url='';
  }
  this.mesh?.removeFromParent();this.mesh?.geometry.dispose();
  this.mesh?.material.map?.dispose();this.mesh?.material.dispose();this.mesh=undefined;
 }
}
