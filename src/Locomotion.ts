import * as T from 'three';

export type GroundProbe=(point:T.Vector3)=>{height:number;normal:T.Vector3}|undefined;
export function supportAngles(up:T.Vector3,yaw:number,step:number,length:number){
 const n=up.clone().applyAxisAngle(new T.Vector3(0,1,0),-yaw);
 const bend=Math.acos(T.MathUtils.clamp(1-step/length,.64,1));
 return {bend,pitch:Math.atan2(n.z,n.y),roll:-Math.atan2(n.x,n.y)};
}
export type Stride={side:number;forward:number;air:boolean;crouch:number};

// Apply a reversible pose over SEQ tracks. Untracked channels must never
// accumulate rotations between frames or survive a change of clip.
export class Locomotion {
 probe?:GroundProbe;
 private feet=['rt','lf'].map(side=>({side,bend:0,pitch:0,roll:0}));
 private saved=new Map<T.Bone,T.Quaternion>();
 private side=0;
 private lift=0;
 private bend=0;
 private lean=0;
 private airborne=false;
 private land=0;
 private offset=0;
 private stride:Stride={side:0,forward:0,air:false,crouch:0};
 constructor(private bones:Map<string,T.Bone>){}
 drive(stride:Stride){this.stride=stride}
 restore(){
   for(const [bone,rotation] of this.saved)bone.quaternion.copy(rotation);
 }
 update(dt:number,active:boolean,root:T.Object3D){
   const {air,crouch,side,forward}=this.stride;
   const ease=(value:number,target:number)=>T.MathUtils.damp(value,active?target:0,13,dt);
   if(this.airborne&&!air)this.land=.32;
   this.airborne=air;
   this.land=T.MathUtils.damp(this.land,0,9,dt);
   this.side=ease(this.side,T.MathUtils.clamp(side/350,-1,1));
   this.lean=ease(this.lean,T.MathUtils.clamp(forward/700,-1,1));
   this.lift=ease(this.lift,air?1:0);
   this.bend=ease(this.bend,crouch*.76+this.land);
   const adjust=(name:string,x:number,z=0)=>{
     const bone=this.bones.get(name);
     if(!bone)return;
     let original=this.saved.get(bone);
     if(!original){original=new T.Quaternion();this.saved.set(bone,original)}
     original.copy(bone.quaternion);
     bone.rotateX(x);bone.rotateZ(z);
   };
   adjust('back',this.lean*.18+this.bend*.39,-this.side*.12);
   // Preserve the animated stride. Add flex only on the higher tread.
   const standing=active&&!air&&this.lift<.1&&this.probe;
   const supports=standing?this.feet.map(({side})=>{
     const ankle=this.bones.get(side+'ankle')!;
     return standing(ankle.getWorldPosition(new T.Vector3()));
   }):[];
   const drop=Math.min(0,...supports.map(hit=>hit?.height??0));
   for(const [i,foot] of this.feet.entries()){
     const {side}=foot,hit=supports[i];
     let target;
     if(hit){
       const hip=this.bones.get(side+'hip')!,ankle=this.bones.get(side+'ankle')!;
       const length=hip.getWorldPosition(new T.Vector3()).distanceTo(ankle.getWorldPosition(new T.Vector3()));
       target=supportAngles(hit.normal,root.rotation.y,hit.height-drop,Math.max(45,length));
     }
     for(const key of ['pitch','roll','bend'] as const)foot[key]=ease(foot[key],target?.[key]??0);
     const sign=side==='rt'?1:-1;
     const baseFlex=this.bend+this.lift*(sign>0?.64:.29);
     const flex=Math.hypot(baseFlex,foot.bend);
     adjust(side+'hip',-flex,.15*this.side);
     adjust(side+'knee',2*flex-.15*baseFlex);
     adjust(side+'ankle',-flex+.15*baseFlex+foot.pitch,foot.roll);
     adjust(side+'shoulder',0,-sign*this.lift*.48);
   }
   this.offset=ease(this.offset,drop);
   return this.offset-83*(1-Math.cos(this.bend));
 }
}
