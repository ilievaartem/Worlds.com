import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';

/** A planar reflection pass that also renders Worlds' separate sky scene.
 * Offscreen passes never change another pass's clipping planes or render target.
 * The normal matrix handles native scaled/sheared surface transforms. */
export class LegacyMirror extends Reflector {
  constructor(geometry: THREE.BufferGeometry, private pass: {
    enabled: () => boolean;
    enter: () => void;
    leave: () => void;
    background: THREE.Scene;
    backgroundRoot: THREE.Object3D;
    self: THREE.Object3D;
    prepare: (camera: THREE.Camera) => void;
    portals: (camera: THREE.PerspectiveCamera) => () => void;
  }) {
    super(geometry, {textureWidth:512, textureHeight:512, color:0xffffff, clipBias:.003});
    this.onBeforeRender = (renderer, scene, camera) => {
      if (!this.pass.enabled() || !(camera instanceof THREE.PerspectiveCamera)) return;
      const origin = new THREE.Vector3().setFromMatrixPosition(this.matrixWorld);
      const normal = new THREE.Vector3(0,0,1).applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(this.matrixWorld));
      const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
      if (eye.clone().sub(origin).dot(normal) <= .01) return;
      const virtual = this.camera;
      const reflectPoint = (point: THREE.Vector3) => point.addScaledVector(normal, -2 * point.clone().sub(origin).dot(normal));
      virtual.position.copy(reflectPoint(eye));
      const look = eye.clone().add(camera.getWorldDirection(new THREE.Vector3()));
      virtual.up.set(0,1,0).transformDirection(camera.matrixWorld).reflect(normal);
      virtual.lookAt(reflectPoint(look));
      virtual.near = camera.near; virtual.far = camera.far;
      virtual.projectionMatrix.copy(camera.projectionMatrix);
      virtual.projectionMatrixInverse.copy(virtual.projectionMatrix).invert();
      virtual.aspect = camera.aspect;
      virtual.fov = camera.fov;
      virtual.updateMatrixWorld(true);
      const uniforms = (this.material as THREE.ShaderMaterial).uniforms;
      uniforms.textureMatrix.value.set(.5,0,0,.5, 0,.5,0,.5, 0,0,.5,.5, 0,0,0,1)
        .multiply(virtual.projectionMatrix).multiply(virtual.matrixWorldInverse).multiply(this.matrixWorld);

      const target = renderer.getRenderTarget(), planes = renderer.clippingPlanes;
      const viewport = renderer.getViewport(new THREE.Vector4()), scissor = renderer.getScissor(new THREE.Vector4());
      const scissorTest = renderer.getScissorTest(), xr = renderer.xr.enabled, shadow = renderer.shadowMap.autoUpdate;
      const selfVisible = this.pass.self.visible, backgroundPosition = this.pass.backgroundRoot.position.clone();
      const avatarMaterials = new Map<THREE.Material, {opacity:number; depthWrite:boolean}>();
      this.pass.self.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) for (const material of [object.material].flat()) {
          avatarMaterials.set(material,{opacity:material.opacity,depthWrite:material.depthWrite});
          material.opacity=1; material.depthWrite=true;
        }
      });
      this.pass.enter(); this.visible = false;
      let restorePortals: (()=>void) | undefined;
      try {
        restorePortals = this.pass.portals(virtual);
        renderer.xr.enabled = false; renderer.shadowMap.autoUpdate = false;
        renderer.clippingPlanes = []; renderer.setRenderTarget(this.getRenderTarget()); renderer.setScissorTest(false);
        renderer.clear();
        this.pass.backgroundRoot.position.copy(virtual.position);
        this.pass.prepare(virtual);
        renderer.render(this.pass.background, virtual);
        renderer.clearDepth();
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, origin).applyMatrix4(virtual.matrixWorldInverse);
        const clip = new THREE.Vector4(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
        const p = virtual.projectionMatrix.elements;
        const q = new THREE.Vector4((Math.sign(clip.x)+p[8])/p[0],(Math.sign(clip.y)+p[9])/p[5],-1,(1+p[10])/p[14]);
        const denominator = clip.dot(q);
        if (!Number.isFinite(denominator) || Math.abs(denominator)<1e-7) return;
        clip.multiplyScalar(2 / denominator);
        p[2]=clip.x; p[6]=clip.y; p[10]=clip.z+1-.003; p[14]=clip.w;
        virtual.projectionMatrixInverse.copy(virtual.projectionMatrix).invert();
        this.pass.self.visible = true;
        renderer.render(scene, virtual);
      } finally {
        restorePortals?.();
        this.pass.self.visible = selfVisible;
        for (const [material,state] of avatarMaterials) {material.opacity=state.opacity;material.depthWrite=state.depthWrite;}
        this.pass.backgroundRoot.position.copy(backgroundPosition);
        this.pass.prepare(camera);
        this.visible = true;
        renderer.xr.enabled = xr; renderer.shadowMap.autoUpdate = shadow;
        renderer.clippingPlanes = planes;
        renderer.setViewport(viewport); renderer.setScissor(scissor); renderer.setScissorTest(scissorTest);
        // Restore the logical screen viewport before rebinding the previous
        // target. setRenderTarget then restores that target's physical viewport
        // (which may be smaller and have a different device pixel ratio).
        renderer.setRenderTarget(target);
        this.pass.leave();
      }
    };
  }
}
