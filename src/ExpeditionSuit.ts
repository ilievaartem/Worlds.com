import type {AvatarOutfit} from './types';
import * as T from 'three';


export const suits={
  alpine:{name:'Альпійський',colors:[0x186271,0x172b42,0xff983d,0xc3eeec]},
  ember:{name:'Вулкан',colors:[0xbb4726,0x29262e,0xffc858,0xffedcd]},
  polar:{name:'Полярний',colors:[0xc4d4de,0x303955,0x1762b9,0x82ffec]}
};
export type Suit=keyof typeof suits;

// Fit the clothing to the selected archive parts before applying motion.
// All rigid hardware and deformable fabric share one indexed draw call.
export function fitSuit(skeleton:T.Skeleton,style:Suit,options:AvatarOutfit={}){
 const pack=options.pack!=='none';
 const pos:number[]=[],colors:number[]=[],bones:number[]=[],weights:number[]=[],faces:number[]=[],distant:number[]=[];
 const remote:number[]=[];
 const covered:T.Object3D[]=[];
 const v=new T.Vector3();
 skeleton.bones.forEach((bone,index)=>{
   const name=bone.name.slice(6);
   if(!/^(back|pelvis|(rt|lf)(wrist|shoulder|elbow|hip|knee|ankle))$/.test(name))return;
   const box=new T.Box3();
   const inverse=bone.matrixWorld.clone().invert();
   for(const child of bone.children){
     if(child instanceof T.Bone)continue;
     covered.push(child);
     child.traverse(piece=>{
       if(!(piece instanceof T.Mesh))return;
       piece.geometry.computeBoundingBox();
       const local=inverse.clone().multiply(piece.matrixWorld);
       box.union(piece.geometry.boundingBox.clone().applyMatrix4(local));
       piece.visible=false;
     });
   }
   if(box.isEmpty())return;
   const size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
   const torso=name==='back',boot=name.endsWith('ankle'),arm=/elbow|shoulder/.test(name);
   const lower=name.endsWith('hip')||name.endsWith('knee')||name==='pelvis';
   const palette=boot?options.boots:lower?options.trousers:undefined;
   const [shell,pants,originalTrim,tape]=suits[palette??style].colors;
   const trim=options.accent?Number.parseInt(options.accent.slice(1),16):originalTrim;
   const toe=boot?skeleton.bones.findIndex(b=>b.name===name.slice(0,2)+'toe'):-1;
   if(toe>=0)skeleton.bones[toe].position.set(center.x,box.min.y+.14*size.y,center.z+.18*size.z);
   const parent=skeleton.bones.indexOf(bone.parent as T.Bone);
   const chest=skeleton.bones.findIndex(b=>b.name==='chest');
   const add=(x:number,y:number,z:number,color:number,mix=0)=>{
     v.set(center.x+x*size.x,box.min.y+y*size.y,center.z+z*size.z).applyMatrix4(bone.matrixWorld);
     pos.push(v.x,v.y,v.z);
     const c=new T.Color(color);colors.push(c.r,c.g,c.b);
     const weight=parent<0?0:mix;
     if(toe>=0 && y<.42){
       const w=T.MathUtils.smoothstep(z,.08,.37);
       bones.push(index,toe,0,0);weights.push(1-w,w,0,0);
     }else if(torso&&y>.38){
       const w=T.MathUtils.smoothstep(y,.38,.84);
       bones.push(index,chest,0,0);weights.push(1-w,w,0,0);
     }else{
       bones.push(index,Math.max(0,parent),0,0);weights.push(1-weight,weight,0,0);
     }
   };
   function pocket(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
     // Eight-sided bevels share edge vertices instead of duplicating every triangle.
     const start=pos.length/3;
     for(const side of [-1,1]){
       for(const [u,v] of [[-.8,-1],[.8,-1],[1,-.8],[1,.8],[.8,1],[-.8,1],[-1,.8],[-1,-.8]])
         add(x+u*w/2,y+v*h/2,z+side*d/2,color);
     }
     for(let i=0;i<8;i++){
       const a=start+i,b=start+(i+1)%8;
       faces.push(a,b,b+8,a,b+8,a+8);
       if(i>0&&i<7)faces.push(start,b,a,start+8,a+8,b+8);
     }
   }
   if(name.endsWith('wrist')){
     const sign=name.startsWith('rt')?1:-1;
     // Fingers are part of the indexed fabric mesh. Blend adjacent joints at each crease.
     for(let f=0;f<5;f++){
       const k=skeleton.bones.findIndex(b=>b.name===name.slice(0,2)+'finger'+f);
       const thumb=f===4,z=thumb?.32:(1.5-f)*.237,x=thumb?.27*sign:0;
       const y=thumb?.76:.5,len=thumb?.34:[.46,.5,.47,.38][f];
       skeleton.bones[k].position.set(center.x+x*size.x,box.min.y+y*size.y,center.z+z*size.z);
       skeleton.bones[k+1].position.y=-len*.5*size.y;
       const start=pos.length/3;
       for(const [j,t] of [0,.16,.48,.68,.94,1].entries()){
         const radius=j===5?.015:j===4?.082:.108;
         for(let i=0;i<6;i++){
           const a=i*Math.PI/3;
           add(x+radius*1.35*Math.cos(a)+(thumb?t*sign*.36:0),y-t*len,z+radius*Math.sin(a),j>3?trim:pants);
           const w=j===0?.35:j===2?.5:1;
           bones.splice(-4,4,j<=2?k:k+1,j===0?index:k+1,0,0);
           weights.splice(-4,4,w,1-w,0,0);
           const p=start+j*6+i,q=start+j*6+(i+1)%6;
           if(j)faces.push(p-6,q,p,p-6,q-6,q);
         }
       }
     }
   }
   const glove=name.endsWith('wrist');
   const sides=glove?10:16,base=pos.length/3;
   const primary=torso||arm?shell:pants;
   const rings=glove?[[.44,.38],[.55,.5],[.73,.52],[.94,.39],[1,.39]]:boot?[[0,.44],[.08,.55],[.23,.56],[.28,.54],[.6,.51],[.9,.45],[1,.36]]:
      [[-.025,.39],[.02,.46],[.09,.47],[.12,.52],[.33,.5],[.57,.55],[.72,.57],[.77,.57],[.82,.57],[.91,.54],[1,.41],[1.025,.28]];
   rings.forEach(([y,r],j)=>{
     for(let i=0;i<sides;i++){
       const angle=i*Math.PI*2/sides;
       const next=(i+1)%sides,k=base+j*sides;
       const stripe=torso||name.endsWith('shoulder')||name.endsWith('knee');
       const tint=glove?(j===3?trim:pants):boot?(j<3?trim:pants):stripe&&j===7?tape:stripe&&j===8?trim:j<3?pants:primary;
       const blend=torso?Math.max(0,.15-y):Math.max(0,y-.8)*.9;
       // Taper the instep behind the toe box, preserving the original sole bounds.
       const inset=boot ? .19*T.MathUtils.smoothstep(y,.27,.87) : 0;
       const taper=torso ? 1-.12*T.MathUtils.smoothstep(y,.80,1) : 1;
       add(Math.cos(angle)*r*taper,torso?y*.96:y,Math.sin(angle)*(r-inset)-inset,tint,blend);
       if(j>0)faces.push(k+i-sides,k+i,k+next,k+i-sides,k+next,k+next-sides);
     }
   });
   const last=base+(rings.length-1)*sides;
   for(let i=1;i<sides-1;i++)faces.push(base,base+i,base+i+1,last,last+i+1,last+i);
   // A second index range uses the same weighted vertices, skipping alternate
   // meridians, finger detail and small hardware for distant peers.
   const rows=glove?[0,2,4]:boot?[0,2,4,6]:[0,2,4,6,8,10,11];
   for(let j=1;j<rows.length;j++){
     const a=base+rows[j-1]*sides,b=base+rows[j]*sides;
     for(let i=0;i<sides;i+=2){
       const n=(i+2)%sides;
       distant.push(a+i,b+i,b+n,a+i,b+n,a+n);
     }
   }
   for(let i=2;i<sides-2;i+=2)distant.push(base,base+i,base+i+2,last,last+i+2,last+i);
   // Beyond 30 m, preserve the coat silhouette and use four-sided limb sections.
   const coarse=glove?[0,2,4]:boot?[0,2,6]:[0,4,7,10];
   const step=glove||torso||name==='pelvis'?2:4;
   const offset=step===4?2:0;
   for(let j=1;j<coarse.length;j++){
     const a=base+coarse[j-1]*sides,b=base+coarse[j]*sides;
     for(let i=offset;i<sides;i+=step){
       const n=(i+step)%sides;
       remote.push(a+i,b+i,b+n,a+i,b+n,a+n);
     }
   }
   for(let i=offset+step;i<sides-step;i+=step)
     remote.push(base+offset,base+i,base+i+step,last+offset,last+i+step,last+i);
   if(torso){
     if(pack){
     pocket(0,.49,-.56,.68,.59,.31,pants);
     pocket(0,.64,-.71,.69,.18,.1,trim);
     pocket(0,.36,-.72,.52,.25,.09,shell);
     pocket(0,.38,-.78,.26,.045,.04,tape);
     }
     // Follow each jacket ring and its skin weights so the zip stays on the surface.
     const zipper=pos.length/3;
     for(let j=1;j<=9;j++){
       const [height,radius]=rings[j],y=height*.96;
       for(const x of [-.018,.018])add(x,y,radius+.005,pants,Math.max(0,.15-height));
       const p=zipper+2*(j-1);
       if(j>1)faces.push(p-2,p-1,p,p,p-1,p+1);
     }
     pocket(.015,.815,.57,.042,.074,.032,trim);
     for(const side of [-1,1]){
       if(pack)pocket(.21*side,.49,-.77,.055,.51,.035,pants);
       if(pack)pocket(.21*side,.54,-.8,.09,.07,.045,tape);
       pocket(.21*side,.35,.48,.26,.2,.11,shell);
       pocket(.21*side,.43,.54,.25,.03,.03,trim);
     }
     pocket(0,.904,-.035,.64,.094,.81,trim);
     if(style==='polar'){
       pocket(0,.81,-.44,.92,.28,.6,shell);
       pocket(0,.92,-.45,.85,.10,.63,tape);
     }else if(style==='ember'){
       if(pack)for(const y of [.22,.32,.42,.52,.62])pocket(0,y,-.8,.43,.045,.045,trim);
       for(const x of [-.25,.25])pocket(x,.62,.47,.23,.17,.16,pants);
     }else if(pack){
       pocket(0,.8,-.56,.84,.16,.36,shell);
       for(const x of [-.25,.25])pocket(x,.8,-.57,.065,.18,.39,pants);
     }
   }else if(name.endsWith('hip')){
     pocket(name.startsWith('rt')?-.46:.46,.46,0,.26,.29,.69,pants);
   }else if(boot){
     for(const y of [.44,.56,.68])pocket(0,y,.49-.38*T.MathUtils.smoothstep(y,.27,.87),.68,.045,.11,tape);
   }
 });
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 g.setAttribute('skinIndex',new T.Uint16BufferAttribute(bones,4));
 g.setAttribute('skinWeight',new T.Float32BufferAttribute(weights,4));
 g.setIndex(faces);g.computeVertexNormals();
 // Covered archive meshes still belong to the actor's disposal lists.
 covered.forEach(part=>part.removeFromParent());
 g.setIndex(faces.concat(distant,remote));
 g.userData.remote=remote.length;
 g.setDrawRange(0,faces.length);
 g.userData.near=faces.length;
 g.userData.far=distant.length;
 const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.7,metalness:.08,side:T.DoubleSide});
 const mesh=new T.SkinnedMesh(g,material);
 mesh.name='suit-'+style;mesh.castShadow=true;mesh.frustumCulled=false;
 // Wrist and boot bounds determine finger and toe pivots. Capture the bind pose
 // only after those pivots are in their final positions.
 for(const bone of skeleton.bones)if(!(bone.parent instanceof T.Bone))bone.updateMatrixWorld(true);
 skeleton.calculateInverses();
 mesh.bind(skeleton,new T.Matrix4());
 return mesh;
}
