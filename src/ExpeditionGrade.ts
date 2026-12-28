import * as T from 'three';
import {FullScreenQuad} from 'three/examples/jsm/postprocessing/Pass.js';

// High only. The camera depth limits scattering to the visible segment of each ray.
// Portal and mirror passes remain in linear space until this final composite.
export class ExpeditionGrade {
 private frame=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1)});
 private glow=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false,
   generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
 private size=new T.Vector2();
 private quad=new FullScreenQuad();
 private extract=new T.ShaderMaterial({
   depthTest:false,depthWrite:false,uniforms:{sceneMap:{value:this.frame.texture}},
   vertexShader:vertex(),fragmentShader:`
   varying vec2 v;uniform sampler2D sceneMap;
   void main(){
     vec3 c=texture2D(sceneMap,v).rgb;
     gl_FragColor=vec4(c*smoothstep(.74,1.12,max(c.r,max(c.g,c.b))),1.);
   }`
 });
 private composite=new T.ShaderMaterial({
   depthTest:false,depthWrite:false,uniforms:{
     sceneMap:{value:this.frame.texture},halo:{value:this.glow.texture},zMap:{value:this.frame.depthTexture},
     inverseProjection:{value:new T.Matrix4()},world:{value:new T.Matrix4()},rail:{value:false}
   },
   vertexShader:vertex(),fragmentShader:`
    varying vec2 v;
    uniform sampler2D sceneMap,halo,zMap;
    uniform mat4 inverseProjection,world;
    uniform bool rail;
    void main(){
      vec3 c=texture2D(sceneMap,v).rgb;
      c+=.09*textureLod(halo,v,1.5).rgb+.08*textureLod(halo,v,3.8).rgb;
      if(rail){
        vec4 end=inverseProjection*vec4(v*2.-1.,texture2D(zMap,v).r*2.-1.,1.);
        vec3 ray=mat3(world)*(end.xyz/end.w);
        float span=min(2400.,length(ray));
        vec3 stepRay=normalize(ray)*(span/12.);
        vec3 p=world[3].xyz+stepRay*.5;
        float mist=0.;
        for(int i=0;i<12;i++){
          float r=(length(p.xz-vec2(1861.,-1074.))-631.)/105.;
          mist+=max(0.,1.-r*r)*smoothstep(20.,475.,p.y)*(1.-smoothstep(477.,487.,p.y));
          p+=stepRay;
        }
        c+=vec3(.039,.081,.1)*mist*span/7200.;
      }
      float l=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(l),c,1.035)*mix(vec3(.96,1.,1.055),vec3(1.035,1.,.96),smoothstep(.04,.9,l));
      gl_FragColor=vec4(max(c,vec3(0.)),1.);
      #include <colorspace_fragment>
    }`
 });
 begin(renderer:T.WebGLRenderer){
   const {x,y}=renderer.getDrawingBufferSize(this.size);
   this.frame.setSize(x,y);
   this.glow.setSize(Math.max(1,x>>1),Math.max(1,y>>1));
   renderer.setRenderTarget(this.frame);
 }
 finish(renderer:T.WebGLRenderer,camera:T.PerspectiveCamera,rail:boolean){
   const u=this.composite.uniforms;
   u.world.value=camera.matrixWorld;
   u.inverseProjection.value=camera.projectionMatrixInverse;
   u.rail.value=rail;
   const reset=renderer.info.autoReset;
   renderer.info.autoReset=false;
   try{
     renderer.setRenderTarget(this.glow);
     this.quad.material=this.extract;this.quad.render(renderer);
     renderer.setRenderTarget(null);
     this.quad.material=this.composite;this.quad.render(renderer);
   }finally{renderer.setRenderTarget(null);renderer.info.autoReset=reset}
 }
 dispose(){
   this.frame.dispose();this.glow.dispose();this.extract.dispose();this.composite.dispose();this.quad.dispose();
 }
}
function vertex(){return 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}'}
