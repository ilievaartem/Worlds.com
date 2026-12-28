import {Locomotion} from './Locomotion';
import {extendSuit} from './SuitRig';
import {fitSuit,suits} from './ExpeditionSuit';
import * as THREE from 'three';
import type { AvatarClip, AvatarDefinition, AvatarModel, AvatarOutfit, AvatarSlot, WorldData } from './types';

const slots: Record<AvatarSlot, number[]> = { upper:[2,6,7,8,11,12,13], lower:[1,15,16,19,20], shoes:[17,21], head:[3,4] };
export const avatarSlotLabels: Record<AvatarSlot, string> = { upper:'Верх і рукави', lower:'Штани / спідниця', shoes:'Взуття', head:'Голова й зачіска' };
export const outfitKey = (outfit: AvatarOutfit = {}) => JSON.stringify(Object.fromEntries([...Object.keys(slots),'suit','accent','pack','boots','trousers'].map(key => [key, outfit[key as AvatarSlot] ?? ''])));
export function validOutfit(data: WorldData, avatarId: string, value: AvatarOutfit = {}): AvatarOutfit {
  const avatar = data.avatars?.find(a => a.id === avatarId), result: AvatarOutfit = {};
  if (avatar?.kind !== 'skeletal') return result;
  for (const key of Object.keys(slots) as AvatarSlot[]) {
    const source = data.avatars?.find(a => a.id === value[key]);
    if (source?.kind === 'skeletal' && source.bodyType === avatar.bodyType && source.id !== avatar.id) result[key] = source.id;
  }
  if(value.suit&&Object.hasOwn(suits,value.suit))result.suit=value.suit;
  if(result.suit){
    if(value.pack==='none'||value.pack==='trail')result.pack=value.pack;
    for(const slot of ['boots','trousers'] as const){
      const option=value[slot];
      if(option&&Object.hasOwn(suits,option))result[slot]=option;
    }
  }
  if(result.suit&&value.accent&&/^#[a-f0-9]{6}$/i.test(value.accent))result.accent=value.accent;
  return result;
}

/** Local, shared JSON cache; instances own geometry/materials and bone state. */
export class AvatarAssets {
  private cache = new Map<string, Promise<unknown>>();
  private abort = new AbortController();
  constructor(readonly data: WorldData) {}
  private json<T>(url: string): Promise<T> {
    if (!/^\/imported\/avatars\/[a-z0-9_-]+\.json$/.test(url)) return Promise.reject(new Error('Некоректний ресурс персонажа'));
    if (!this.cache.has(url)) this.cache.set(url, fetch(url, { signal:this.abort.signal }).then(response => {
      if (!response.ok) throw new Error('Не вдалося завантажити оригінальний ресурс персонажа');
      return response.json();
    }).catch(error => { this.cache.delete(url); throw error; }));
    return this.cache.get(url)! as Promise<T>;
  }
  model(avatar: AvatarDefinition) { return this.json<AvatarModel>(avatar.modelUrl!); }
  clip(id: string) {
    const entry = this.data.avatarAnimations?.find(c => c.id === id);
    return entry ? this.json<AvatarClip>(entry.url) : Promise.reject(new Error('Цей рух відсутній в імпорті'));
  }
  async actor(avatar: AvatarDefinition, outfit: AvatarOutfit, texture: (url: string) => THREE.Texture | null,modern=false) {
    const appearance = validOutfit(this.data, avatar.id, outfit);
    const models = new Map<string, AvatarModel>();
    const ids = [...new Set([avatar.id, ...Object.values(appearance).filter(id=>id.startsWith('3d-'))])];
    await Promise.all(ids.map(async id => { models.set(id, await this.model(this.data.avatars!.find(a => a.id === id)!)); }));
    if (this.abort.signal.aborted) throw new DOMException('Завантаження скасовано','AbortError');
    return new AvatarActor(this, avatar, appearance, models, texture,modern);
  }
  dispose() { this.abort.abort(); this.cache.clear(); }
}

export class AvatarActor {
  readonly object = new THREE.Group();
  readonly skeleton: THREE.Skeleton;
  readonly bones = new Map<string, THREE.Bone>();
  readonly nativeRoot = new THREE.Group();
  readonly motionRoot = new THREE.Group();
  readonly locomotion?:Locomotion;
  private cloth?:THREE.BufferGeometry;
  private distant=false;
  private remote=false;
  private eyelids={value:0};
  private blinkClock=0;
  setPeerDistance(distance:number){
    const far=distance>(this.distant?1100:1350);
    const remote=distance>(this.remote?2600:3000);
    if((far===this.distant&&remote===this.remote)||!this.cloth)return;
    const {near,far:count}=this.cloth.userData;
    this.cloth.setDrawRange(remote?near+count:far?near:0,remote?this.cloth.userData.remote:far?count:near);
    this.remote=remote;
    this.distant=far;
    if(far)this.eyelids.value=0;
  }
  private detail?:ReturnType<typeof extendSuit>;
  private mixer: THREE.AnimationMixer;
  private materials: THREE.Material[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private current: THREE.AnimationAction | null = null;
  private requested = '';
  private playbackStarted: number | undefined;
  private failedClip = '';
  private failedAt = 0;
  private actions = new Map<string, THREE.AnimationAction>();
  private disposed = false;
  private opacity = 1;
  error = '';
  get clipId() { return this.requested; }
  constructor(private assets: AvatarAssets, readonly avatar: AvatarDefinition, readonly outfit: AvatarOutfit,
    models: Map<string, AvatarModel>, texture: (url: string) => THREE.Texture | null,modern=false) {
    this.object.name = 'avatar-' + avatar.id;
    this.object.userData.baseHeight = 170;
    this.object.userData.avatarActor = this;
    // Articulated BODs use Y-up; the archived room geometry separately uses Z-up.
    this.motionRoot.name = 'avatar_motion'; this.object.add(this.motionRoot); this.motionRoot.add(this.nativeRoot);
    const base = models.get(avatar.id)!;
    const bonesByTag = new Map<number, THREE.Bone>();
    for (const node of base.nodes) if (node.joint) {
      const slot = (Object.keys(slots) as AvatarSlot[]).find(key => slots[key].includes(node.tag));
      const model = models.get(slot ? outfit[slot] ?? avatar.id : avatar.id)!;
      const part = model.nodes.find(n => n.tag === node.tag && n.joint) ?? node;
      const bone = new THREE.Bone(); bone.name = 'joint_' + node.joint;
      bone.position.fromArray(part.position); bone.scale.fromArray(part.scale ?? [1,1,1]);
      this.bones.set(node.joint, bone); bonesByTag.set(node.tag, bone);
    }
    for (const node of base.nodes) if (node.joint) {
      const bone = bonesByTag.get(node.tag)!;
      const parent = node.parent === null ? null : base.nodes[node.parent];
      (parent?.joint ? bonesByTag.get(parent.tag)! : this.nativeRoot).add(bone);
      const slot = (Object.keys(slots) as AvatarSlot[]).find(key => slots[key].includes(node.tag));
      const model = models.get(slot ? outfit[slot] ?? avatar.id : avatar.id)!;
      const index = model.nodes.findIndex(n => n.tag === node.tag && n.joint);
      const addPart = (i: number, root: THREE.Object3D) => {
        const part = model.nodes[i];
        for (const batch of part.batches) {
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute('position', new THREE.Float32BufferAttribute(batch.positions,3));
          geometry.setAttribute('uv',new THREE.Float32BufferAttribute(batch.uvs,2));
          geometry.computeVertexNormals(); this.geometries.push(geometry);
          const material = new THREE.MeshBasicMaterial({ color:new THREE.Color().setRGB(...batch.color as [number,number,number],THREE.SRGBColorSpace),
            map:batch.texture ? texture(batch.texture) : null, side:batch.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
            transparent:true, alphaTest:.06 });
          // Keep the original painted face, with grazing highlights on the nose and cheeks.
          if(modern && node.joint==='head'){
            // Eye coordinates in the supplied, unflipped 128 px face atlases.
            const eyeRows:Record<string,number>={
              'fb00c551d63ba9db7578c456-0006':64,'f64cfbd5d8ea5cb8d3d621b1-0000':63,
              '49c2e8a847ebde4cccdeceaf-0000':64,'744e4cc8af3df82679555afa-0000':65,
              'c99c043d23809ca8a62e752c-0000':65,'2ef16d6308b11efe804e31f2-0000':69
            };
            const row=eyeRows[batch.texture?.split('/').pop()?.split('.')[0]??''];
            material.customProgramCacheKey=()=>row?'portrait-eyes':'portrait';
            material.onBeforeCompile=shader=>{
              if(row&&material.map){
                shader.uniforms.lid=this.eyelids;
                shader.uniforms.eyeRow={value:row};
                shader.fragmentShader='uniform float lid,eyeRow;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
                  #include <map_fragment>
                  vec2 eye=fract(vMapUv)*128.-vec2(64.,eyeRow);
                  eye.x-=sign(eye.x)*27.;
                  float edge=length(eye/vec2(14.,6.));
                  if(edge<1.){
                    float mask=1.-smoothstep(.72,1.,edge);
                    vec3 skin=texture2D(map,vMapUv+vec2(0.,.068)).rgb;
                    float line=1.-smoothstep(.25,1.4,abs(eye.y-1.6+.014*eye.x*eye.x));
                    diffuseColor.rgb=mix(diffuseColor.rgb,skin*(.82-.6*line),lid*mask);
                    float glint=1.-smoothstep(.1,1.45,length(eye+vec2(1.7,1.)));
                    diffuseColor.rgb+=vec3(.38*glint*(1.-lid));
                  }
                `);
              }
              shader.vertexShader='varying vec3 faceNormal;\n'+shader.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\nfaceNormal=normalMatrix*normal;');
              shader.fragmentShader='varying vec3 faceNormal;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
                vec3 n=normalize(faceNormal);
                float key=max(0.,dot(n,normalize(vec3(-.4,.6,.8))));
                outgoingLight*=.86+.30*key;
                outgoingLight+=vec3(.045,.037,.03)*pow(key,14.);
                #include <opaque_fragment>`);
            };
          }
          this.materials.push(material);
          const mesh = new THREE.Mesh(geometry,material); mesh.userData.avatarSlot = slot; root.add(mesh);
        }
        for (let j=0;j<model.nodes.length;j++) if (model.nodes[j].parent === i && !model.nodes[j].joint) {
          const child = model.nodes[j], group = new THREE.Group(); group.position.fromArray(child.position);
          group.scale.fromArray(child.scale ?? [1,1,1]); root.add(group); addPart(j,group);
        }
      };
      if (index >= 0) addPart(index,bone);
    }
    if(modern)this.locomotion=new Locomotion(this.bones);
    if(modern&&outfit.suit)this.detail=extendSuit(this.bones);
    this.skeleton = new THREE.Skeleton([...bonesByTag.values(),...this.detail?.extra??[]]);
    this.object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.nativeRoot), size = box.getSize(new THREE.Vector3());
    if (box.isEmpty() || !Number.isFinite(size.y) || size.y <= 0) throw new Error('Порожня модель персонажа');
    const scale = 170 / size.y;
    this.nativeRoot.scale.setScalar(scale);
    this.nativeRoot.position.set(-(box.min.x + box.max.x) * scale / 2,-box.min.y * scale,-(box.min.z + box.max.z) * scale / 2);
    if(modern&&outfit.suit){
      this.object.updateMatrixWorld(true);
      const mesh=fitSuit(this.skeleton,outfit.suit,outfit);
      this.cloth=mesh.geometry;
      this.geometries.push(mesh.geometry);this.materials.push(mesh.material);
      this.object.add(mesh);
    }
    this.mixer = new THREE.AnimationMixer(this.object);
  }
  resolve(action: string) {
    if (this.assets.data.avatarAnimations?.some(c=>c.id === action)) return action;
    const map = this.avatar.animations ?? {};
    return map[action === 'idle' ? 'wait' : action === 'dance' ? 'dance1' : action] ?? '';
  }
  async play(action: string, options: { loop?: boolean; started?: number; speed?:number } = {}) {
    const id = this.resolve(action);
    if (id === this.failedClip && Date.now()-this.failedAt<2000) return;
    if (!id || id === this.requested && options.started === this.playbackStarted) return;
    this.playbackStarted = options.started;
    this.requested = id; this.error = '';
    try {
      let next = this.actions.get(id);
      if (!next) {
        const clip = await this.assets.clip(id);
        if (this.disposed || this.requested !== id || this.playbackStarted!==options.started) return;
        const tracks: THREE.KeyframeTrack[] = [];
        for (const [name,bone] of this.bones) {
          const source = clip.tracks.find(track => track.joint === name) ?? clip.tracks.find(track => name === 'back' && track.joint === 'lumbar_5');
          if (source?.size === 16 && source.times.length) tracks.push(new THREE.QuaternionKeyframeTrack(bone.name + '.quaternion',source.times,source.values));
        }
        // SEQ root displacement is authored in metres. Keep horizontal travel
        // under the room/collision controller, while retaining vertical motion
        // and the original whole-body orientation in the animated visual.
        const vertical = clip.globals[1];
        if (vertical?.size === 4 && vertical.times.length) tracks.push(new THREE.NumberKeyframeTrack('avatar_motion.position[y]',vertical.times,vertical.values.map(v=>v*100)));
        if (clip.globals.length === 4) {
          const rotation=clip.globals[3];
          if(rotation?.size===16&&rotation.times.length)tracks.push(new THREE.QuaternionKeyframeTrack('avatar_motion.quaternion',rotation.times,rotation.values));
        } else if (clip.globals.length === 9) {
          for(let axis=0;axis<3;axis++){
            const rotation=clip.globals[axis+3];
            if(rotation?.times.length)tracks.push(new THREE.NumberKeyframeTrack(`avatar_motion.rotation[${['x','y','z'][axis]}]`,rotation.times,rotation.values));
            const scale=clip.globals[axis+6];
            if(scale?.times.length)tracks.push(new THREE.NumberKeyframeTrack(`avatar_motion.scale[${['x','y','z'][axis]}]`,scale.times,scale.values));
          }
        }
        if (!tracks.length) throw new Error('У цьому русі немає сумісних суглобів');
        next = this.mixer.clipAction(new THREE.AnimationClip(id,clip.duration,tracks)); this.actions.set(id,next);
      }
      if (this.disposed || this.requested !== id) return;
      next.reset().setLoop(options.loop === false ? THREE.LoopOnce : THREE.LoopRepeat, options.loop === false ? 1 : Infinity);
      next.clampWhenFinished = true; next.enabled = true;
      next.setEffectiveTimeScale(options.speed??1).fadeIn(.18).play();
      if (options.started) { const elapsed=Math.max(0,(Date.now()-options.started)*(options.speed??1)/1000); next.time=options.loop===false?Math.min(elapsed,next.getClip().duration):elapsed%next.getClip().duration; }
      if (this.current && this.current !== next) this.current.fadeOut(.18);
      this.current = next;
    } catch (error) { if (!this.disposed) { this.error = (error as Error).message; this.failedClip=id;this.failedAt=Date.now();this.requested = ''; } }
  }
  private pace=1;
  update(dt:number,pace=1){
    if(this.disposed)return;
    this.pace=THREE.MathUtils.damp(this.pace,pace,9,dt);
    this.locomotion?.restore();
    // Sample the shared clock on this frame, including after a throttled or hidden tab.
    if(this.current && this.playbackStarted && this.current.getClip().name===this.requested){
      const duration=this.current.getClip().duration;
      const seconds=Math.max(0,(Date.now()-this.playbackStarted)/1000-dt)*this.current.timeScale;
      this.current.time=this.current.loop===THREE.LoopRepeat ? seconds%duration : Math.min(seconds,duration);
    }
    this.mixer.update(dt*(this.playbackStarted?1:this.pace));
    if(this.locomotion)this.object.position.y=this.locomotion.update(dt,!this.playbackStarted,this.object);
    this.detail?.update(dt,this.requested,this.distant);
    // Three updates the world matrices and bone texture before drawing a visible
    // skinned mesh. Only nearby actors need eager matrices for attachment queries.
    if(this.distant)return;
    this.blinkClock=(this.blinkClock+dt)%4.65;
    this.eyelids.value=1-THREE.MathUtils.smoothstep(Math.abs(this.blinkClock-3.1),.018,.105);
    this.object.updateMatrixWorld(true);
    this.skeleton.update();
  }
  setOpacity(value: number) {
    if (Math.abs(value-this.opacity)<.005) return;
    this.opacity = value; this.materials.forEach(material=>{material.opacity=value;if(material instanceof THREE.MeshStandardMaterial)material.transparent=value<.99;material.depthWrite=value>.95;});
  }
  dispose() {
    this.disposed=true; this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.object);
    this.geometries.forEach(g=>g.dispose()); this.materials.forEach(m=>m.dispose()); this.skeleton.dispose(); this.object.removeFromParent();
  }
}
