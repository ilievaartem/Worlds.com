import * as T from 'three';

// Camera-relative mountain ridges. Periodic sampling closes the seam at north.
export class ExpeditionSky {
  private dome=new T.SphereGeometry(64000,48,20);
  private sky=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 direction;
      void main(){
        vec3 d=normalize(direction);
        float h=pow(max(d.y,0.),.58);
        vec3 color=mix(vec3(.94,.73,.52),vec3(.17,.48,.73),smoothstep(.0,.47,h));
        color=mix(color,vec3(.02,.089,.215),smoothstep(.47,1.,h));
        float r=distance(d,normalize(vec3(-.84,.22,.52)));
        color+=vec3(1.,.72,.38)*(.31*exp(-r*4.)+.84*exp(-r*19.)+1.-smoothstep(.035,.038,r));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  private terrain=new T.BufferGeometry();
  private rock=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  constructor(){
    const positions:number[]=[],colors:number[]=[];
    const light=new T.Vector3(-.84,.36,.52).normalize();
    const mist=new T.Color(0xf5c9a3);
    const count=192;
    for(let layer=0;layer<3;layer++){
      const radius=32000-layer*8200;
      const base=new T.Color([0x72889f,0x405e78,0x253d4d][layer]);
      const peak=new T.Color([0xfff3db,0xd2d8d4,0x839090][layer]);
      const vertex=(i:number,j:number)=>{
        const a=i*Math.PI*2/count;
        const u=a+layer*7.7;
        const ridges=Math.abs(Math.sin(u*6)+.6*Math.cos(u*11)+.34*Math.sin(23*u)+.13*Math.cos(57*u)+.06*Math.sin(91*u));
        const top=.125-.056*layer+.075*ridges+.042*Math.sin(u*4);
        const r=radius*(1-.056*j+.045*Math.sin(u*21+j*.7));
        const y=radius*(top*(1-j/5)-j*.023+.018*Math.sin(u*46+j*2));
        return new T.Vector3(Math.cos(a)*r,y,Math.sin(a)*r);
      };
      function facet(a:T.Vector3,b:T.Vector3,c:T.Vector3){
        const n=new T.Vector3().subVectors(b,a).cross(new T.Vector3().subVectors(c,a)).normalize();
        if(n.y<0)n.negate();
        const sun=Math.max(0,n.dot(light));
        for(const v of [a,b,c]){
          const height=v.y/radius;
          const snow=T.MathUtils.smoothstep(height+.025*n.y,.15,.235);
          const shade=base.clone().lerp(peak,snow).multiplyScalar(.56+sun*.92);
          shade.lerp(mist,.04+.1*(2-layer)+.17*(1-T.MathUtils.smoothstep(height,0,.16)));
          positions.push(v.x,v.y,v.z);colors.push(shade.r,shade.g,shade.b);
        }
      }
      for(let i=0;i<count;i++)for(let j=0;j<5;j++){
        const a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1);
        facet(a,b,c);facet(b,d,c);
      }
    }
    this.terrain.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    this.terrain.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  }
  display(root:T.Group,enabled:boolean){
    let alpine=root.getObjectByName('expedition-sky');
    if(!alpine&&!enabled)return;
    if(!alpine){
      alpine=new T.Group();
      alpine.name='expedition-sky';
      // The archive root rotates the Z-up world into Three's Y-up frame.
      alpine.rotation.x=Math.PI/2;
      const sky=new T.Mesh(this.dome,this.sky);
      sky.renderOrder=-2;
      alpine.add(sky,new T.Mesh(this.terrain,this.rock));root.add(alpine);
    }
    for(const child of root.children){
      if(child===alpine){child.visible=enabled;continue}
      if(enabled){
        child.userData.originalVisibility??=child.visible;
        child.visible=false;
      }else if(child.userData.originalVisibility!==undefined){
        child.visible=child.userData.originalVisibility;
        delete child.userData.originalVisibility;
      }
    }
  }
  dispose(){
    this.dome.dispose();this.sky.dispose();this.terrain.dispose();this.rock.dispose();
  }
}
