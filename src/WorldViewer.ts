import { integrateVelocity, lowScale, movementSteps, simulationTime } from './FrameBudget';
import {createSleepSigns,animateSleepSigns} from './SleepSigns';
import {gestureSeconds} from './gestureClock';
import {ExpeditionGrade} from './ExpeditionGrade';
import {bindings,mapped,mouseCode,inputLabel} from './Controls';
import {Screen} from './Screen';
import {ExpeditionMaterials} from './ExpeditionMaterials';
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { LegacyMirror } from './LegacyMirror';
import type { AvatarOutfit, LegacyObject, ModelBatch, PlayerState, ViewStats, WorldData, TextureSequence } from './types';
import { textureFrame, hologramSide } from './textureAnimation';
import { AvatarAssets, AvatarActor, outfitKey } from './AvatarActor';
import { portalFrame, portalTransform, crossesPortal } from './portalMath';
import { LegacyRuntime } from './LegacyRuntime';
import { LegacyAudio } from './LegacyAudio';
import { WorldRepository } from './WorldRepository';
import { ExpeditionPenguin } from './ExpeditionPenguin';

const portalTypes = ['Portal', 'TwoWayPortal', 'MontyDoor', 'AnimatingDoor'];
// Original saved mirrors are usually self-connected Portal objects, not a
// separate Mirror class. Bit 4 is Portal's documented native mirrored flag.
const isMirror = (node?: LegacyObject) => !!node && (node.type === 'Mirror' ||
  (portalTypes.includes(node.type) && !!((node.flags ?? 0) & 4) && node.farPortal === node.id));
const isPortal = (node?: LegacyObject) => !!node && portalTypes.includes(node.type) && !isMirror(node);

export type Choice={label:string;run:()=>void};
type Callbacks = {
  player?:(id:string)=>void;
  choose?:(items:Choice[])=>void;
  stats: (value: ViewStats) => void;
  portal: (room: string, id?: number) => void;
  status: (value: string) => void;
  avatar?: (source?: string) => void;
  external?: (url: string) => void;
};
import {ExpeditionSky} from './ExpeditionSky';
import {architectureVisibility} from './ArchitectureVisibility';
import {architecture,releaseArchitecture} from './ExpeditionArchitecture';

type RoomScene = {
  updateStructure?: (camera:THREE.Camera)=>void;
  source:LegacyObject;
  scene: THREE.Scene; root: THREE.Group; background: THREE.Scene; backgroundRoot: THREE.Group;
  nodes: Map<number, THREE.Object3D>; meshes: THREE.Mesh[]; portals: THREE.Mesh[]; colliders: THREE.Mesh[];
};

export class WorldViewer {
  readonly renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  private backgroundScene = new THREE.Scene();
  private backgroundRoot = new THREE.Group();
  readonly camera = new THREE.PerspectiveCamera(65, 1, 1, 200_000);
  // The logical eye remains the player position. A chase view must never move
  // the player, portal crossing origin, sensor position or network coordinates.
  private viewCamera = new THREE.PerspectiveCamera(65, 1, 1, 200_000);
  private cameraMode: 'first' | 'third' = 'first';
  private thirdPersonDistance = 280;
  private selfRoot = new THREE.Group();
  private selfAvatarId = '';
  private selfOutfitKey = '';
  private selfAvatarRequest = 0;
  private avatarAssets: AvatarAssets;
  private avatarAnimationsEnabled = true;
  private previousSelfPosition = new THREE.Vector3();
  private selfGesture: { name: string | null; until: number; started?: number; loop?:boolean; speed?:number } = { name: null, until: 0 };
  private root = new THREE.Group();
  private keys = new Set<string>();
  private padJump=false;
  private hold?:number;
  private choicePending=false;
  startAction(){
    if(this.choicePending||this.preview||this.pickPlayer(new THREE.Vector2()))return;
    const target=this.target(new THREE.Vector2());
    if(!target)return;
    if(target.choices.length<2||!this.callbacks.choose){target.run();return}
    this.choicePending=true;
    this.hold=window.setTimeout(()=>{
      this.choicePending=false;
      const live=this.target(new THREE.Vector2());
      if(live?.mesh!==target.mesh)return;
      this.callbacks.choose?.(live.choices.map(({label},index)=>({label,run:()=>{
        const current=this.target(new THREE.Vector2());
        if(current?.mesh===target.mesh&&current.choices[index]?.label===label)current.choices[index].run();
      }})));
    },390);
  }
  releaseAction(cancel=false){
    if(!this.choicePending)return;
    clearTimeout(this.hold);this.choicePending=false;
    if(!cancel)this.interact();
  }
  private textures = new Map<string, THREE.Texture>();
  private textureLoader = new THREE.TextureLoader();
  private animatedMaterials = new Map<THREE.MeshBasicMaterial | THREE.MeshLambertMaterial, {sequence:TextureSequence; maps:THREE.Texture[]; elapsed:number; index:number}>();
  private pendingTextures = 0;
  private loadingPacket = false;
  private room: LegacyObject | null = null;
  private yaw = 0;
  private pitch = 0;
  private last = 0;
  private lastStats = 0;
  private frameId = 0;
  private dragging = false;
  private moved = false;
  private pointer: { id: number; x: number; y: number; startX: number; startY: number } | null = null;
  private wireframe = false;
  private pixelated = true;
  bindings=bindings();
  readonly screen=new Screen();
  project(file:File,failed:()=>void){void this.screen.open(file,this.scene,this.camera,failed)}
  private padPressed=false;
  private finishes=new ExpeditionMaterials();
  private grade?:ExpeditionGrade;
  private quality='high';
  private crouch=0;
  private grounded=false;
  setQuality(value:string){
    this.quality=value;
    this.syncLighting();
    this.views.forEach(view=>this.styleScene(view));
    this.resetScale();
  }
  private sampleSeconds=0;
  private sampleFrames=0;
  private resetScale(){
    this.applyScale(this.quality==='auto'?(this.modern?0.85:1.5):this.quality==='low'?0.75:this.quality==='medium'?1:1.5);
  }
  private adaptScale(elapsed:number){
    if(this.quality!=='auto'||!this.modern||this.preview||!document.hasFocus()||elapsed<=0||elapsed>0.5)return;
    this.sampleSeconds+=elapsed;
    this.sampleFrames++;
    if(this.sampleSeconds<1||this.sampleFrames<6)return;
    const fps=this.sampleFrames/this.sampleSeconds;
    const scale=this.renderer.getPixelRatio();
    const next=fps<25?Math.max(0.5,scale-0.2):fps>55&&this.sampleSeconds>=3?Math.min(1,scale+0.1):scale;
    if(next!==scale)this.applyScale(next);
    else if(this.sampleSeconds>=3)this.sampleFrames=this.sampleSeconds=0;
  }
  private applyScale(scale:number){
    this.sampleFrames=this.sampleSeconds=0;
    const ratio=Math.min(window.devicePixelRatio,scale);
    this.host.dataset.renderScale=ratio.toFixed(2);
    this.renderer.setPixelRatio(ratio);
    this.resize();this.lastPortalTime=-Infinity;
  }
  private modern = false;
  private preview = false;
  private mouseMode = 'cursor';
  private sensitivity = 1;
  private invert = false;
  private smoothLook=false;
  private vertical=1;
  private motion=new THREE.Vector2();
  configureInput(mode:string,sensitivity:number,invert:boolean,preview:boolean,vertical=sensitivity,smooth=false){
    this.motion.set(0,0);
    this.vertical=vertical;this.smoothLook=smooth;
    this.mouseMode=mode;
    this.sensitivity=sensitivity;
    this.invert=invert;
    this.preview=preview;
  }
  private look(dx:number,dy:number){
    if(this.modern&&this.smoothLook){this.motion.x+=dx;this.motion.y+=dy;return}
    this.rotateCamera(dx,dy);
  }
  private rotateCamera(dx:number,dy:number){
    this.yaw-=dx*.004*this.sensitivity;
    this.pitch=THREE.MathUtils.clamp(this.pitch-dy*.004*this.vertical*(this.invert?-1:1),-1.4,1.4);
    this.orient();
  }
  private velocity = new THREE.Vector3();
  private stick = new THREE.Vector2();
  private alpine?:ExpeditionSky;
  private refreshSky(view:RoomScene){
    if(view.source.sourceWorldId==='GroundZero/groundzero.world'&&['Reception','ChatHall','ReceptionView1'].includes(view.source.name??'')){
      if(this.modern)this.alpine??=new ExpeditionSky();
      this.alpine?.display(view.backgroundRoot,this.modern);
    }
  }
  private sun=new THREE.DirectionalLight(0xffdfad,1.52);
  private floorLevel=0;
  private contact=(()=>{
    const c=document.createElement('canvas');c.width=c.height=128;
    const ctx=c.getContext('2d')!,shade=ctx.createRadialGradient(64,64,0,64,64,64);
    shade.addColorStop(0,'#000b');shade.addColorStop(.42,'#0007');shade.addColorStop(1,'#0000');
    ctx.fillStyle=shade;ctx.fillRect(0,0,128,128);
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(154,108),new THREE.MeshBasicMaterial({
      map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2
    }));
    mesh.rotation.x=-Math.PI/2;
    return mesh;
  })();
  private syncLighting(){
    const shadows=this.modern&&this.quality==='high';
    this.sun.castShadow=this.renderer.shadowMap.enabled=shadows;
    this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
    this.sun.shadow.mapSize.set(1024,1024);
    Object.assign(this.sun.shadow.camera,{left:-520,right:520,top:520,bottom:-520,near:1,far:3000});
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.normalBias=1.2;
    this.sun.shadow.bias=-.0003;
    this.host.dataset.shadows=shadows?'dynamic':this.modern?'contact':'off';
    this.sun.removeFromParent();this.sun.target.removeFromParent();this.contact.removeFromParent();
    if(this.modern)this.scene.add(this.sun,this.sun.target,this.contact);
    this.host.dataset.structure=String(this.scene.getObjectByName('expedition-structure')?.userData.parts??0);
  }
  private fillLight = new THREE.PointLight(0xbdefff,36000,580,2);
  private selfOutfit:AvatarOutfit = {};
  private lastPlayers:PlayerState[] = [];
  private lastSelf:string|null = null;
  private failedTextures = new Set<string>();
  private colliders: THREE.Mesh[] = [];
  private cameraObstacles: THREE.Mesh[] = [];
  private portals: THREE.Mesh[] = [];
  private observer: ResizeObserver;
  private ray = new THREE.Raycaster();
  private abort = new AbortController();
  private geometryCache = new Map<string, THREE.BufferGeometry>();
  private materialCache = new Map<string, THREE.MeshBasicMaterial>();
  private views = new Map<number, RoomScene>();
  private active: RoomScene | null = null;
  private portalTargets = new Map<string, THREE.WebGLRenderTarget>();
  private portalMaterials = new Map<string, THREE.ShaderMaterial>();
  private runtime: LegacyRuntime;
  private audio: LegacyAudio;
  private portalCamera = new THREE.PerspectiveCamera();
  private portalCooldown = 0;
  private renderedFrames = 0;
  private lastPortalTime = -Infinity;
  private lastPortalEye = new THREE.Matrix4();
  private walking = true;
  private velocityY = 0;
  private peerRoot = new THREE.Group();
  private peers = new Map<string, THREE.Group>();
  private extraMaterials: THREE.Material[] = [];
  private extraTextures: THREE.Texture[] = [];
  private mirrors = new Set<Reflector>();
  private mirrorDepth = 0;
  private renderingPortal = false;
  private repository: WorldRepository;
  private visitGeneration = 0;
  private disposed = false;
  private prefetching = new Set<number>();

  get currentRoomId() { return this.room?.id ?? null; }

  constructor(private host: HTMLElement, private data: WorldData, private callbacks: Callbacks) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x080b10);
    const canvas = this.renderer.domElement;
    canvas.tabIndex = 0;
    canvas.setAttribute('data-testid', 'world-canvas');
    canvas.setAttribute('aria-label', 'Тривимірний світ. WASD — рух; стрілки — поворот; перетягування мишею — огляд.');
    this.host.appendChild(canvas);
    this.root.rotation.x = -Math.PI / 2; // Original scenes use Z-up.
    this.backgroundRoot.rotation.x = -Math.PI / 2;
    this.scene.add(this.root);
    this.scene.add(this.selfRoot);
    this.backgroundScene.add(this.backgroundRoot);
    this.renderer.autoClear = false;
    this.audio = new LegacyAudio(callbacks.status);
    this.avatarAssets = new AvatarAssets(data);
    this.setSelfAvatar(data.avatars?.[0]?.id ?? '');
    this.runtime = new LegacyRuntime(data, {
      texture: (target, url) => target.traverse(child => {
        if (child instanceof THREE.Mesh && (child.material instanceof THREE.MeshBasicMaterial || child.material instanceof THREE.MeshLambertMaterial || child.userData.actionMaterial instanceof THREE.MeshBasicMaterial)) {
          if (child.userData.actionMaterial) child.material = child.userData.actionMaterial;
          if (!child.userData.animatedMaterial) {
            child.material = child.material.clone(); child.userData.animatedMaterial = true;
            this.extraMaterials.push(child.material);
            child.userData.actionMaterial = child.material;
            if (isPortal(child.userData.node)) child.userData.fallback = child.material;
          }
          child.material.map = this.texture(url); child.material.color.setHex(0xffffff); child.material.needsUpdate = true;
          this.bindAnimation(child.material, url);
        }
      }),
      teleport: action => {
        const worldId = action.world ? action.worldId : action.sourceWorldId;
        const world = data.worlds?.find(w => w.id === worldId);
        const room = data.rooms.find(r => (r.name === action.room || (!action.room && r.name === world?.defaultRoom)) && (!worldId || r.worldId === worldId));
        if (!room || (action.world && !action.worldId)) { callbacks.status(`Світ ще не імпортовано: ${action.world ?? action.room}`); return; }
        void this.visitRoom(room.id).then(opened => {
          if (!opened) return;
          if (!action.defaultCoordinates) {
            const xyz = this.get(action.coords)?.xyz;
            if (xyz) this.camera.position.set(xyz[0], xyz[2], -xyz[1]);
            this.yaw = THREE.MathUtils.degToRad(action.angle ?? 0); this.orient();
          }
          callbacks.portal(room.name, room.id);
        }).catch(error => callbacks.status(String(error.message ?? error)));
      },
      message: callbacks.status, avatar: source => callbacks.avatar?.(source), external: url => callbacks.external?.(url),
      sound: action => this.audio.play(action),
    });
    this.repository = new WorldRepository(data, objects => this.runtime.registerObjects(objects));
    const options = { signal: this.abort.signal };
    const press=(event:KeyboardEvent|MouseEvent)=>{
      if(this.preview||event.metaKey||event.ctrlKey||event.altKey)return;
      const raw='code' in event?event.code:mouseCode(event.button);
      if(!raw)return;
      const code=mapped(this.bindings,raw);
      if(!('code' in event) && code!==raw){event.preventDefault();canvas.focus()}
      const repeat='repeat' in event && event.repeat;
      if(this.walking&&code==='Space'){
        event.preventDefault();
        if(!repeat)this.jump();
        return;
      }
      if(code==='KeyE'&&this.walking){
        event.preventDefault();
        if(!repeat)this.startAction();
        return;
      }
      if(code==='KeyZ'||code==='KeyB'){event.preventDefault();this.keys.add(code);return}
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight'].includes(code)) {
        event.preventDefault();
        this.keys.add(code);
      }
    };
    const release=(event:KeyboardEvent|MouseEvent)=>{
      const raw='code' in event?event.code:mouseCode(event.button);
      if(!raw)return;
      const action=mapped(this.bindings,raw);
      if(!('code' in event)&&event.target===canvas&&action!==raw)event.preventDefault();
      if(action==='KeyE')this.releaseAction();
      this.keys.delete(action);
    };
    canvas.addEventListener('keydown',press,options);
    canvas.addEventListener('mousedown',press,options);
    canvas.addEventListener('auxclick',event=>{
      const raw=mouseCode(event.button);
      if(raw&&mapped(this.bindings,raw)!==raw)event.preventDefault();
    },options);
    window.addEventListener('keyup',release,options);
    window.addEventListener('mouseup',release,options);
    window.addEventListener('blur', () => this.stopMovement(), options);
    document.addEventListener('visibilitychange', () => { this.last=0; if (document.hidden) this.stopMovement(); }, options);
    canvas.addEventListener('blur', () => this.stopMovement(), options);
    document.addEventListener('mousemove',e=>{
      if(document.pointerLockElement===canvas)this.look(e.movementX,e.movementY);
    },options);
    document.addEventListener('pointerlockchange',()=>this.stopMovement(),options);
    canvas.addEventListener('contextmenu',e=>{e.preventDefault()},options);
    canvas.addEventListener('pointerdown', event => {
      if(this.preview||(!event.isPrimary&&!this.modern)||this.pointer)return;
      if(event.button!==0&&event.button!==2)return;
      canvas.focus();
      if(document.pointerLockElement===canvas){this.interact();return;}
      if(this.modern&&event.pointerType==='mouse'&&canvas.requestPointerLock&&
        (this.mouseMode==='lock'||(this.mouseMode==='hybrid'&&event.button===2))){
        Promise.resolve(canvas.requestPointerLock()).catch(()=>{this.mouseMode='cursor';this.callbacks.status('Огляд недоступний. Перетягніть мишу.')});
        return;
      }
      this.dragging = true;
      this.moved = false;
      this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    }, options);
    canvas.addEventListener('pointermove', event => {
      if (!this.dragging || !this.pointer || this.pointer.id !== event.pointerId) return;
      // movementX/Y can be zero or inconsistent for touch / captured pointers.
      const dx = event.clientX - this.pointer.x, dy = event.clientY - this.pointer.y;
      if (Math.hypot(event.clientX - this.pointer.startX, event.clientY - this.pointer.startY) > 4) this.moved = true;
      this.pointer.x = event.clientX; this.pointer.y = event.clientY;
      this.look(dx,dy);
    }, options);
    canvas.addEventListener('pointerup', event => {
      if (this.pointer?.id !== event.pointerId) return;
      this.dragging = false;
      this.pointer = null;
      if (!this.moved&&event.button===0) this.pickObject(event);
    }, options);
    const stopDrag = () => { this.dragging = false; this.pointer = null; };
    canvas.addEventListener('pointercancel', stopDrag, options);
    canvas.addEventListener('lostpointercapture', stopDrag, options);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.resize();
    this.frameId = requestAnimationFrame(this.animate);
  }

  private get(id?: number) {
    return id === undefined ? undefined : this.data.graph.objects[id];
  }

  private texture(url: string, avatar = false, billboard = false): THREE.Texture {
    if (!url.startsWith('/imported/')) throw new Error('Unexpected asset URL');
    const cacheKey = billboard ? url + ':sprite' : avatar ? url + ':avatar' : url;
    let texture = this.textures.get(cacheKey);
    if (!texture) {
      this.pendingTextures++;
      this.host.dataset.assetsReady = 'false';
      const finished = () => {
        this.pendingTextures--;
        // A portal target can still hold the frame drawn before the panorama
        // loaded. Refresh it before advertising the completed frame.
        if (this.pendingTextures === 0) this.lastPortalTime = -Infinity;
      };
      texture = this.textureLoader.load(url, finished, undefined, () => {
        // Provide a valid surface even when a downloaded image cannot decode.
        const tile=document.createElement('canvas');tile.width=tile.height=32;
        const ctx=tile.getContext('2d')!;
        ctx.fillStyle='#84909a';ctx.fillRect(0,0,32,32);
        ctx.strokeStyle='#76818b';ctx.strokeRect(.5,.5,31,31);
        texture!.image=tile;texture!.needsUpdate=true;
        this.failedTextures.add(url);
        this.host.dataset.failedTextures=String(this.failedTextures.size);
        finished();
        this.callbacks.status('Не вдалося завантажити одну з текстур. Перевірте імпорт.');
      });
      texture.colorSpace = THREE.SRGBColorSpace;
      // Native UVs count image rows from the top, like the decoded PNGs.
      texture.flipY = billboard;
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
      if (billboard) texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.anisotropy=this.anisotropy();
      texture.magFilter = this.pixelated ? THREE.NearestFilter : THREE.LinearFilter;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      this.textures.set(cacheKey, texture);
    }
    return texture;
  }

  private material(node?: LegacyObject, batch?: ModelBatch, surfaceSide: THREE.Side = THREE.DoubleSide, decal = false): THREE.MeshBasicMaterial {
    const url = batch?.texture ?? node?.textureUrl;
    const rgb = batch?.color ?? (node?.color ?? [160, 160, 160]).map(c => c / 255);
    const opacity = THREE.MathUtils.clamp(batch?.opacity ?? node?.opacity ?? 1, 0, 1);
    const side = batch ? (batch.doubleSided ? THREE.DoubleSide : THREE.FrontSide) : surfaceSide;
    const key = JSON.stringify([url, rgb, opacity, node?.embeddedTexture, side, decal]);
    const cached = this.materialCache.get(key);
    if (cached) return cached;
    let map = url ? this.texture(url) : null;
    const embedded = this.get(node?.embeddedTexture);
    if (!map && embedded?.type === 'StringTexture') {
      const canvas = document.createElement('canvas');
      canvas.width = 512; canvas.height = 128;
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = `#${new THREE.Color((embedded.background ?? 0) & 0xffffff).getHexString()}`;
      ctx.fillRect(0, 0, 512, 128);
      ctx.fillStyle = `#${new THREE.Color((embedded.foreground ?? 0xffffff) & 0xffffff).getHexString()}`;
      ctx.font = `${Math.min(embedded.size ?? 24, 64)}px Arial`;
      ctx.textBaseline = 'middle';
      ctx.fillText(embedded.text ?? '', 8, 64, 496);
      map = new THREE.CanvasTexture(canvas);
      map.flipY=false;
      map.wrapS=map.wrapT=THREE.RepeatWrapping;
      map.colorSpace = THREE.SRGBColorSpace;
    }
    // RenderWare's stored fallback colours are often palette placeholders.
    // Textured surfaces use the decoded original image without those tints.
    const color = map ? new THREE.Color(0xffffff) : new THREE.Color().setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
    const material = new THREE.MeshBasicMaterial({ map, color, side,
      polygonOffset: decal, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      transparent: opacity < 1, opacity, wireframe: this.wireframe, alphaTest: 0.01 });
    this.materialCache.set(key, material);
    if (url) this.bindAnimation(material, url);
    return material;
  }

  private bindAnimation(material: THREE.MeshBasicMaterial | THREE.MeshLambertMaterial, url: string) {
    const sequence = this.data.textureAnimations?.[url];
    if (sequence?.frames.length) {
      const maps=sequence.frames.map(frame=>this.texture(frame));
      material.map=maps[0];
      this.animatedMaterials.set(material, {sequence,maps,elapsed:0,index:0});
    }
    else this.animatedMaterials.delete(material);
  }

  private reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  private prepareView(view: RoomScene, camera: THREE.Camera) {
    view.updateStructure?.(camera);
    if(this.modern&&view.source.name==='CLUB'){
      const light=view.scene.getObjectByName('expedition-structure')?.userData.clubLight;
      if(light&&this.avatarAnimationsEnabled&&!this.reducedMotion.matches)light.uniforms.phase.value=performance.now()*.0012;
    }
    const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    for (const mesh of view.meshes) if (mesh.userData.hologram) {
      const local = mesh.parent!.worldToLocal(eye.clone());
      const node = mesh.userData.node as LegacyObject;
      const sides = node.sideUrls;
      if (sides && sides.length > 1) {
        const index = hologramSide(local.x, local.y, sides.length);
        (mesh.material as THREE.MeshBasicMaterial).map = this.texture(sides[index]);
        mesh.userData.side = index;
      }
      mesh.rotation.z = Math.atan2(local.y,local.x) - Math.PI / 2;
      mesh.updateMatrixWorld(true);
    }
  }

  private geometry(key: string, positions: number[], uv: number[]): THREE.BufferGeometry {
    let geometry = this.geometryCache.get(key);
    if (!geometry) {
      geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.computeVertexNormals();
      geometry.computeBoundingBox();
      this.geometryCache.set(key, geometry);
    }
    return geometry;
  }

  private build(id: number, ancestors: Set<number>, background: boolean, view: RoomScene,
    layer: 'objects' | 'environment' | 'portal' = 'objects'): THREE.Object3D | null {
    const node = this.get(id);
    if (!node || node.invalidTransform || ancestors.has(id)) return null;
    const branch = new Set(ancestors).add(id);
    const group = new THREE.Group();
    group.userData.nodeId = id;
    group.userData.bumpable = ((node.flags ?? 0) & 2) !== 0;
    view.nodes.set(id, group);
    group.name = node.name ?? node.type;
    if (node.matrix) {
      group.matrix.fromArray(node.matrix);
      group.matrixAutoUpdate = false;
    }
    group.visible = node.flags === undefined || (node.flags & 1) !== 0;
    const addMesh = (geometry: THREE.BufferGeometry, material: THREE.MeshBasicMaterial) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = group.name;
      mesh.userData.node = node;
      group.add(mesh);
      if (!background) view.meshes.push(mesh);
      if (!background && ((node.flags ?? 0) & 2)) view.colliders.push(mesh);
      if (!background && isPortal(node) && node.farRoom) {
        view.portals.push(mesh);
        mesh.userData.fallback = material;
      }
      return mesh;
    };
    if (isMirror(node) && !background && view.meshes.filter(mesh => mesh instanceof Reflector).length < 16) {
      const geometry = new THREE.PlaneGeometry(1, 1).translate(.5, .5, 0);
      const mirror = new LegacyMirror(geometry, {
        enabled: () => !this.mirrorDepth && !this.wireframe,
        enter: () => { this.mirrorDepth++; }, leave: () => { this.mirrorDepth--; },
        background:view.background, backgroundRoot:view.backgroundRoot, self:this.selfRoot,
        prepare: camera => this.prepareView(view, camera),
        portals: camera => {
          const saved = view.portals.map(portal=>portal.material);
          this.renderPortals(view,camera,[-id]);
          return () => view.portals.forEach((portal,i)=>{portal.material=saved[i];});
        },
      });
      mirror.rotation.x = Math.PI / 2;
      mirror.userData.node = node;
      group.add(mirror); view.meshes.push(mirror); view.colliders.push(mirror); this.mirrors.add(mirror);
    } else if (['Rect', 'WebPageWall', 'WearWall', 'VideoWall', 'Mirror'].includes(node.type) || isPortal(node)) {
      const u = node.u ?? 1, v = node.v ?? 1;
      const offset = (value:number, tile:number) => {const scaled=value*tile; return scaled-2*Math.floor(scaled/2);};
      const x = offset(node.uOff ?? 0,u), y = offset(node.vOff ?? 0,v);
      const flipU = !!((node.flags ?? 0) & 0x80000), flipV = !!((node.flags ?? 0) & 0x100000);
      const left = flipU ? x+u : x, right = flipU ? x : x+u;
      const bottom = flipV ? y : y+v, top = flipV ? y+v : y;
      const geometry = this.geometry(`rect-${id}`, [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1],
        [left,bottom,right,bottom,right,top,left,bottom,right,top,left,top]);
      // Posters and floor markings sit flush with the RoomEnvironment.
      // Its own floors can also be non-colliding, so flags alone don't
      // distinguish the two layers. Door panels can overlap a portal too.
      const surface = this.get(node.material);
      const decoration = layer === 'objects' && ((node.flags ?? 0) & 3) === 1;
      const decal = node.type === 'Rect' && (decoration || layer === 'portal') && !!(surface?.textureUrl || surface?.embeddedTexture);
      addMesh(geometry, this.material(surface, undefined, THREE.FrontSide, decal));
    } else if (node.type === 'Hologram' && node.textureUrl) {
      const material = this.material(node).clone();
      this.extraMaterials.push(material);
      this.bindAnimation(material, node.textureUrl);
      const mesh = addMesh(this.geometry(`hologram-${id}`, [.5,0,-.5,-.5,0,-.5,-.5,0,.5,.5,0,-.5,-.5,0,.5,.5,0,.5], [0,1,1,1,1,0,0,1,1,0,0,0]), material);
      mesh.userData.hologram = true;
      node.sideUrls?.forEach(url=>this.texture(url));
      (mesh.material as THREE.MeshBasicMaterial).transparent = true;
    } else if (node.type === 'Polygon' && node.vertices && node.vertices.length >= 15) {
      const vertices: THREE.Vector3[] = [], uv: number[][] = [];
      for (let i = 0; i < node.vertices.length; i += 5) { vertices.push(new THREE.Vector3().fromArray(node.vertices, i)); uv.push(node.vertices.slice(i + 3, i + 5)); }
      const x = vertices[1].clone().sub(vertices[0]).normalize();
      let normal = new THREE.Vector3();
      for (let i = 2; i < vertices.length && normal.lengthSq() < 1e-9; i++) normal.crossVectors(x, vertices[i].clone().sub(vertices[0]));
      const y = new THREE.Vector3().crossVectors(normal.normalize(), x).normalize();
      const points = vertices.map(v => { const p = v.clone().sub(vertices[0]); return new THREE.Vector2(p.dot(x), p.dot(y)); });
      const indices = THREE.ShapeUtils.triangulateShape(points, []).flat();
      addMesh(this.geometry(`polygon-${id}`, indices.flatMap(i => vertices[i].toArray()), indices.flatMap(i => uv[i])), this.material(this.get(node.material)));
    } else if (node.type === 'RectPatch') {
      const x = node.xDim ?? 1, y = node.yDim ?? 1, z = node.heights ?? [0, 0, 0, 0];
      const points = [[0, 0, z[0]], [0, y, z[1]], [x, y, z[2]], [x, 0, z[3]]];
      const positions = [0, 1, 2, 0, 2, 3].flatMap(i => points[i]);
      const u = node.xTile ?? 1, v = node.yTile ?? 1;
      addMesh(this.geometry(`patch-${id}`, positions, [0, 0, 0, v, u, v, 0, 0, u, v, u, 0]), this.material(this.get(node.material)));
    } else if (['Shape', 'PosableShape', 'SubclumpShape', 'VehicleShape'].includes(node.type) && node.url) {
      this.data.models[node.url]?.batches.forEach((batch, i) => {
        const base = this.material(undefined, batch);
        const lit = new THREE.MeshLambertMaterial({map:base.map,color:base.color,side:base.side,opacity:base.opacity,transparent:base.transparent,alphaTest:base.alphaTest,wireframe:this.wireframe});
        if (batch.texture) this.bindAnimation(lit, batch.texture);
        this.extraMaterials.push(lit);
        const mesh = new THREE.Mesh(this.geometry(`${node.url}-${i}`, batch.positions, batch.uvs), lit);
        mesh.userData.node = node; group.add(mesh);
        if (!background) { view.meshes.push(mesh); if ((node.flags ?? 0) & 2) view.colliders.push(mesh); }
      });
    }
    const childLayer = node.type === 'RoomEnvironment' ? 'environment' : isPortal(node) ? 'portal' : layer;
    for (const child of node.children ?? []) {
      const value = this.build(child, branch, background, view, childLayer);
      if (value) group.add(value);
    }
    return group;
  }

  private createView(id: number): RoomScene {
    const cached = this.views.get(id);
    if (cached) { this.views.delete(id); this.views.set(id, cached); return cached; }
    const room = this.get(id)!;
    const view: RoomScene = { source:room, scene: new THREE.Scene(), root: new THREE.Group(), background: new THREE.Scene(), backgroundRoot: new THREE.Group(), nodes: new Map(), meshes: [], portals: [], colliders: [] };
    view.root.rotation.x = view.backgroundRoot.rotation.x = -Math.PI / 2;
    view.scene.add(view.root); view.background.add(view.backgroundRoot);
    // Original Room exposes a directional light and an opposite half-strength
    // light. Prelit wall textures remain unlit to avoid applying light twice.
    const position = this.get(room.lightPosition)?.xyz ?? [-1, 1, -1];
    const lightColor = (room.lightColor ?? 0xffffff) & 0xffffff;
    for (const scene of [view.scene, view.background]) {
      scene.add(new THREE.AmbientLight(0xffffff, .45));
      for (const [sign, strength] of [[1, .6], [-1, .3]]) {
        const light = new THREE.DirectionalLight(lightColor, strength);
        light.position.set(sign * position[0], sign * position[2], -sign * position[1]);
        scene.add(light);
      }
    }
    view.background.background = new THREE.Color(room.sky == null ? 0x080b10 : room.sky & 0xffffff);

    this.views.set(id, view);
    if (room.background) {
      const value = this.build(room.background, new Set(), true, view);
      if (value) view.backgroundRoot.add(value);
    }
    for (const child of [...(room.children ?? []), ...(room.environment ? [room.environment] : [])]) {
      const value = this.build(child, new Set(), false, view);
      if (value) view.root.add(value);
    }
    view.root.updateMatrixWorld(true);
    this.styleScene(view);
    return view;
  }

  async visitRoom(id: number) {
    const generation = ++this.visitGeneration;
    this.stopMovement();
    this.loadingPacket=true;
    this.host.dataset.assetsReady = 'false';
    try { await this.repository.loadRoom(id); }
    finally {
      if(generation===this.visitGeneration){
        this.loadingPacket=false;
        this.host.dataset.assetsReady=String(this.pendingTextures===0);
      }
    }
    if (this.disposed || generation !== this.visitGeneration) return false;
    if(this.currentRoomId!==id){
      const room=this.get(id);
      if(!room||!['Room','WrStaircase','WrRamp','Stair'].includes(room.type))throw new Error('Відсутня геометрія кімнати');
      this.setRoom(id);
    }
    this.host.dataset.assetsReady = String(this.pendingTextures === 0);
    return true;
  }

  setRoom(id: number, arrival?: THREE.Matrix4) {
    const room = this.get(id);
    if (!room || !['Room', 'WrStaircase', 'WrRamp', 'Stair'].includes(room.type)) return;
    this.visitGeneration++;
    this.loadingPacket=false;
    for (const cached of this.views.values()) for (const portal of cached.portals) portal.material = portal.userData.fallback;
    this.portalTargets.forEach(target => target.dispose()); this.portalTargets.clear();
    this.portalMaterials.forEach(material => material.dispose()); this.portalMaterials.clear();
    this.screen.clear();
    this.audio.clear();
    this.room = room;
    this.prefetching.clear();
    this.stopMovement();
    const view = this.createView(id);
    this.active = view; this.scene = view.scene; this.root = view.root;
    this.backgroundScene = view.background; this.backgroundRoot = view.backgroundRoot;
    this.colliders = view.colliders; this.portals = view.portals;
    this.cameraObstacles = [...new Set([...view.colliders, ...view.portals])];
    for (const [nodeId, object] of view.nodes) {
      const source = this.get(nodeId)!;
      if (source.matrix) object.matrix.fromArray(source.matrix);
      object.visible = source.flags === undefined || (source.flags & 1) !== 0;
      object.userData.bumpable = ((source.flags ?? 0) & 2) !== 0;
      if (source.type === 'AnimatingDoor') object.userData.doorOpen = false;
    }
    this.refreshSky(view);
    this.scene.add(this.peerRoot, this.selfRoot);
    this.syncLighting();
    if(this.modern)this.scene.add(this.fillLight);
    this.root.updateMatrixWorld(true);
    for (const object of Object.values(this.data.graph.objects)) {
      if (object.type === 'AnimateAction' && view.nodes.has(this.actionOwner(object.id))) {
        object.frameUrls?.forEach(url => this.texture(url));
      }
    }
    this.host.dataset.assetsReady = String(this.pendingTextures === 0);
    if (arrival) {
      arrival.decompose(this.camera.position, this.camera.quaternion, new THREE.Vector3());
      const euler = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
      this.yaw = euler.y; this.pitch = euler.x; this.orient();
    } else this.resetCamera();
    this.velocityY = 0;
    this.runtime.enter(view.nodes);
    this.portalCooldown = performance.now() + 350;
    this.host.dataset.portalViews = '0';
    this.lastPortalTime=-Infinity;
    this.updateViewCamera();
    this.emitStats(0);
    this.trimViews();
  }

  private trimViews() {
    // Keep the active room and its directly visible destinations. Evict old
    // room graphs and GPU buffers as the visitor explores a large archive.
    const keep = new Set([this.room!.id, ...this.portals.map(p => this.destinationRoom(p.userData.node)?.id).filter((id): id is number => id !== undefined)]);
    const retiredMaterials: THREE.Material[] = [];
    for (const [id, view] of this.views) if (this.views.size > Math.max(12, keep.size) && !keep.has(id)) {
      for (const root of [view.root, view.backgroundRoot]) root.traverse(object => retiredMaterials.push(...(object.userData.legacyMaterials ?? [])));
      releaseArchitecture(view.scene);
      this.views.delete(id);
    }
    const geometry = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), maps = new Set<THREE.Texture>();
    for (const view of this.views.values()) for (const root of [view.root, view.backgroundRoot]) root.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      geometry.add(object.geometry);
      for (const mat of [object.material, object.userData.originalFinish, object.userData.fallback, object.userData.actionMaterial].flat().filter(Boolean)) {
        materials.add(mat);
        if (mat.map) maps.add(mat.map);
      }
    });
    for (const [key, value] of this.geometryCache) if (!geometry.has(value)) { value.dispose(); this.geometryCache.delete(key); }
    for (const mirror of this.mirrors) if (!geometry.has(mirror.geometry)) { mirror.dispose(); mirror.geometry.dispose(); this.mirrors.delete(mirror); }
    for (const [key, value] of this.materialCache) if (!materials.has(value)) {
      if (value.map instanceof THREE.CanvasTexture) value.map.dispose();
      value.dispose(); this.materialCache.delete(key);
    }
    for (const material of retiredMaterials) if (!materials.has(material)) material.dispose();
    for (const material of this.animatedMaterials.keys()) if (!materials.has(material)) this.animatedMaterials.delete(material);
    this.extraMaterials = this.extraMaterials.filter(material => { if (materials.has(material)) return true; material.dispose(); return false; });
    for (const binding of this.animatedMaterials.values()) binding.maps.forEach(map=>maps.add(map));
    for (const view of this.views.values()) for (const mesh of view.meshes) {
      (mesh.userData.node as LegacyObject)?.sideUrls?.forEach(url=>{ const map=this.textures.get(url); if(map) maps.add(map); });
    }
    for (const [key, value] of this.textures) if (!maps.has(value) && !key.endsWith(':avatar') && !key.endsWith(':sprite')) { value.dispose(); this.textures.delete(key); }
    this.host.dataset.cachedRooms = String(this.views.size);
  }

  resetCamera() {
    if (!this.room) return;
    this.stopMovement(); this.velocityY=0;
    const xyz = this.get(this.room.spawn)?.xyz ?? [0, 0, 150];
    this.camera.position.set(xyz[0], xyz[2], -xyz[1]);
    const axis = this.get(this.room.axis)?.xyz ?? [0, 0, -1];
    const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(axis[0], axis[2], -axis[1]).normalize(), THREE.MathUtils.degToRad(this.room.angle ?? 0));
    const direction = new THREE.Vector3(0, 0, -1).applyQuaternion(rotation);
    this.yaw = Math.atan2(-direction.x, -direction.z);
    this.pitch = 0;
    this.orient();
    if (this.walking) { this.ensureSpawnSupport(); this.floor(true); }
    this.updateViewCamera();
    this.emitStats(0);
  }

  private ensureSpawnSupport() {
    if (!this.active) return;
    this.host.dataset.spawnAdjusted = 'false';
    const position=this.camera.position;
    this.ray.set(position.clone().add(new THREE.Vector3(0,100,0)),new THREE.Vector3(0,-1,0));this.ray.far=50_000;
    const floorFace=(mesh:THREE.Object3D,normal:THREE.Vector3)=>
      normal.y>.6 || (mesh.userData.node?.type==='RectPatch' && Math.abs(normal.y)>.6);
    const support=this.collisionHits(this.active.meshes).find(hit=>hit.face &&
      (this.visible(hit.object)||hit.object.userData.node?.type==='RectPatch') && !isPortal(hit.object.userData.node) &&
      hit.point.y<=position.y+45 && floorFace(hit.object,hit.face.normal.clone().transformDirection(hit.object.matrixWorld)));
    if (support) {position.y=support.point.y+120;return;}
    // Some original transit rooms retain the generic (500,500) spawn even
    // though their authored floor is only 250 units wide. Direct room visits
    // must land on real floor geometry, not outside that room in the void.
    let best:THREE.Vector3|undefined,score=Infinity;
    const triangle=new THREE.Triangle(),normal=new THREE.Vector3(),closest=new THREE.Vector3();
    for (const mesh of this.active.meshes) {
      if ((!this.visible(mesh)&&mesh.userData.node?.type!=='RectPatch')||isPortal(mesh.userData.node)||mesh instanceof Reflector) continue;
      const points=mesh.geometry.getAttribute('position'),indices=mesh.geometry.index;
      for (let i=0;i+2<(indices?.count??points.count);i+=3) {
        for (const [vertex,offset] of [[triangle.a,0],[triangle.b,1],[triangle.c,2]] as const)
          vertex.fromBufferAttribute(points,indices?indices.getX(i+offset):i+offset).applyMatrix4(mesh.matrixWorld);
        if (!floorFace(mesh,triangle.getNormal(normal))) continue;
        const distance=triangle.closestPointToPoint(position,closest).distanceToSquared(position);
        if(distance<score){score=distance;best=triangle.getMidpoint(new THREE.Vector3());}
      }
    }
    if(best){position.copy(best).add(new THREE.Vector3(0,120,0));this.host.dataset.spawnAdjusted='true';}
  }

  private orient() {
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
  }

  focus() { this.renderer.domElement.focus(); }
  steer(side:number,forward:number){
    if(this.modern)this.stick.set(side,forward).clampLength(0,1);
  }
  jump(){
    if(this.walking&&this.grounded&&this.crouch<.1&&!this.preview){
      this.velocityY=335;this.grounded=false;
    }
  }
  setKey(key: string, down: boolean) { if (down) this.keys.add(key); else this.keys.delete(key); }
  stopMovement() {
    clearTimeout(this.hold);this.choicePending=false;
    this.motion.set(0,0);
    this.keys.clear();
    this.velocity.setScalar(0);
    this.stick.set(0,0);
    this.dragging = false;
    this.pointer = null;
  }
  getPose() {
    return { position: [this.camera.position.x, -this.camera.position.z, this.camera.position.y] as [number, number, number], yaw: this.yaw, pitch: this.pitch };
  }
  setPose(position: number[], yaw = this.yaw, pitch = this.pitch) {
    if (position.length !== 3 || !position.every(value => Number.isFinite(value) && Math.abs(value) <= 1_000_000) || !Number.isFinite(yaw) || !Number.isFinite(pitch)) return false;
    this.stopMovement(); this.velocityY = 0;
    this.camera.position.set(position[0], position[2], -position[1]);
    this.yaw = THREE.MathUtils.euclideanModulo(yaw + Math.PI, Math.PI * 2) - Math.PI;
    this.pitch = THREE.MathUtils.clamp(pitch, -1.4, 1.4);
    this.orient(); this.updateViewCamera(); this.emitStats(0);
    return true;
  }
  setCameraMode(value: 'first' | 'third') {
    this.cameraMode = value === 'third' ? 'third' : 'first';
    this.updateViewCamera();
  }
  setFieldOfView(value: number) {
    if (!Number.isFinite(value)) return;
    this.lastPortalTime=-Infinity;
    this.camera.fov = this.viewCamera.fov = THREE.MathUtils.clamp(value, 45, 100);
    this.camera.updateProjectionMatrix(); this.viewCamera.updateProjectionMatrix();
    this.host.dataset.fieldOfView = String(this.camera.fov);
  }
  setThirdPersonDistance(value: number) {
    if (!Number.isFinite(value)) return;
    this.thirdPersonDistance = THREE.MathUtils.clamp(value, 120, 600);
    this.updateViewCamera();
  }
  setSelfAvatar(avatarId: string, outfit: AvatarOutfit = {}) {
    const avatar = this.data.avatars?.find(value => value.id === avatarId) ?? this.data.avatars?.[0];
    if (!avatar || (this.selfAvatarId === avatar.id && this.selfOutfitKey === outfitKey(outfit))) return;
    const request = ++this.selfAvatarRequest;
    this.selfOutfitKey = outfitKey(outfit);
    this.selfOutfit = outfit;
    for (const child of [...this.selfRoot.children]) {
      child.userData.penguin?.dispose();
      (child.userData.avatarActor as AvatarActor | undefined)?.dispose();
      if (child instanceof THREE.Sprite) child.material.dispose();
      this.selfRoot.remove(child);
    }
    this.selfAvatarId = avatar.id;
    this.host.dataset.selfAvatar = avatar.id;
    this.host.dataset.selfAvatarKind = avatar.kind ?? 'billboard';
    this.host.dataset.selfOutfit = this.selfOutfitKey;
    this.host.dataset.selfAvatarJoints = '0';this.host.dataset.suit='';
    this.host.dataset.selfAvatarClip = '';
    this.host.dataset.avatarError = '';
    if(this.modern && ['penguin','bear'].includes(avatar.id)){
      this.selfRoot.add(new ExpeditionPenguin(avatar.id==='bear').root);
      this.host.dataset.selfAvatarKind='expedition';
      this.updateViewCamera();return;
    }
    if (avatar.kind === 'skeletal') {
      this.pendingTextures++; this.host.dataset.assetsReady = 'false';
      void this.avatarAssets.actor(avatar,outfit,url=>this.texture(url,true),this.modern).then(actor=>{
        if (request !== this.selfAvatarRequest || this.abort.signal.aborted) { actor.dispose(); return; }
        this.selfRoot.add(actor.object);this.host.dataset.suit=actor.object.children.find(c=>c instanceof THREE.SkinnedMesh)?.name??''; this.host.dataset.selfAvatarJoints = String(actor.skeleton.bones.length);
        void actor.play('idle'); this.updateViewCamera();
      }).catch(error=>{ if (!this.abort.signal.aborted) this.callbacks.status(`Персонаж: ${error.message}`); })
        .finally(()=>{ this.pendingTextures--; this.host.dataset.assetsReady = String(!this.loadingPacket && this.pendingTextures === 0); });
      return;
    }
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: avatar.url ? this.texture(avatar.url,false,true) : null, transparent: true, alphaTest: .1 }));
    const aspect = avatar.aspect ?? .8, height = Math.min(180, 240 / aspect);
    sprite.userData.baseHeight = height; sprite.userData.baseWidth = height * aspect;
    sprite.scale.set(height * aspect, height, 1); sprite.position.y = height / 2;
    this.selfRoot.add(sprite);
    this.host.dataset.selfAvatar = avatar.id;
    this.updateViewCamera();
  }
  setSelfGesture(gesture: string) {
    this.selfGesture = { name: gesture, started: Date.now(), until: Date.now() + 5000 };
  }
  private updateViewCamera() {
    this.camera.updateMatrixWorld(true);
    this.viewCamera.copy(this.camera, false);
    this.viewCamera.position.y-=this.crouch*38;
    this.selfRoot.position.copy(this.camera.position).add(new THREE.Vector3(0, -120, 0));
    let distance = 0;
    if (this.cameraMode === 'third') {
      const target = this.camera.position.clone().add(new THREE.Vector3(0, this.modern?-14-this.crouch*30:-8, 0));
      const offset = new THREE.Vector3(0, 0, this.thirdPersonDistance*(this.modern?(this.camera.aspect<.8?1.57:1.32):1)).applyQuaternion(this.camera.quaternion).add(new THREE.Vector3(0, this.modern?96:55, 0));
      distance = offset.length();
      this.ray.set(target, offset.clone().normalize()); this.ray.far = distance;
      // The chase camera stays in the player's room. Letting it independently
      // pass through a portal would render this room from outside its walls.
      const wall = this.collisionHits(this.cameraObstacles).find(hit => this.visible(hit.object) && (isPortal(hit.object.userData.node) || hit.object.parent?.userData.bumpable !== false));
      if (wall) distance = Math.max(12, wall.distance - 15);
      if(this.modern&&wall){
        // Keep the feet in frame when a portal clamps the chase distance.
        const halfHeight=distance*Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2));
        target.y=Math.min(target.y,this.selfRoot.position.y+halfHeight*.77);
        this.ray.set(target,offset.clone().normalize());this.ray.far=distance;
        const obstruction=this.collisionHits(this.cameraObstacles).find(hit=>this.visible(hit.object)&&
          (isPortal(hit.object.userData.node)||hit.object.parent?.userData.bumpable!==false));
        if(obstruction)distance=Math.max(12,obstruction.distance-15);
      }
      this.viewCamera.position.copy(target).addScaledVector(offset.normalize(), distance);
      this.viewCamera.lookAt(target);
    }
    const self = this.selfRoot.children[0];
    // At a wall, a full-size billboard can cover the entire viewport. Fade it
    // according to its projected height rather than merely the camera distance.
    const projectedHeight = self && distance > 0 ? self.userData.baseHeight / (2 * distance * Math.tan(THREE.MathUtils.degToRad(this.viewCamera.fov / 2))) : Infinity;
    // At a spawn against a wall, keep the head in frame until the eye
    // actually reaches the avatar. This affects only the local chase view.
    const scale=THREE.MathUtils.clamp((this.modern?.38:.60)/projectedHeight,this.modern?.22:.38,1);
    this.selfRoot.scale.setScalar(this.cameraMode==='third'?scale:1);
    if(!self?.userData.penguin&&!self?.userData.avatarActor?.locomotion)this.selfRoot.scale.y*=1-.23*this.crouch;
    if(this.cameraMode==='third'&&!this.modern)this.selfRoot.position.y+=78*(1-scale);
    const selfOpacity = THREE.MathUtils.smoothstep(distance,65,152);
    if (self instanceof THREE.Sprite) self.material.opacity = selfOpacity;
    self?.userData.penguin?.fade(THREE.MathUtils.smoothstep(distance,65,112));
    (self?.userData.avatarActor as AvatarActor | undefined)?.setOpacity(selfOpacity);
    this.selfRoot.visible = this.cameraMode === 'third' && distance >= 65 && !!self && selfOpacity > .02;
    this.viewCamera.updateMatrixWorld(true);
    this.host.dataset.cameraMode = this.cameraMode;
    this.host.dataset.crouched=String(this.crouch>.5);
    this.host.dataset.fieldOfView = String(this.camera.fov);
    this.host.dataset.cameraDistance = distance.toFixed(1);
    this.host.dataset.selfAvatarVisible = String(this.selfRoot.visible);
    this.host.dataset.selfAvatarOpacity = selfOpacity.toFixed(3);
  }
  setWalking(value: boolean) { this.walking = value; this.velocityY = 0; if (value) this.floor(true); }
  setAnimations(value: boolean) { this.runtime.enabled = value; this.avatarAnimationsEnabled = value; }
  setAudio(enabled: boolean, volume: number) { this.audio.configure(enabled, volume); }
  getActions() { return this.runtime.clickables(); }
  activateObject(id: number) { return this.runtime.click(id); }
  getPortals() { return this.portals.map(mesh => mesh.userData.node as LegacyObject)
    .map(node => ({ id: node.id, name: node.name ?? '', room: node.farRoom ?? '', world: node.farWorldId ?? node.farWorld ?? '', available: !!this.destinationRoom(node) })); }
  goPortal(id: number) { const mesh = this.portals.find(p => p.userData.node.id === id); if (mesh) this.travel(mesh, true); }

  private actionOwner(id: number) {
    return this.runtime.owner(id);
  }

  private destinationRoom(node: LegacyObject) {
    if (node.farWorld && !node.farWorldId) return null;
    const worldId = node.farWorld ? node.farWorldId : node.sourceWorldId;
    const room = this.data.rooms.find(r => r.name === node.farRoom && (!worldId || r.worldId === worldId));
    return room ?? null;
  }
  private destination(node: LegacyObject) {
    const room = this.destinationRoom(node);
    if (!room) return null;
    if (!this.get(room.id)) {
      if (this.prefetching.size < 8 && !this.prefetching.has(room.id)) {
        this.prefetching.add(room.id);
        void this.repository.loadRoom(room.id).then(()=>this.prefetching.delete(room.id)).catch(()=>{
          // Don't retry failed downloads every frame. Explicit travel can retry immediately.
          window.setTimeout(()=>this.prefetching.delete(room.id),15000);
        });
      }
      return null;
    }
    const view = this.createView(room.id);
    let far = node.farPortal ? view.nodes.get(node.farPortal) : undefined;
    if (!far && node.farPortalName) far = [...view.nodes.values()].find(v =>
      isPortal(this.get(v.userData.nodeId)) && this.get(v.userData.nodeId)?.name === node.farPortalName);
    if (!far && node.farSideIsPortal === false && node.farPosition) {
      far = new THREE.Group();
      const [x, y, z] = node.farPosition;
      const angle = THREE.MathUtils.degToRad(-(node.farAngle ?? 0));
      const matrix = new THREE.Matrix4().makeBasis(new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle)), new THREE.Vector3(0,1,0), new THREE.Vector3(-Math.sin(angle),0,Math.cos(angle)));
      // portalFrame reads native rectangle X/Z columns. The matrix is already in Three coordinates.
      matrix.makeBasis(new THREE.Vector3(Math.cos(angle),0,Math.sin(angle)), new THREE.Vector3(-Math.sin(angle),0,Math.cos(angle)), new THREE.Vector3(0,1,0));
      matrix.setPosition(x - .5 * Math.cos(angle), z, -y - .5 * Math.sin(angle));
      far.matrixWorld.copy(matrix);
    }
    if (!far) return null;
    view.root.updateMatrixWorld(true);
    return { room, view, far };
  }

  private travel(mesh: THREE.Mesh, centre = false) {
    const target = this.destinationRoom(mesh.userData.node);
    if (target && !this.get(target.id)) {
      const source = this.currentRoomId, generation = ++this.visitGeneration;
      this.stopMovement();
      this.callbacks.status(`Завантаження світу: ${target.worldId}…`);
      void this.repository.loadRoom(target.id).then(() => {
        if (!this.disposed && source === this.currentRoomId && generation === this.visitGeneration) this.travel(mesh, centre);
      }).catch(error => this.callbacks.status(String(error.message ?? error)));
      return;
    }
    const node = mesh.userData.node as LegacyObject, destination = this.destination(node);
    if (!destination) return;
    this.runtime.bump(node.id);
    this.camera.updateMatrixWorld(true);
    const matrix = portalTransform(mesh.matrixWorld, destination.far.matrixWorld);
    const momentum=this.velocity.clone().transformDirection(matrix).multiplyScalar(this.velocity.length());
    const held=[...this.keys];
    const arrival = matrix.multiply(this.camera.matrixWorld);
    const frame = portalFrame(destination.far.matrixWorld);
    const normal = new THREE.Vector3().setFromMatrixColumn(frame, 2);
    if (centre) {
      const position = new THREE.Vector3().setFromMatrixPosition(frame);
      position.addScaledVector(normal, 50);
      position.y += 120;
      const orientation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), normal, new THREE.Vector3(0, 1, 0)));
      arrival.compose(position, orientation, new THREE.Vector3(1, 1, 1));
    } else {
      const position = new THREE.Vector3().setFromMatrixPosition(arrival).addScaledVector(normal, 12);
      arrival.setPosition(position);
    }
    this.setRoom(destination.room.id, arrival);
    // Keep keyboard travel continuous only when crossing a paired opening.
    // Click teleports and direct room visits still stop at the destination.
    if(!centre&&this.walking&&this.currentRoomId===destination.room.id){
      for(const key of held)this.keys.add(key);
      this.velocity.set(momentum.x,0,momentum.z);
    }
    this.previousSelfPosition.copy(this.camera.position);
    if (node.setsAvatar && node.avatarUrl) this.callbacks.avatar?.(node.avatarUrl);
    this.callbacks.portal(destination.room.name, destination.room.id);
  }

  private visible(object: THREE.Object3D) {
    let value: THREE.Object3D | null = object;
    while (value) { if (!value.visible) return false; value = value.parent; }
    return true;
  }

  private supportRay=new THREE.Raycaster();
  private footProbe=(point:THREE.Vector3)=>{
    if(!this.active||!this.grounded||!this.walking)return;
    const base=this.floorLevel;
    const ray=this.supportRay;
    ray.ray.origin.set(point.x,base+29,point.z);
    ray.ray.direction.set(0,-1,0);ray.far=58;
    for(const hit of ray.intersectObjects(this.active.meshes,false)){
      if(!hit.face||isPortal(hit.object.userData.node)||(!this.visible(hit.object)&&hit.object.userData.node?.type!=='RectPatch'))continue;
      const normal=hit.face.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld));
      if(normal.y<0)normal.negate();
      if(normal.y>.65)return {height:hit.point.y-base,normal};
    }
  };

  private floor(snap = false, dt = 0) {
    if (!this.active) return;
    const start = this.camera.position.clone().add(new THREE.Vector3(0, snap ? 1 : 55, 0));
    this.ray.set(start, new THREE.Vector3(0, -1, 0)); this.ray.far = 5000;
    const hits = this.ray.intersectObjects(this.active.meshes).filter(hit => {
      if ((!this.visible(hit.object) && hit.object.userData.node?.type !== 'RectPatch') || isPortal(hit.object.userData.node) || !hit.face) return false;
      const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
      return Math.abs(normal.y) > .6 && hit.point.y <= this.camera.position.y - 60;
    });
    const ground = hits[0];
    // The original Room.floorHeight returns zero without a matching FloorPatch.
    const groundHeight = this.floorLevel = ground?.point.y ?? 0;
    if (snap) { this.camera.position.y = groundHeight + 120; return; }
    if(this.velocityY>0){
      this.ray.set(this.camera.position,new THREE.Vector3(0,1,0));this.ray.far=this.velocityY*dt+16;
      if(this.collisionHits(this.colliders).some(h=>this.visible(h.object)))this.velocityY=0;
    }
    this.grounded=false;
    this.velocityY -= 1000 * dt;
    this.camera.position.y += this.velocityY * dt;
    if (this.camera.position.y <= groundHeight + 120) { this.camera.position.y = groundHeight + 120; this.velocityY = 0;this.grounded=true; }
    if (this.camera.position.y < -10_000) this.resetCamera();
  }

  private collisionHits(meshes: THREE.Mesh[]) {
    // Rendering culls back faces, but walls still block movement from either
    // direction. Raycasting must not depend on the texture's visible side.
    const sides = new Map<THREE.Material, THREE.Side>();
    for (const mesh of meshes) for (const material of [mesh.material].flat()) {
      if (!sides.has(material)) { sides.set(material,material.side); material.side=THREE.DoubleSide; }
    }
    try { return this.ray.intersectObjects(meshes); }
    finally { for (const [material,side] of sides) material.side=side; }
  }

  // Keep the network pose anchored to the original 120-unit eye height.
  // Local movement tests use a shorter body while crouched.
  private lowCeiling(delta?:THREE.Vector3){
    const from=this.camera.position.clone();
    if(delta)from.add(delta);
    from.y-=108;
    this.ray.set(from,new THREE.Vector3(0,1,0));
    this.ray.far=126;
    return this.collisionHits(this.colliders).find(hit=>this.visible(hit.object)&&
      !isPortal(hit.object.userData.node)&&hit.object.parent?.userData.bumpable!==false)?.distance??Infinity;
  }

  private clearPath(delta: THREE.Vector3) {
    const distance = delta.length();
    if (!distance) return true;
    const duck=this.walking&&this.crouch>.75;
    if(this.modern&&this.walking&&this.grounded&&this.lowCeiling(delta)<(duck?84:126))return false;
    for (const height of duck?[-26,-60,-95]:[0,-60,-95]) {
      this.ray.set(this.camera.position.clone().add(new THREE.Vector3(0, height, 0)), delta.clone().normalize());
      this.ray.far = distance + 18;
      const hit = this.collisionHits(this.colliders).find(value => {
        if (!this.visible(value.object)) return false;
        const node = value.object.userData.node as LegacyObject;
        if (isPortal(node) && this.destination(node) && (node.type !== 'AnimatingDoor' || value.object.parent?.userData.doorOpen)) return false;
        return value.object.parent?.userData.bumpable !== false;
      });
      if (hit) { this.runtime.bump(hit.object.userData.node.id); return false; }
    }
    return true;
  }

  setWireframe(value: boolean) {
    this.finishes.wireframe(value);
    this.wireframe = value;
    this.materialCache.forEach(material => { material.wireframe = value; });
    this.extraMaterials.forEach(material => { if (material instanceof THREE.MeshBasicMaterial || material instanceof THREE.MeshLambertMaterial) material.wireframe = value; });
    if (value) this.portals.forEach(portal => { portal.material = portal.userData.fallback; });
  }

  private anisotropy(){
    return this.modern && !this.pixelated ? Math.min(this.quality==='high'?8:this.quality==='medium'?4:1,this.renderer.capabilities.getMaxAnisotropy()) : 1;
  }
  private styleScene(view:RoomScene){
    this.refreshSky(view);
    for(const mesh of view.meshes)this.finishes.apply(mesh,this.get(mesh.userData.node?.material),this.modern,this.anisotropy(),this.quality==='high');
    this.finishes.wireframe(this.wireframe);
    const compact=this.modern&&this.quality==='low';
    let structure=view.scene.getObjectByName('expedition-structure');
    if(structure&&(!this.modern||structure.userData.compact!==compact)){
      releaseArchitecture(view.scene);
      view.updateStructure=undefined;
      structure=undefined;
    }
    if(this.modern&&!structure){
      structure=architecture(view.source,view.portals);
      structure.userData.compact=compact;
      view.scene.add(structure);
      if(compact)view.updateStructure=architectureVisibility(structure);
    }
    for(const mirror of view.meshes)if(mirror instanceof LegacyMirror){
      const size=!this.modern?512:this.quality==='high'?768:this.quality==='low'?256:512;
      mirror.getRenderTarget().setSize(size,size);
    }
    for(const mesh of view.meshes){
      mesh.receiveShadow=this.modern&&!!mesh.userData.originalFinish;
      mesh.castShadow=this.modern&&mesh.userData.node?.type==='Shape'&&!mesh.userData.originalFinish;
    }
    const fill=view.scene.getObjectByName('expedition-fill');
    if(fill)view.scene.remove(fill);
    view.scene.fog=null;
    if(this.modern){
      const sky=new THREE.HemisphereLight(0xc2e3ff,0xc99477,.77);
      sky.name='expedition-fill';view.scene.add(sky);
      view.scene.fog=new THREE.FogExp2(0x7796b5,.000085);
    }
  }
  setModern(value:boolean){
    this.host.dataset.edition=value?'modern':'classic';
    if(this.modern===value)return;
    this.modern=value;this.crouch=0;this.stopMovement();
    if(this.quality==="auto")this.resetScale();
    if(value)this.scene.add(this.fillLight);
    else this.fillLight.removeFromParent();
    this.views.forEach(view=>this.styleScene(view));
    this.syncLighting();
    this.setPixelated(this.pixelated);
    const avatar=this.selfAvatarId;
    if(avatar==='penguin'||avatar==='bear'||this.selfRoot.children[0]?.userData.avatarActor||this.selfOutfit.suit){this.selfAvatarId='';this.setSelfAvatar(avatar,this.selfOutfit);}
    const players=this.lastPlayers, self=this.lastSelf;
    this.setPeers([],null);this.setPeers(players,self);
    this.resize();this.updateViewCamera();
  }
  setPixelated(value: boolean) {
    this.pixelated = value;
    this.textures.forEach(texture => {
      texture.magFilter = value ? THREE.NearestFilter : THREE.LinearFilter;
      texture.anisotropy=this.anisotropy();
      texture.needsUpdate = true;
    });
  }

  private resize() {
    this.lastPortalTime=-Infinity;
    const width = Math.max(1, this.host.clientWidth), height = Math.max(1, this.host.clientHeight);
    if(this.quality==='low'){
      const ratio=Math.min(window.devicePixelRatio,lowScale(width,height));
      if(this.renderer.getPixelRatio()!==ratio)this.renderer.setPixelRatio(ratio);
      this.host.dataset.renderScale=ratio.toFixed(2);
    }
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.viewCamera.aspect = this.camera.aspect;
    this.viewCamera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    // Targets created at a previous aspect ratio otherwise stretch portal views.
    for (const [key,target] of this.portalTargets) {
      const targetWidth = this.portalWidth(key,width);
      target.setSize(targetWidth, Math.max(128, Math.round(targetWidth / this.camera.aspect)));
    }
  }

  private portalWidth(key:string,width:number){
    const nested=key.replace(/^-[0-9]+-/,'').includes('-');
    const small=this.quality==='low'||(this.quality==='auto'&&this.modern&&this.renderer.getPixelRatio()<0.85);
    const maxSide=this.quality==='low'?(nested?128:256):nested?(small?192:384):small?384:this.modern&&this.quality==='high'?1152:768;
    return Math.max(1,Math.round(Math.min(width,maxSide,maxSide*this.camera.aspect)));
  }

  private pickPlayer(point:THREE.Vector2){
    if(!this.callbacks.player||!this.peers.size)return false;
    this.ray.setFromCamera(point,this.viewCamera);
    const box=new THREE.Box3(),hit=new THREE.Vector3();
    let closest=Infinity,selected='';
    for(const [id,group] of this.peers){
      if(!group.visible)continue;
      box.setFromCenterAndSize(group.position.clone().add(new THREE.Vector3(0,86,0)),new THREE.Vector3(70,172,70));
      if(!this.ray.ray.intersectBox(box,hit))continue;
      const distance=hit.distanceTo(this.ray.ray.origin);
      if(distance<closest&&hit.distanceTo(this.camera.position)<=(this.modern?320:10000)){
        closest=distance;selected=id;
      }
    }
    if(!selected)return false;
    this.ray.far=closest;
    if(this.collisionHits(this.colliders).some(h=>this.visible(h.object)))return false;
    const target=this.peers.get(selected)!.position.clone();
    target.y+=86;
    const delta=target.sub(this.camera.position);
    this.ray.far=delta.length();
    this.ray.set(this.camera.position,delta.normalize());
    if(this.collisionHits(this.colliders).some(h=>this.visible(h.object)))return false;
    this.callbacks.player(selected);
    return true;
  }
  private target(point:THREE.Vector2){
    this.ray.setFromCamera(point,this.viewCamera);
    this.ray.far=this.modern?this.viewCamera.position.distanceTo(this.camera.position)+320:10000;
    const hit=this.ray.intersectObjects(this.active?.meshes??[],false).find(h=>this.visible(h.object));
    if(!hit||this.modern&&hit.point.distanceTo(this.camera.position)>320)return;
    // The chase camera can see around corners. Verify the line of sight
    // from the player as well, including the back faces of solid walls.
    const start=this.camera.position.clone();
    start.y-=this.crouch*38;
    const ray=hit.point.clone().sub(start);
    this.ray.far=Math.max(0,ray.length()-1);
    this.ray.set(start,ray.normalize());
    if(this.collisionHits(this.colliders).some(h=>h.object!==hit.object&&this.visible(h.object)&&h.object.parent?.userData.bumpable!==false))return;
    const mesh=hit.object as THREE.Mesh;
    const node=mesh.userData.node as LegacyObject;
    const choices:Choice[]=[];
    if(node?.type==='WebPageWall'&&node.destination){
      const url=node.destination;
      choices.push({label:'Відкрити посилання',run:()=>this.callbacks.external?.(url)});
    }
    let primary:Choice|undefined;
    for(let obj:THREE.Object3D|null=mesh;obj;obj=obj.parent){
      const id=obj.userData.nodeId;
      if(!id)continue;
      const sensors=(this.get(id)?.handlers??[]).map(h=>this.get(h)).filter(sensor=>sensor?.type==='ClickSensor'&&sensor.actions?.length);
      if(!sensors.length)continue;
      for(const sensor of sensors){
        const ids=sensor!.actions!;
        const label=this.get(ids[0])?.name||sensor?.name||'Взаємодія';
        choices.push({label,run:()=>this.runtime.trigger(ids)});
      }
      primary={label:'Взаємодія',run:()=>this.runtime.click(id)};
      break;
    }
    if(this.portals.includes(mesh)&&this.destinationRoom(node)&&(node.type!=='AnimatingDoor'||mesh.parent?.userData.doorOpen)){
      choices.push({label:'Перейти · '+(node.farRoom||'Портал'),run:()=>this.travel(mesh,true)});
    }
    if(!choices.length)return;
    return {mesh,choices,...(primary??choices[0])};
  }
  interact(){
    if(!this.preview&&!this.pickPlayer(new THREE.Vector2()))this.target(new THREE.Vector2())?.run();
  }
  private pickObject(event: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const point = new THREE.Vector2((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
    this.updateViewCamera();
    if(this.pickPlayer(point))return;
    if(this.modern){this.target(point)?.run();return;}
    this.ray.setFromCamera(point, this.viewCamera);
    this.ray.far = 10_000;
    const hit = this.ray.intersectObjects(this.active?.meshes ?? []).find(value => this.visible(value.object));
    if (hit) {
      if (hit.object.userData.node?.type === 'WebPageWall' && hit.object.userData.node.destination) { this.callbacks.external?.(hit.object.userData.node.destination); return; }
      let object: THREE.Object3D | null = hit.object;
      while (object) {
        if (object.userData.nodeId && this.runtime.click(object.userData.nodeId)) return;
        object = object.parent;
      }
      if (this.portals.includes(hit.object as THREE.Mesh)) this.travel(hit.object as THREE.Mesh, true);
    }
  }

  // Portal shaders use screen coordinates. Restrict offscreen shading to
  // the projected opening, but keep the full projection near the eye plane.
  private portalScissor(mesh:THREE.Mesh,camera:THREE.PerspectiveCamera,target:THREE.WebGLRenderTarget){
    target.scissorTest=false;
    if(!this.modern)return;
    const min=new THREE.Vector2(1,1),max=new THREE.Vector2(-1,-1);
    const vertex=new THREE.Vector3(),uv=new THREE.Vector2();
    for(const x of [0,1])for(const z of [0,1]){
      vertex.set(x,0,z).applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      if(vertex.z>=-camera.near)return;
      vertex.applyMatrix4(camera.projectionMatrix);
      uv.set(.5+.5*vertex.x,.5+.5*vertex.y);
      min.min(uv);max.max(uv);
    }
    const left=Math.max(0,Math.floor(min.x*target.width)-3);
    const bottom=Math.max(0,Math.floor(min.y*target.height)-3);
    const right=Math.min(target.width,Math.ceil(max.x*target.width)+3);
    const top=Math.min(target.height,Math.ceil(max.y*target.height)+3);
    if(right<=left||top<=bottom)return;
    target.scissor.set(left,bottom,right-left,top-bottom);
    target.scissorTest=true;
  }

  private idlePortal=0;
  private renderPortals(view: RoomScene | null = this.active, eye: THREE.PerspectiveCamera = this.viewCamera, prefix: number[] = [], stagger=false) {
    if (!view || this.wireframe) return;
    let rendered = 0;
    // Nested views must never exhaust the six foreground windows. Reception
    // has five panoramic surfaces, each with several nested portals.
    let nestedBudget = 6;
    const render = (mesh: THREE.Mesh, camera: THREE.PerspectiveCamera, path: number[], depth: number): boolean => {
      const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      if ((depth && nestedBudget<=0) || !this.visible(mesh) || !frustum.intersectsObject(mesh)) return false;
      if (mesh.userData.node.type === 'AnimatingDoor' && !mesh.parent?.userData.doorOpen) { mesh.material = mesh.userData.fallback; return false; }
      const frame = portalFrame(mesh.matrixWorld);
      const centre = new THREE.Vector3().setFromMatrixPosition(frame), normal = new THREE.Vector3().setFromMatrixColumn(frame, 2);
      if (camera.position.clone().sub(centre).dot(normal) <= .1) return false;
      const node = mesh.userData.node as LegacyObject, destination = this.destination(node);
      if (!destination || path.includes(node.id)) return false;
      const key = [...path, node.id].join('-');
      if(depth)nestedBudget--;
      let target = this.portalTargets.get(key);
      if (!target) {
        const width = this.portalWidth(key,this.host.clientWidth), height = Math.max(128, Math.round(width / this.camera.aspect));
        target = new THREE.WebGLRenderTarget(width, height, { depthBuffer: true });
        target.texture.colorSpace = THREE.LinearSRGBColorSpace;
        this.portalTargets.set(key, target);
        const material = new THREE.ShaderMaterial({
          uniforms: { portalMap: { value: target.texture } }, side: THREE.FrontSide,
          vertexShader: 'varying vec4 screenPosition; void main() { screenPosition = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = screenPosition; }',
          fragmentShader: 'uniform sampler2D portalMap; varying vec4 screenPosition; void main() { vec2 uv = screenPosition.xy / screenPosition.w * 0.5 + 0.5; gl_FragColor = texture2D(portalMap, uv); #include <colorspace_fragment>\n }'.replace('; #include', ';\n #include'),
        });
        this.portalMaterials.set(key, material);
      }
      const virtualCamera = new THREE.PerspectiveCamera().copy(camera, false);
      const cameraMatrix = portalTransform(mesh.matrixWorld, destination.far.matrixWorld).multiply(camera.matrixWorld);
      cameraMatrix.decompose(virtualCamera.position, virtualCamera.quaternion, new THREE.Vector3());
      virtualCamera.updateMatrixWorld(true);
      const saved = destination.view.portals.map(portal => portal.material);
      const previousTarget = this.renderer.getRenderTarget(), previousPlanes = this.renderer.clippingPlanes;
      const previousPortal = this.renderingPortal;
      const backgroundPosition = destination.view.backgroundRoot.position.clone();
      const farVisible = destination.far.visible;
      this.renderingPortal = true;
      try {
      // The paired surface lies exactly on the clipping plane. Drawing it
      // again can obscure the destination and produce striped depth artifacts.
      destination.far.visible = false;
      // Per-path targets prevent feedback. Two levels show the original
      // auxiliary view rooms without unbounded recursion around room cycles.
      destination.view.portals.forEach(portal => { portal.material = portal.userData.fallback; });
      if (depth < 1) for (const child of destination.view.portals) {
        const childPath=[...path,node.id];
        const cached=this.portalMaterials.get([...childPath,child.userData.node.id].join('-'));
        // A static foreground refresh can reuse its last nested projection.
        // Doors and every fifth cycle still evaluate the full destination.
        if(stagger&&cached&&Math.floor((this.idlePortal-1)/Math.max(1,windows.length))%5!==0&&child.userData.node.type!=='AnimatingDoor'){
          child.material=cached;
        }else render(child,virtualCamera,childPath,depth+1);
      }
      destination.view.backgroundRoot.position.copy(virtualCamera.position);
      this.prepareView(destination.view, virtualCamera);
      const farFrame = portalFrame(destination.far.matrixWorld);
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3().setFromMatrixColumn(farFrame, 2), new THREE.Vector3().setFromMatrixPosition(farFrame));
      this.portalScissor(mesh,camera,target);
      this.renderer.setRenderTarget(target); this.renderer.clippingPlanes = [];
      this.renderer.clear(); this.renderer.render(destination.view.background, virtualCamera); this.renderer.clearDepth();
      this.renderer.clippingPlanes = [plane];
      this.renderer.render(destination.view.scene, virtualCamera);
      } finally {
        this.renderer.clippingPlanes = previousPlanes; this.renderer.setRenderTarget(previousTarget);
        this.renderingPortal = previousPortal;
        destination.view.backgroundRoot.position.copy(backgroundPosition);
        destination.far.visible = farVisible;
        destination.view.portals.forEach((portal, i) => { portal.material = saved[i]; });
      }
      mesh.material = this.portalMaterials.get(key)!;
      return true;
    };
    const forward=eye.getWorldDirection(new THREE.Vector3());
    const priority=(mesh:THREE.Mesh)=>new THREE.Vector3().setFromMatrixPosition(portalFrame(mesh.matrixWorld)).sub(eye.position).normalize().dot(forward);
    const windows=view.portals.map(mesh=>({mesh,score:priority(mesh)})).sort((a,b)=>b.score-a.score);
    // Reuse other foreground windows while the camera is stationary.
    // Always perform a complete pass after moving, resizing or changing rooms.
    if(stagger&&windows.length&&!windows.some(({mesh})=>mesh.userData.node.type==='AnimatingDoor')){
      const live=windows.filter(({mesh})=>mesh.material!==mesh.userData.fallback);
      if(live.length){
        const {mesh}=live[this.idlePortal++%live.length];
        if(!render(mesh,eye,prefix,0))mesh.material=mesh.userData.fallback;
        return;
      }
    }
    for (const {mesh} of windows) {
      mesh.material=mesh.userData.fallback;
      if (rendered < 6 && render(mesh, eye, prefix, 0)) rendered++;
    }
    if (!prefix.length && view === this.active) this.host.dataset.portalViews = String(rendered);
  }

  setPeers(players: PlayerState[], selfId: string | null) {
    this.lastPlayers=players;this.lastSelf=selfId;
    const self = players.find(player => player.id === selfId);
    if (self) {
      this.setSelfAvatar(self.avatarId,self.outfit);
      this.selfGesture = { name:self.gesture ?? null,until:self.gestureUntil ?? 0,started:self.gestureStarted,loop:self.gestureLoop,speed:self.gestureSpeed };
    }
    const others = players.filter(player => player.id !== selfId && player.roomId === this.currentRoomId);
    const ids = new Set(others.map(p => p.id));
    this.host.dataset.peers = String(others.length);
    this.host.dataset.awayPeers=String(others.filter(p=>p.away).length);
    for (const [id, group] of this.peers) if (!ids.has(id)) {
      group.userData.disposed = true;
      group.children[0]?.userData.penguin?.dispose();
      (group.children[0]?.userData.avatarActor as AvatarActor | undefined)?.dispose();
      this.peerRoot.remove(group);
      group.traverse(child => { if (child instanceof THREE.Sprite) { if (child.userData.label) child.material.map?.dispose(); child.material.dispose(); } });
      this.peers.delete(id);
    }
    for (const player of others) {
      let group = this.peers.get(player.id);
      if (group && (group.userData.avatarId !== player.avatarId || group.userData.name !== player.name || group.userData.outfitKey !== outfitKey(player.outfit))) {
        group.userData.disposed = true;
        group.children[0]?.userData.penguin?.dispose();
        (group.children[0]?.userData.avatarActor as AvatarActor | undefined)?.dispose();
        this.peerRoot.remove(group);
        group.traverse(child => { if (child instanceof THREE.Sprite) { if (child.userData.label) child.material.map?.dispose(); child.material.dispose(); } });
        this.peers.delete(player.id); group = undefined;
      }
      const target = new THREE.Vector3(player.position[0], player.position[2] - 120, -player.position[1]);
      if (!group) {
        group = new THREE.Group(); group.position.copy(target);
        group.userData.avatarId = player.avatarId; group.userData.name = player.name;
        group.userData.outfitKey = outfitKey(player.outfit);
        const avatar = this.data.avatars?.find(a => a.id === player.avatarId) ?? this.data.avatars?.[0];
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: avatar?.url ? this.texture(avatar.url,false,true) : null, transparent: true, alphaTest: .1 }));
        const aspect = avatar?.aspect ?? .8, height = Math.min(180, 240 / aspect);
        sprite.userData.baseHeight = height;
        sprite.scale.set(height * aspect, height, 1); sprite.position.y = height / 2; group.add(sprite);
        if(this.modern && avatar && ['penguin','bear'].includes(avatar.id)){
          group.remove(sprite);sprite.material.dispose();group.add(new ExpeditionPenguin(avatar.id==='bear').root);
        } else if (avatar?.kind === 'skeletal') {
          sprite.visible = false;
          const owner = group;
          void this.avatarAssets.actor(avatar,player.outfit ?? {},url=>this.texture(url,true),this.modern).then(actor=>{
            if (owner.userData.disposed || this.abort.signal.aborted) { actor.dispose(); return; }
            owner.remove(sprite); sprite.material.dispose(); owner.add(actor.object);
            owner.children.splice(owner.children.indexOf(actor.object),1); owner.children.unshift(actor.object);
          }).catch(error=>{ if (!this.abort.signal.aborted) this.callbacks.status(`Персонаж: ${error.message}`); });
        }
        const label = document.createElement('canvas'); label.width = 256; label.height = 48;
        const context = label.getContext('2d')!;
        context.fillStyle = '#112c43cc'; context.fillRect(0, 0, 256, 48);
        context.fillStyle = '#ffffff'; context.font = '24px Tahoma'; context.textAlign = 'center'; context.fillText(player.name, 128, 33, 246);
        const texture = new THREE.CanvasTexture(label); texture.colorSpace = THREE.SRGBColorSpace;
        const name = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, depthTest:true,depthWrite:false }));
        name.userData.label = true; name.scale.set(180, 34, 1); name.position.y = height + 30; group.add(name);
        this.peerRoot.add(group); this.peers.set(player.id, group);
      }
      const state=player.presence??(player.away?'afk':'active');
      if(group.userData.state!==state){
        group.userData.state=state;
        group.userData.away=!!player.away;
        const tag=group.children.find(c=>c.userData.label) as THREE.Sprite;
        const map=tag.material.map!,ctx=(map.image as HTMLCanvasElement).getContext('2d')!;
        ctx.clearRect(0,0,256,48);
        ctx.fillStyle=player.away?'#50381cee':'#112c43cc';ctx.fillRect(0,0,256,48);
        ctx.fillStyle=player.away?'#ffde98':'white';
        const prefix={afk:'AFK · ',away:'Away · ',idle:'◷ ',dnd:'DND · ',active:''}[state];
        ctx.fillText(prefix+player.name,128,33,246);
        map.needsUpdate=true;
        if(state==='afk'&&!group.userData.sleep){
          group.userData.sleep=createSleepSigns(tag.position.y,this.modern);
          group.add(group.userData.sleep);
        }
        if(group.userData.sleep)group.userData.sleep.visible=state==='afk';
      }
      group.userData.crouch=player.crouch??0;
      group.userData.air=player.air??false;
      group.userData.target = target; group.userData.gesture = player.gesture;
      group.userData.gestureUntil = player.gestureUntil;
      group.userData.gestureStarted = player.gestureStarted;
      group.userData.loop=player.gestureLoop;
      group.userData.speed=player.gestureSpeed;
      group.userData.yaw = player.yaw;
    }
  }

  private animatePeers(dt: number, time: number) {
    for (const group of this.peers.values()) {
      const speed = group.position.distanceTo(group.userData.target);
      group.position.lerp(group.userData.target, 1 - Math.exp(-12 * dt));
      // Multiple arrivals share one spawn. Avoid drawing a second face inside the camera.
      group.visible=group.position.distanceToSquared(this.selfRoot.position)>42*42;
      if(!group.visible)continue;
      const distance=group.position.distanceTo(this.viewCamera.position);
      if(group.userData.sleep?.visible)animateSleepSigns(group.userData.sleep,time,distance,this.modern,this.avatarAnimationsEnabled&&!this.reducedMotion.matches);
      const gesture = group.userData.gestureUntil > Date.now() ? group.userData.gesture : null;
      const phase=gesture ? gestureSeconds(group.userData.gestureStarted,group.userData.speed) : 0;
      const penguin=group.children[0]?.userData.penguin as ExpeditionPenguin|undefined;
      if(penguin){
        penguin.root.rotation.y=(group.userData.yaw??0)+Math.PI;
        if(this.avatarAnimationsEnabled){
          const {yaw,target,crouch,air,state}=group.userData;
          const side=(target.x-group.position.x)*Math.cos(yaw)-(target.z-group.position.z)*Math.sin(yaw);
          penguin.update(dt,speed*10,gesture,air?1:0,side*10,crouch,phase,state==='afk');
        }
        continue;
      }
      const actor = group.children[0]?.userData.avatarActor as AvatarActor | undefined;
      if (actor) {
        actor.setPeerDistance(distance);
        const dx=group.userData.target.x-group.position.x,dz=group.userData.target.z-group.position.z;
        const heading=group.userData.yaw;
        actor.locomotion?.drive({forward:-10*(dx*Math.sin(heading)+dz*Math.cos(heading)),
          side:10*(dx*Math.cos(heading)-dz*Math.sin(heading)),air:group.userData.air,crouch:group.userData.crouch});
        const yaw=(group.userData.yaw??0)+Math.PI;
        const turn=yaw-actor.object.rotation.y;
        actor.object.rotation.y+=Math.atan2(Math.sin(turn),Math.cos(turn))*(1-Math.exp(-15*dt));
        void actor.play(gesture ?? (speed > 2 ? 'walk' : group.userData.away?'snooze':'idle'),{loop:!gesture||group.userData.loop,speed:gesture?group.userData.speed:1,started:gesture ? group.userData.gestureStarted : undefined});
        if(this.avatarAnimationsEnabled){
          const elapsed=(group.userData.deferred??0)+dt;
          if(distance>1350&&elapsed<1/15)group.userData.deferred=elapsed;
          else{
            group.userData.deferred=0;
            actor.update(elapsed,this.modern&&!gesture&&speed>2?THREE.MathUtils.clamp(speed/27,.8,1.8):1);
          }
        }
        continue;
      }
      const sprite = group.children[0] as THREE.Sprite;
      if (!(sprite instanceof THREE.Sprite)) continue;
      if(!this.avatarAnimationsEnabled)continue;
      sprite.position.y = sprite.userData.baseHeight / 2 + (gesture === 'dance' ? Math.sin(phase / .11) * 12 : 0);
      sprite.material.rotation = gesture === 'wave' ? Math.sin(phase * 10) * .15 : 0;
      sprite.scale.y = sprite.userData.baseHeight * (gesture === 'bow' ? .7 : 1);
    }
    const self = this.selfRoot.children[0];
    const gesture = this.selfGesture.until > Date.now() ? this.selfGesture.name : null;
    const phase=gesture ? gestureSeconds(this.selfGesture.started,this.selfGesture.speed) : 0;
    const penguin=self?.userData.penguin as ExpeditionPenguin|undefined;
    if(penguin){
      penguin.root.rotation.y=this.yaw+Math.PI;
      const p=this.camera.position,prev=this.previousSelfPosition;
      const speed=Math.hypot(p.x-prev.x,p.z-prev.z)/Math.max(.001,dt);
      const air=this.walking&&!this.grounded&&Math.abs(this.velocityY)>1;
      if(this.avatarAnimationsEnabled)penguin.update(dt,speed,gesture,air?this.velocityY:0,this.velocity.x*Math.cos(this.yaw)-this.velocity.z*Math.sin(this.yaw),this.crouch,
        phase,this.lastPlayers.find(p=>p.id===this.lastSelf)?.presence==='afk');
      this.host.dataset.selfAvatarClip=gesture??(air?'jump':this.crouch>.5?'crouch':speed>450?'run':speed>5?'walk':'idle');
    }
    const actor = self?.userData.avatarActor as AvatarActor | undefined;
    if (actor) {
      const speed=Math.hypot(this.previousSelfPosition.x-this.camera.position.x,this.previousSelfPosition.z-this.camera.position.z)/Math.max(.001,dt);
      const moving=speed>4;
      actor.object.rotation.y = this.yaw + Math.PI;
      if(actor.locomotion)actor.locomotion.probe=this.selfRoot.visible?this.footProbe:undefined;
      actor.locomotion?.drive({
        forward:-this.velocity.x*Math.sin(this.yaw)-this.velocity.z*Math.cos(this.yaw),
        side:this.velocity.x*Math.cos(this.yaw)-this.velocity.z*Math.sin(this.yaw),
        air:this.walking&&!this.grounded&&Math.abs(this.velocityY)>1,crouch:this.crouch,
      });
      void actor.play(gesture ?? (moving ? 'walk' : this.lastPlayers.find(p=>p.id===this.lastSelf)?.away?'snooze':'idle'),{loop:!gesture||this.selfGesture.loop,speed:gesture?this.selfGesture.speed:1,started:gesture?this.selfGesture.started:undefined});
      if (this.avatarAnimationsEnabled) actor.update(dt,this.modern&&!gesture&&moving?THREE.MathUtils.clamp(speed/300,.65,1.85):1);
      this.host.dataset.selfAvatarClip = actor.clipId;
      this.host.dataset.avatarError = actor.error;
    }
    this.previousSelfPosition.copy(this.camera.position);
    if (self instanceof THREE.Sprite && this.avatarAnimationsEnabled) {
      self.position.y = self.userData.baseHeight / 2 + (gesture === 'dance' ? Math.sin(phase / .11) * 12 : 0);
      self.material.rotation = gesture === 'wave' ? Math.sin(phase * 10) * .15 : 0;
      self.scale.y = self.userData.baseHeight * (gesture === 'bow' ? .7 : 1);
    }
  }

  private emitStats(fps: number) {
    this.host.dataset.drawCalls=String(this.renderer.info.render.calls);
    this.callbacks.stats({ position: [Math.round(this.camera.position.x), Math.round(-this.camera.position.z), Math.round(this.camera.position.y)],
      meshes: this.renderer.info.render.calls, triangles: this.renderer.info.render.triangles, fps, yaw: this.yaw, crouch:this.crouch>.5?1:0,air:this.walking&&!this.grounded&&Math.abs(this.velocityY)>1, roomId: this.currentRoomId ?? undefined });
    this.host.dataset.actionsExecuted = String(this.runtime.actionCount);
  }

  private animate = (time: number) => {
    const elapsed = (time - (this.last || time)) / 1000;
    if(this.last && (this.preview||!document.hasFocus()) && elapsed<(this.preview?.05:.1) && !this.keys.size && !this.dragging){
      this.frameId=requestAnimationFrame(this.animate);
      return;
    }
    const dt = simulationTime(elapsed);
    this.last = time;
    this.adaptScale(elapsed);
    const pad=this.modern&&!this.preview&&document.hasFocus()&&document.activeElement===this.renderer.domElement?
      navigator.getGamepads?.().find(g=>g?.mapping==='standard'):null;
    // Avoid repeated floor raycasts on slow frames when the player is at rest.
    const stationary=this.grounded&&!pad&&!this.keys.size&&!this.stick.lengthSq()&&!this.velocity.lengthSq();
    const steps=stationary?1:movementSteps(dt);
    const room=this.active;
    for(let i=0;i<steps;i++){
      this.moveStep(dt/steps,time,pad);
      if(this.active!==room)break;
    }
    this.drawFrame(dt,time,elapsed);
  };

  private moveStep(dt:number,time:number,pad:Gamepad|null|undefined){
    if(this.motion.lengthSq()>.0001){
      const blend=1-Math.exp(-22*dt);
      this.rotateCamera(this.motion.x*blend,this.motion.y*blend);
      this.motion.multiplyScalar(1-blend);
    }
    if (this.keys.has('ArrowLeft')) this.yaw += dt * 1.6;
    if (this.keys.has('ArrowRight')) this.yaw -= dt * 1.6;
    const axis=(n:number)=>Math.abs(pad?.axes[n]??0)>.16?pad!.axes[n]:0;
    if(pad){
      this.look(axis(2)*550*dt,axis(3)*550*dt);
      if(!this.padPressed&&pad.buttons[0]?.pressed)this.startAction();
      if(!this.padJump&&pad.buttons[2]?.pressed)this.jump();
    }
    if(this.padPressed&&!pad?.buttons[0]?.pressed)this.releaseAction(!pad);
    this.padPressed=!!pad?.buttons[0]?.pressed;
    this.padJump=!!pad?.buttons[2]?.pressed;
    const forward = Number(this.keys.has('KeyW') || this.keys.has('ArrowUp')) - Number(this.keys.has('KeyS') || this.keys.has('ArrowDown')) + this.stick.y-axis(1);
    const side = Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA')) + this.stick.x+axis(0);
    const direction = new THREE.Vector3(side * Math.cos(this.yaw) - forward * Math.sin(this.yaw), 0,
      -side * Math.sin(this.yaw) - forward * Math.cos(this.yaw));
    const low=this.walking&&this.grounded&&(this.keys.has('KeyZ')||!!pad?.buttons[1]?.pressed||(this.crouch>.1&&this.lowCeiling()<126));
    this.crouch=THREE.MathUtils.damp(this.crouch,low?1:0,16,dt);
    if(this.crouch<.001)this.crouch=0;
    const step = (low?135:this.keys.has('KeyB')?170:this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || pad?.buttons[10]?.pressed ? 700 : 350) * dt;
    const delta=direction.clampLength(0,1).multiplyScalar(step);
    if(this.modern && dt>0){
      integrateVelocity(this.velocity,delta,dt);
    }
    if (delta.lengthSq()) {
      const next = this.camera.position.clone().add(delta);
      let crossed = false;
      if (time > this.portalCooldown) for (const portal of this.portals) {
        if (this.visible(portal) && (portal.userData.node.type !== 'AnimatingDoor' || portal.parent?.userData.doorOpen) && crossesPortal(this.camera.position, next, portal.matrixWorld) && this.destination(portal.userData.node) && this.clearPath(delta)) {
          this.camera.position.copy(next); this.travel(portal); crossed = true; break;
        }
      }
      if (!crossed) {
        for (const axis of [new THREE.Vector3(delta.x, 0, 0), new THREE.Vector3(0, 0, delta.z)]) {
          if (this.clearPath(axis)) this.camera.position.add(axis);
        }
      }
    }
    if (this.walking) this.floor(false, dt);
    else this.camera.position.y += (Number(this.keys.has('KeyE')) - Number(this.keys.has('KeyQ'))) * step;
  }

  private drawFrame(dt:number,time:number,elapsed:number){
    if(!this.preview)this.runtime.tick(dt, this.camera.position);
    this.screen.update(this.camera);
    if(this.host.dataset.screen!==String(this.screen.visible))this.host.dataset.screen=String(this.screen.visible);
    this.audio.update(this.camera.position,this.yaw);
    this.root.updateMatrixWorld(true);
    this.orient();
    this.updateViewCamera();
    if(this.modern){
      const p=this.camera.position;
      this.sun.target.position.copy(p);
      this.sun.position.set(p.x-490,p.y+920,p.z+380);
      this.fillLight.position.set(p.x+90,p.y+190,p.z-90);
      this.contact.visible=this.walking&&this.selfRoot.visible&&p.y-this.floorLevel<260;
      this.contact.position.set(p.x,this.floorLevel+.9,p.z);
      this.contact.scale.setScalar(this.selfRoot.scale.x);
      this.contact.material.opacity=THREE.MathUtils.clamp(1-(p.y-this.floorLevel-120)/150,.15,1);
    }
    if (this.avatarAnimationsEnabled) for (const [material,binding] of this.animatedMaterials) {
      binding.elapsed += dt * 1000;
      const index = textureFrame(binding.sequence, binding.elapsed);
      if (index !== binding.index) { material.map = binding.maps[index]; binding.index = index; }
    }
    this.renderedFrames++;
    // Keep windows responsive when turning, but reuse the last view while idle.
    const movingEye=!this.lastPortalEye.equals(this.viewCamera.matrixWorld);
    const limited=this.modern&&(this.quality==='low'||this.quality==='auto'&&this.renderer.getPixelRatio()<=.65);
    const stagger=this.modern&&!movingEye&&Number.isFinite(this.lastPortalTime)&&this.portals.length>=3;
    if (time-this.lastPortalTime >= (movingEye?(limited?50:33):stagger?(limited?320:85):limited?600:this.modern?400:230)) {
      this.renderPortals(this.active,this.viewCamera,[],stagger);
      this.lastPortalTime=time;
      this.lastPortalEye.copy(this.viewCamera.matrixWorld);
    }
    this.animatePeers(Math.min(elapsed,.12), time);
    if (this.active) this.prepareView(this.active, this.viewCamera);
    this.backgroundRoot.position.copy(this.viewCamera.position);
    const enhanced=this.modern&&this.quality==='high'&&!this.wireframe&&this.renderer.extensions.has('EXT_color_buffer_float');
    if(enhanced){
      this.grade??=new ExpeditionGrade();
      this.grade.begin(this.renderer);
    }else if(this.grade){this.grade.dispose();this.grade=undefined}
    this.renderer.clear();
    this.renderer.render(this.backgroundScene, this.viewCamera);
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.viewCamera);
    const room=this.active?.source;
    this.grade?.finish(this.renderer,this.viewCamera,room?.sourceWorldId==='GroundZero/groundzero.world'&&room.name==='Reception');
    const grading=enhanced?'hdr':'off';
    if(this.host.dataset.grade!==grading)this.host.dataset.grade=grading;
    const ready=String(!this.loadingPacket && this.pendingTextures === 0);
    if(this.host.dataset.assetsReady!==ready)this.host.dataset.assetsReady=ready;
    if (time - this.lastStats > 350) {
      const prompt=this.modern&&!this.preview&&this.host.querySelector<HTMLButtonElement>('.interact');
      if(prompt){
        const target=this.target(new THREE.Vector2());
        prompt.hidden=!target;
        this.host.dataset.targeted=String(!!target);
        if(target)prompt.textContent=(inputLabel(this.bindings.KeyE[0]))+'  ·  '+target.label+(target.choices.length>1?' · Утримуйте для вибору':'');
      }
      this.emitStats(elapsed > 0 ? Math.max(1,Math.round(1 / elapsed)) : 0);
      this.lastStats = time;
    }
    this.frameId = requestAnimationFrame(this.animate);
  }

  dispose() {
    clearTimeout(this.hold);
    this.mirrors.forEach(mirror => { mirror.dispose(); mirror.geometry.dispose(); }); this.mirrors.clear();
    this.disposed = true;
    this.visitGeneration++;
    this.repository.dispose();
    cancelAnimationFrame(this.frameId);
    this.abort.abort();
    this.selfAvatarRequest++; this.avatarAssets.dispose();
    this.observer.disconnect();
    this.screen.clear();
    this.audio.dispose();
    this.views.forEach(view=>releaseArchitecture(view.scene));
    this.alpine?.dispose();
    this.sun.shadow.dispose();
    this.contact.geometry.dispose();
    this.contact.material.map?.dispose();
    this.contact.material.dispose();
    this.finishes.dispose();
    this.geometryCache.forEach(value => value.dispose());
    this.materialCache.forEach(value => { if (value.map instanceof THREE.CanvasTexture) value.map.dispose(); value.dispose(); });
    this.textures.forEach(value => value.dispose());
    this.animatedMaterials.clear();
    this.portalMaterials.forEach(value => value.dispose());
    this.portalTargets.forEach(value => value.dispose());
    this.extraMaterials.forEach(value => value.dispose());
    this.extraTextures.forEach(value => value.dispose());
    const runtimeMaterials = new Set<THREE.Material>();
    for (const view of this.views.values()) view.root.traverse(object => {
      for (const material of object.userData.legacyMaterials ?? []) runtimeMaterials.add(material);
    });
    runtimeMaterials.forEach(material => material.dispose());
    this.setPeers([], null);
    for (const child of [...this.selfRoot.children]) {
      child.userData.penguin?.dispose();
      (child.userData.avatarActor as AvatarActor | undefined)?.dispose();
      if (child instanceof THREE.Sprite) child.material.dispose();
    }
    this.selfRoot.clear();
    this.grade?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
