import * as T from 'three';

// Extend only the suit rig. Archive tracks still drive the sixteen original bones.
export function extendSuit(bones:Map<string,T.Bone>){
 const extra:T.Bone[]=[];
 const insert=(parent:T.Bone,name:string,child?:T.Bone,fraction=.5)=>{
   const joint=new T.Bone();
   joint.name=name;
   parent.add(joint);
   if(child){
     joint.position.copy(child.position).multiplyScalar(fraction);
     child.position.sub(joint.position);
     joint.add(child);
   }
   extra.push(joint);
   return joint;
 };
 const back=bones.get('back')!;
 const chest=insert(back,'chest',bones.get('neck'),.58);
 const fingers:T.Bone[]=[];
 const toes:T.Bone[]=[];
 const up=new T.Vector3(), orientation=new T.Quaternion();
 for(const side of ['rt','lf']){
   const arm=bones.get(side+'shoulder')!;
   chest.add(arm);
   arm.position.sub(chest.position);
   insert(chest,side+'clavicle',arm,.42);
   toes.push(insert(bones.get(side+'ankle')!,side+'toe'));
   const wrist=bones.get(side+'wrist')!;
   for(let f=0;f<5;f++){
     const knuckle=insert(wrist,side+'finger'+f);
     fingers.push(knuckle,insert(knuckle,side+'tip'+f));
   }
 }
 let elapsed=0;
 return {extra,update(dt:number,clip:string,distant=false){
   elapsed+=dt;
   const breathing=Math.sin(elapsed*2.7);
   chest.rotation.x=.016*breathing;
   for(const joint of extra)if(joint.name.endsWith('clavicle'))
     joint.rotation.z=(joint.name.startsWith('rt')?-1:1)*.018*breathing;
   if(distant)return; // Far indices exclude fingers and forefoot detail.
   // As the heel lifts, bend the ball of the foot opposite to ankle pitch.
   // Keep the correction bounded and off for authored social poses.
   for(const toe of toes){
     const roll=clip.includes('walk')||clip.includes('run');
     let target=0;
     if(roll){
       toe.parent!.getWorldQuaternion(orientation);
       up.set(0,1,0).applyQuaternion(orientation.invert());
       if(up.y>.35)target=T.MathUtils.clamp(Math.atan2(up.z,up.y),-.55,0);
     }
     toe.rotation.x=T.MathUtils.damp(toe.rotation.x,target,21,dt);
   }
   const curl=clip.includes('wave')?.04:clip.includes('dance')?.62:.28;
   for(const finger of fingers){
     const sign=finger.name.startsWith('rt')?1:-1;
     finger.rotation.z=T.MathUtils.damp(finger.rotation.z,sign*(curl+.045*breathing),10,dt);
   }
 }};
}
