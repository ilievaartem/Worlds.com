import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

// Local representation of the penguin. The server keeps the same avatar ID.
export class ExpeditionPenguin {
  readonly root = new T.Group();
  private torso = new T.Group();
  private head = new T.Group();
  private arms: T.Group[] = [];
  private feet: T.Group[] = [];
  private phase = 0;
  private stride = 0;
  private clock = 0;
  private sphere = new T.SphereGeometry(1, 24, 16);
  private materials = new Map<number,T.MeshStandardMaterial>();
  private geometries = new Set<T.BufferGeometry>([this.sphere]);

  constructor() {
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
          emissive:color===mint?mint:0,emissiveIntensity:.75,transparent:true});
        this.materials.set(color,material);
      }
      const geometry=r?new RoundedBoxGeometry(w,h,d,2,r):this.sphere;
      this.geometries.add(geometry);
      const mesh=new T.Mesh(geometry,material);
      if(!r)mesh.scale.set(w,h,d);
      mesh.position.set(x,y,z);parent.add(mesh);return mesh;
    };
    part(this.torso,ink,0,0,0,42,63,36);
    part(this.torso,ice,0,-6,16,36,53,24);
    part(this.head,ink,0,2,0,38,36,35);
    part(this.head,orange,0,-8,34,14,7,12);
    part(this.head,slate,0,6,0,40,9,37);
    part(this.torso,orange,0,31,0,43,11,37);
    part(this.torso,orange,-23,10,-32,15,43,5,2).rotation.z=-.24;
    // Technical backpack, raised lid, two straps and luminous clasp.
    part(this.torso,slate,0,-2,-34,49,61,24,9);
    part(this.torso,ink,0,-10,-46,42,31,8,4);
    part(this.torso,orange,0,16,-44,50,16,8,4);
    part(this.torso,mint,0,-7,-51,18,4,2,1);
    for(const s of [-1,1]){
      part(this.head,ice,s*14,4,27,15,17,9);
      part(this.head,ink,s*13,5,35,5,8,3);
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
  }

  update(dt:number,speed:number,gesture?:string|null){
    this.clock+=dt;
    this.stride=T.MathUtils.damp(this.stride,Math.min(1,speed/235),12,dt);
    this.phase+=dt*(5+Math.min(speed,700)*.016);
    const wave=Math.sin(this.phase)*this.stride, t=this.clock;
    const dance=gesture==='dance';
    this.torso.position.y=74+Math.abs(wave)*5+Math.sin(t*2)*1.1+(dance?Math.abs(Math.sin(t*6))*12:0);
    this.torso.rotation.z=wave*.085+(dance?Math.sin(t*5)*.24:0);
    this.torso.rotation.x=gesture==='bow'?.76:this.stride*.1;
    this.head.rotation.y=Math.sin(t*1.6)*.12;
    this.head.rotation.x=Math.sin(t*2.7)*.035;
    this.arms.forEach((arm,i)=>{
      const s=i?1:-1;
      arm.rotation.x=s*wave*.65;
      arm.rotation.z=s*(gesture==='wave'&&i?2.25+.45*Math.sin(t*10):dance?1.4+.55*Math.sin(t*6):.22+this.stride*.24);
      this.feet[i].rotation.x=-s*wave*.85;
      this.feet[i].position.y=-49+Math.max(0,s*wave)*8;
    });
  }
  fade(opacity:number){
    for(const m of this.materials.values()){m.opacity=opacity;m.depthWrite=true;}
  }
  dispose(){
    this.root.removeFromParent();
    this.geometries.forEach(g=>g.dispose());
    this.materials.forEach(m=>m.dispose());
  }
}
