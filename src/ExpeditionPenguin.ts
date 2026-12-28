import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Local representation of the penguin. The server keeps the same avatar ID.
export class ExpeditionPenguin {
  readonly root = new T.Group();
  private torso = new T.Group();
  private head = new T.Group();
  private arms: T.Group[] = [];
  private feet: T.Group[] = [];
  private eyes:T.Mesh[]=[];
  private flutter=new T.Group();
  private pack=new T.Group();
  private air=0;
  private lean=0;
  private phase = 0;
  private stride = 0;
  private clock = 0;
  private sphere = new T.SphereGeometry(1, 18, 12);
  private materials = new Map<number,T.MeshStandardMaterial>();
  private geometries = new Set<T.BufferGeometry>([this.sphere]);

  constructor(private readonly bear=false) {
    const ink=0x172638, ice=0xe6f4f3, orange=0xff722c, mint=0x50ffdf, slate=0x315064;
    this.root.userData.baseHeight=168;
    this.root.userData.penguin=this;
    this.root.add(this.torso);
    this.torso.position.y=74;
    this.torso.add(this.head);
    this.head.position.y=54;
    const part=(parent:T.Group,color:number,x:number,y:number,z:number,w:number,h:number,d:number,r=0)=>{
      let material=this.materials.get(color);
      if(!material){
        material=new T.MeshStandardMaterial({color,roughness:color===slate?.32:.63,metalness:color===slate?.36:.04,
          emissive:color===mint?mint:0,emissiveIntensity:.75,transparent:false});
        this.materials.set(color,material);
      }
      const geometry=r?new RoundedBoxGeometry(w,h,d,1,r):this.sphere;
      this.geometries.add(geometry);
      const mesh=new T.Mesh(geometry,material);
      if(!r)mesh.scale.set(w,h,d);
      mesh.castShadow=true;
      mesh.position.set(x,y,z);parent.add(mesh);return mesh;
    };
    // Shoulder suspension, compression straps and a rolled bivouac.
    this.torso.add(this.pack,this.flutter);
    this.flutter.position.set(-29,27,-29);
    const webbing=0x101a24, buckle=0x9cadb2, canvas=bear?0x845233:0x24566a;
    const accent=bear?0xeabc72:orange;
    part(this.flutter,accent,0,-18,-2,12,39,4,1);
    part(this.flutter,ice,0,-32,-4,12,2,1,.4);
    part(this.pack,canvas,0,24,-43,72,17,18,8);
    part(this.pack,webbing,0,-30,-44,50,8,11,3);
    for(const s of [-1,1]){
      part(this.pack,webbing,s*22,24,-43,6,19,20,2);
      part(this.pack,buckle,s*22,24,-54,7,5,2,1);
      part(this.pack,slate,s*36,24,-43,2,7,7);
      part(this.pack,webbing,s*26,-12,-36,12,31,16,5);
      part(this.pack,canvas,s*26,-11,-39,11,24,16,4);
      part(this.pack,buckle,s*26,-6,-48,9,3,2,1);
      part(this.pack,buckle,s*15,-18,-52,8,10,3,1);
      part(this.pack,webbing,s*15,-18,-54,4,5,1,.4);
      part(this.torso,webbing,s*28,2,20,6,42,6,2).rotation.z=s*.16;
    }
    part(this.pack,webbing,0,5,-51,24,12,3,1);
    for(let i=0;i<3;i++)part(this.pack,ice,(i-1)*5,5,-53,2,6,1,.3).rotation.z=-.42;
    if(bear){
      const fur=0x9a603d, muzzle=0xe6b987, wool=0x214842, trim=0xca5029;
      this.head.position.y=51;
      part(this.head,fur,0,3,0,43,38,38);
      part(this.head,muzzle,0,-8,32,23,16,15);
      part(this.head,ink,0,-2,44,10,6,6);
      part(this.torso,wool,0,-6,0,48,55,34);
      part(this.torso,trim,0,25,0,49,10,36);
      part(this.torso,muzzle,0,-10,33,3,53,3,1);
      part(this.torso,fur,0,-12,-32,54,49,22,8);
      part(this.torso,muzzle,0,10,-43,58,14,12,4);
      part(this.torso,trim,0,18,-34,70,14,16,6);
      for(const s of [-1,1]){
        part(this.head,fur,s*31,31,-3,15,16,11);
        part(this.head,muzzle,s*31,31,5,9,10,4);
        this.eyes.push(part(this.head,ink,s*17,8,34,4,5,4));
        part(this.head,ice,s*16,10,37,1.3,1.5,1.2);
        part(this.torso,ink,s*18,-6,-45,6,56,4,1);
        part(this.torso,muzzle,s*18,-5,-48,9,8,4,1);
        const arm=new T.Group(),foot=new T.Group();
        arm.position.set(s*43,15,0);foot.position.set(s*21,-42,0);
        this.torso.add(arm,foot);this.arms.push(arm);this.feet.push(foot);
        part(arm,wool,0,-17,0,14,26,17);
        part(arm,fur,0,-40,1,13,15,15);
        part(foot,fur,0,-12,0,18,19,17);
        part(foot,ink,0,-19,5,36,16,45,7);
      }
      this.batchParts();
      return;
    }
    part(this.torso,ink,0,0,0,42,63,36);
    part(this.torso,ice,0,-6,16,36,53,24);
    part(this.head,ink,0,2,0,38,36,35);
    part(this.head,orange,0,-8,34,14,7,12);
    part(this.head,slate,0,6,0,40,9,37);
    part(this.head,0x276075,0,18,0,39,23,36);
    part(this.head,0x153448,0,14,0,41,9,38);
    part(this.head,slate,0,14,-37,25,11,4,2);
    part(this.head,orange,0,14,-40,15,4,2,1);
    part(this.head,ice,0,39,0,6,4,6);
    part(this.torso,orange,0,31,0,43,11,37);
    part(this.torso,0xcd4818,0,25,0,42,7,37);
    // Technical backpack, raised lid, two straps and luminous clasp.
    part(this.torso,slate,0,-2,-34,49,61,24,9);
    part(this.torso,ink,0,-10,-46,42,31,8,4);
    part(this.torso,orange,0,16,-44,50,16,8,4);
    part(this.torso,mint,0,-7,-51,18,4,2,1);
    for(const s of [-1,1]){
      part(this.head,ice,s*14,4,27,15,17,9);
      this.eyes.push(part(this.head,ink,s*13,5,35,5,8,3));
      part(this.head,ice,s*12,8,37,1.8,2,1);
      part(this.head,slate,s*37,4,0,7,15,15);
      part(this.head,mint,s*43,4,0,2,8,8);
      part(this.torso,ink,s*15,1,-48,5,52,5,2);
      const arm=new T.Group(),foot=new T.Group();
      arm.position.set(s*36,19,0); foot.position.set(s*16,-49,0);
      this.torso.add(arm,foot);this.arms.push(arm);this.feet.push(foot);
      part(arm,ink,0,-26,0,10,35,16);
      part(foot,orange,0,-15,8,16,9,23);
    }
    this.batchParts();
  }

  // Batch only rigid components of each joint. Leave blinking eyes and
  // emissive inserts independent from the painted fabric and metal.
  private batchParts(){
    let key=-1;
    for(const joint of [this.torso,this.head,this.pack,this.flutter,...this.feet,...this.arms]){
      const parts=joint.children.filter((child):child is T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>=>
        child instanceof T.Mesh&&!this.eyes.includes(child)&&child.material.emissive.getHex()===0);
      if(parts.length<2)continue;
      const buffers=parts.map(part=>{
        const geometry=part.geometry.index?part.geometry.toNonIndexed():part.geometry.clone();
        part.updateMatrix();geometry.applyMatrix4(part.matrix);
        const colors=new T.BufferAttribute(new Float32Array(geometry.getAttribute('position').count*3),3);
        const color=part.material.color;
        for(let i=0;i<colors.count;i++)colors.setXYZ(i,color.r,color.g,color.b);
        geometry.setAttribute('color',colors);
        return geometry;
      });
      const merged=mergeGeometries(buffers);
      buffers.forEach(buffer=>buffer.dispose());
      if(!merged)continue;
      const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.55,metalness:.09});
      this.materials.set(key--,material);this.geometries.add(merged);
      const bundle=new T.Mesh(merged,material);bundle.castShadow=true;
      joint.remove(...parts);joint.add(bundle);
    }
  }

  update(dt:number,speed:number,gesture?:string|null,vertical=0,side=0,crouch=0,gestureTime?:number,sleeping=false){
    this.clock+=dt;
    this.air=T.MathUtils.damp(this.air,vertical?1:0,14,dt);
    this.lean=T.MathUtils.damp(this.lean,T.MathUtils.clamp(side/600,-1,1),8,dt);
    this.stride=T.MathUtils.damp(this.stride,Math.min(1,speed/235),12,dt);
    this.phase+=dt*(3+Math.min(speed,700)*.022);
    const ease=(a:number,b:number)=>T.MathUtils.damp(a,b,13,dt);
    const wave=Math.sin(this.phase)*this.stride, t=gesture && gestureTime!==undefined ? gestureTime : this.clock;
    const rest=sleeping&&!gesture&&speed<20;
    const dance=gesture==='dance';
    const bounce=(1-Math.cos(2*this.phase))*.5*this.stride*(1-this.air);
    this.torso.position.y=ease(this.torso.position.y,74-crouch*26+bounce*5+Math.sin(t*2)*1.1+(dance?Math.abs(Math.sin(t*6))*12:0));
    this.torso.position.x=wave*3;
    this.torso.rotation.y=wave*.11;
    this.pack.position.y=-bounce*2;
    this.pack.rotation.z=-wave*.04;
    this.flutter.rotation.x=ease(this.flutter.rotation.x,.16+this.stride*(.67+.17*Math.sin(this.phase*2)));
    const blink=rest?.08:1-.94*Math.max(0,1-Math.abs(t%4.7-3)*11);
    this.eyes.forEach(eye=>eye.scale.y=(this.bear?5:8)*blink);
    this.torso.rotation.z=ease(this.torso.rotation.z,wave*.075-this.lean*.18+(dance?Math.sin(t*5)*.24:0));
    this.torso.rotation.x=ease(this.torso.rotation.x,gesture==='bow'?.76:this.stride*.14+this.air*.09+crouch*.42);
    this.head.rotation.y=Math.sin(t*1.6)*.12-wave*.1+this.lean*.2;
    this.head.rotation.x=ease(this.head.rotation.x,(rest?.36:0)+Math.sin(t*2.7)*.035);
    this.arms.forEach((arm,i)=>{
      const s=i?1:-1;
      arm.rotation.x=s*wave*.65;
      arm.rotation.z=ease(arm.rotation.z,s*(gesture==='wave'&&i?2.25+.45*Math.sin(t*10):dance?1.4+.55*Math.sin(t*6):.22+this.stride*.24+this.air*.94));
      this.feet[i].position.z=crouch*18;
      const lift=Math.max(0,s*Math.cos(this.phase))*this.stride;
      this.feet[i].rotation.x=-s*wave*.64+this.air*(.32+s*.42);
      this.feet[i].position.y=(this.bear?-42:-49)+lift*10+this.air*7-bounce*3+crouch*20;
    });
  }
  fade(opacity:number){
    for(const m of this.materials.values()){if(m.transparent!==(opacity<1)){m.transparent=opacity<1;m.needsUpdate=true}m.opacity=opacity;}
  }
  dispose(){
    this.root.removeFromParent();
    this.geometries.forEach(g=>g.dispose());
    this.materials.forEach(m=>m.dispose());
  }
}
