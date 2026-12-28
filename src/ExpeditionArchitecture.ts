import * as T from 'three';
import type {LegacyObject} from './types';

// All dimensions in archive units. These finishing layers stay outside the
// collision graph. Only add portal trim to static, upright openings.
export function architecture(room:LegacyObject, portals:T.Mesh[]){
  const group=new T.Group();
  group.name='expedition-structure';
  const slate=0x203142,steel=0x536d7b,aluminium=0x98afb8,amber=0xff9944,ice=0x9fefff;
  const batches:[T.Matrix4,number][][]=[[],[]];
  const dummy=new T.Object3D();
  function beam(x:number,y:number,z:number,w:number,h:number,d:number,color:number,yaw=0,roll=0){
    dummy.position.set(x,y,z);
    dummy.rotation.set(0,yaw,roll,'YXZ');
    dummy.scale.set(w,h,d);
    dummy.updateMatrix();
    batches[+(color===ice||color===amber)].push([dummy.matrix.clone(),color]);
  }
  if(room.sourceWorldId==='AnimalHouse/AHclub.world'&&room.name==='CLUB'){
    // The archive's Rect5 deck spans (0,0) to (2000,2000). Its ramps and
    // platforms remain in the original depth and collision passes.
    const material=new T.ShaderMaterial({
      uniforms:{phase:{value:0}},transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      vertexShader:`varying vec2 tile;
        void main(){tile=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`varying vec2 tile;
        uniform float phase;
        void main(){
          vec2 uv=tile-.5;
          float edge=1.-smoothstep(.26,.5,length(uv));
          vec2 cell=fract(tile*12.)-.5;
          float glow=1.-smoothstep(.07,.49,length(cell));
          vec2 p=floor(tile*12.);
          float t=phase+p.y*.63+sin(.73*p.x-phase*.43);
          vec3 color=mix(vec3(.23,.05,.54),vec3(.025,.39,.45),.5+.5*sin(t));
          gl_FragColor=vec4(color,edge*(.12+.55*glow)*(.7+.3*cos(t*1.35)));
        }`
    });
    const deck=new T.Mesh(new T.PlaneGeometry(1980,1980),material);
    deck.name='club-light';
    deck.rotation.x=-Math.PI/2;
    deck.position.set(1000,.65,-1000);
    group.add(deck);
    group.userData.clubLight=material;
  }
  const station=room.sourceWorldId==='GroundZero/groundzero.world';
  if(station&&room.name==='Reception'){
    const cx=1861,cz=-1074;
    // Layered suspended light rail above the hexagonal concourse.
    for(let i=0;i<64;i++){
      const a=i*Math.PI/32, x=Math.sin(a),z=Math.cos(a);
      function arc(radius:number,y:number,h:number,d:number,color:number,length=1){
        beam(cx+x*radius,y,cz+z*radius,radius*.099*length,h,d,color,a);
      }
      arc(633,514,59,68,slate);
      arc(665,524,12,10,aluminium);
      arc(666,501,10,9,i%8===0?amber:ice,.88);
      arc(631,482,6,36,ice,.92);
      // Recessed fins under the light rail share the existing steel instance batch.
      if(i%2===0)arc(631,478,12,43,steel,.045);
      arc(508,552,20,20,steel);
      if(i%4===0){
        arc(634,627,172,11,steel,.14);
        beam(cx+x*580,550,cz+z*580,12,10,159,steel,a);
      }
      arc(624,1,1.6,18,slate);
      arc(624,2,1,5,i%8===0?amber:ice,.88);
      arc(575,1,1,3,aluminium);
    }
    for(let i=0;i<6;i++){
      const a=Math.PI*i/3,x=Math.cos(a),z=-Math.sin(a);
      // Recessed navigation strips leave the portal plane clear.
      for(const side of [-1,1]){
        for(let j=0;j<12;j++){
          const r=706+98*j, offset=side*98;
          const px=cx+x*r-z*offset,pz=cz+z*r+x*offset;
          beam(px,1,pz,97,1,12,slate,a);
          beam(px,2,pz,j%3===0?68:22,1,4,j%3===0?ice:amber,a);
        }
      }
      const b=a+Math.PI/6;
      for(const [r,w,h,d,c] of [[2124,76,640,95,slate],[2072,14,640,73,steel],[2064,5,532,12,ice]]){
        beam(cx+Math.cos(b)*r,320,cz-Math.sin(b)*r,w,h,d,c,b);
      }
    }
    // Kiosk plinth and projecting canopy.
    for(const s of [-1,1]){
      for(const t of [-1,1]){
        beam(1292+s*66,181,-866+t*66,9,355,9,steel);
        beam(1292+s*70,174,-866+t*70,3,330,3,ice);
      }
    }
    beam(1292,366,-866,194,14,194,slate);
    beam(1292,356,-866,185,5,185,amber);
  }
  if(station&&room.name==='ChatHall'){
    for(const side of [-1,1]){
      const z=-500+side*246;
      beam(125,17,z,250,34,8,slate);
      beam(125,35,z,250,3,7,ice);
      beam(125,262,z,250,54,10,steel);
      for(const x of [10,125,240]){
        beam(x,143,z,12,286,13,slate);
        beam(x,165,z-side*7,4,125,3,amber);
      }
      beam(125,1,-500+side*191,250,1,8,ice);
    }
    for(let i=0;i<5;i++){
      beam(25+50*i,285,-500,36,8,490,slate);
      beam(25+50*i,279,-500,10,5,330,ice);
    }
  }
  const p=new T.Vector3(),v=new T.Vector3();
  for(const mesh of portals.slice(0,32)){
    const node=mesh.userData.node;
    if(node?.type!=='Portal'||node.handlers?.length||mesh.parent?.parent?.userData.nodeId!==room.environment)continue;
    const m=mesh.matrixWorld;
    p.setFromMatrixPosition(m);
    v.setFromMatrixColumn(m,0);
    const w=v.length(),h=m.elements[9];
    if(Math.abs(v.y)>.01||w<120||w>920||h<185||h>510||!Number.isFinite(w+h))continue;
    v.normalize();
    const a=Math.atan2(-v.z,v.x);
    for(const s of [-1,1]){
      const offset=s<0?-5:w+5;
      const x=p.x+v.x*offset,z=p.z+v.z*offset;
      beam(x,p.y+h/2,z,10,h,14,slate,a);
      beam(x,p.y+h*.75,z,4,h*.3,16,ice,a);
      beam(x,p.y+18,z,11,14,16,amber,a);
    }
    beam(p.x+v.x*w/2,p.y+h+6,p.z+v.z*w/2,w+20,12,15,steel,a);
  }
  batches.forEach((parts,i)=>{
    if(!parts.length)return;
    const material=i?new T.MeshBasicMaterial():new T.MeshStandardMaterial({roughness:.43,metalness:.28});
    const mesh=new T.InstancedMesh(new T.BoxGeometry(),material,parts.length);
    parts.forEach(([matrix,color],index)=>{
      mesh.setMatrixAt(index,matrix);
      mesh.setColorAt(index,new T.Color(color).multiplyScalar(i?1.32:1));
    });
    mesh.castShadow=mesh.receiveShadow=!i;
    group.add(mesh);
  });
  group.userData.parts=batches[0].length+batches[1].length;
  return group;
}

export function releaseArchitecture(scene:T.Scene){
  const group=scene.getObjectByName('expedition-structure');
  group?.removeFromParent();
  group?.children.forEach(child=>{
    if(child instanceof T.Mesh&&child.name==='club-light'){child.geometry.dispose();child.material.dispose()}
    if(child instanceof T.InstancedMesh){
      child.geometry.dispose();
      child.material.dispose();
      child.dispose();
    }
  });
}
