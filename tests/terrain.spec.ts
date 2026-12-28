import {test,expect} from '@playwright/test';
import * as T from 'three';
import {Locomotion,supportAngles} from '../src/Locomotion';

function fixture(){
 const root=new T.Group(),bones=new Map<string,T.Bone>();
 for(const [side,x] of [['rt',-10],['lf',10]] as const){
   let parent:T.Object3D=root;
   for(const joint of ['hip','knee','ankle']){
     const bone=new T.Bone();
     if(joint==='hip')bone.position.set(x,80,0);
     else bone.position.y=-40;
     parent.add(bone);parent=bone;bones.set(side+joint,bone);
   }
 }
 const motion=new Locomotion(bones);
 const frame=(dt:number)=>{motion.restore();root.position.y=motion.update(dt,true,root)};
 return {motion,bones,frame,root};
}

test('slope alignment follows heading and clamps extreme leg flex',()=>{
 const slope=new T.Vector3(0,1,.25).normalize();
 expect(supportAngles(slope,0,0,80).pitch).toBeCloseTo(Math.atan(.25));
 expect(supportAngles(slope,Math.PI/2,0,80).roll).toBeCloseTo(Math.atan(.25));
 expect(supportAngles(slope,0,400,80).bend).toBeLessThan(1);
});

test('split tread plants the lower boot, raises the other knee and releases on jump',()=>{
 const {motion,frame,root,bones}=fixture();
 let probes=0;
 motion.probe=point=>{
   probes++;
   return {height:point.x<0?-8:8,normal:new T.Vector3(0,1,0)};
 };
 for(let i=0;i<60;i++)frame(1/60);
 expect(root.position.y).toBeCloseTo(-8,2);
 const y=(side:string)=>bones.get(side+'ankle')!.getWorldPosition(new T.Vector3()).y;
 expect(y('rt')).toBeCloseTo(-8,2);
 expect(y('lf')).toBeCloseTo(8,2);
 expect(probes).toBe(120);
 motion.drive({forward:0,side:0,crouch:0,air:true});
 for(let i=0;i<30;i++)frame(1/30);
 expect(probes).toBe(120);
 expect(root.position.y).toBeCloseTo(0,2);
});

test('incline correction is reversible across frame rates and missing ground',()=>{
 for(const hz of [30,60,120]){
   const {motion,frame,bones}=fixture();
   motion.probe=()=>({height:0,normal:new T.Vector3(0,1,.25).normalize()});
   for(let i=0;i<hz;i++)frame(1/hz);
   const ankle=bones.get('lfankle')!;
   expect(ankle.rotation.x).toBeCloseTo(Math.atan(.25),3);
   motion.probe=undefined;
   for(let i=0;i<hz;i++)frame(1/hz);
   expect(ankle.rotation.x).toBeCloseTo(0,3);
 }
});
