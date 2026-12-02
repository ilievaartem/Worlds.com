import * as THREE from 'three';
import type { AvatarClip, AvatarDefinition, AvatarModel, AvatarOutfit, AvatarSlot, WorldData } from './types';

const slots: Record<AvatarSlot, number[]> = { upper:[2,6,7,8,11,12,13], lower:[1,15,16,19,20], shoes:[17,21], head:[3,4] };
export const avatarSlotLabels: Record<AvatarSlot, string> = { upper:'Верх і рукави', lower:'Штани / спідниця', shoes:'Взуття', head:'Голова й зачіска' };
export const outfitKey = (outfit: AvatarOutfit = {}) => JSON.stringify(Object.fromEntries(Object.keys(slots).map(key => [key, outfit[key as AvatarSlot] ?? ''])));
export function validOutfit(data: WorldData, avatarId: string, value: AvatarOutfit = {}): AvatarOutfit {
  const avatar = data.avatars?.find(a => a.id === avatarId), result: AvatarOutfit = {};
  if (avatar?.kind !== 'skeletal') return result;
  for (const key of Object.keys(slots) as AvatarSlot[]) {
    const source = data.avatars?.find(a => a.id === value[key]);
    if (source?.kind === 'skeletal' && source.bodyType === avatar.bodyType && source.id !== avatar.id) result[key] = source.id;
  }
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
  async actor(avatar: AvatarDefinition, outfit: AvatarOutfit, texture: (url: string) => THREE.Texture | null) {
    const appearance = validOutfit(this.data, avatar.id, outfit);
    const models = new Map<string, AvatarModel>();
    const ids = [...new Set([avatar.id, ...Object.values(appearance)])];
    await Promise.all(ids.map(async id => { models.set(id, await this.model(this.data.avatars!.find(a => a.id === id)!)); }));
    if (this.abort.signal.aborted) throw new DOMException('Завантаження скасовано','AbortError');
    return new AvatarActor(this, avatar, appearance, models, texture);
  }
  dispose() { this.abort.abort(); this.cache.clear(); }
}

export class AvatarActor {
  readonly object = new THREE.Group();
  readonly skeleton: THREE.Skeleton;
  readonly bones = new Map<string, THREE.Bone>();
  readonly nativeRoot = new THREE.Group();
  readonly motionRoot = new THREE.Group();
  private mixer: THREE.AnimationMixer;
  private materials: THREE.MeshBasicMaterial[] = [];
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
    models: Map<string, AvatarModel>, texture: (url: string) => THREE.Texture | null) {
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
    this.skeleton = new THREE.Skeleton([...bonesByTag.values()]);
    this.object.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.nativeRoot), size = box.getSize(new THREE.Vector3());
    if (box.isEmpty() || !Number.isFinite(size.y) || size.y <= 0) throw new Error('Порожня модель персонажа');
    const scale = 170 / size.y;
    this.nativeRoot.scale.setScalar(scale);
    this.nativeRoot.position.set(-(box.min.x + box.max.x) * scale / 2,-box.min.y * scale,-(box.min.z + box.max.z) * scale / 2);
    this.mixer = new THREE.AnimationMixer(this.object);
  }
  resolve(action: string) {
    if (this.assets.data.avatarAnimations?.some(c=>c.id === action)) return action;
    const map = this.avatar.animations ?? {};
    return map[action === 'idle' ? 'wait' : action === 'dance' ? 'dance1' : action] ?? '';
  }
  async play(action: string, options: { loop?: boolean; started?: number } = {}) {
    const id = this.resolve(action);
    if (id === this.failedClip && Date.now()-this.failedAt<2000) return;
    if (!id || id === this.requested && options.started === this.playbackStarted) return;
    this.playbackStarted = options.started;
    this.requested = id; this.error = '';
    try {
      let next = this.actions.get(id);
      if (!next) {
        const clip = await this.assets.clip(id);
        if (this.disposed || this.requested !== id) return;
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
      next.fadeIn(.18).play();
      if (options.started) { const elapsed=Math.max(0,(Date.now()-options.started)/1000); next.time=options.loop===false?Math.min(elapsed,next.getClip().duration):elapsed%next.getClip().duration; }
      if (this.current && this.current !== next) this.current.fadeOut(.18);
      this.current = next;
    } catch (error) { if (!this.disposed) { this.error = (error as Error).message; this.failedClip=id;this.failedAt=Date.now();this.requested = ''; } }
  }
  update(dt: number) { if (!this.disposed) { this.mixer.update(dt); this.skeleton.update(); } }
  setOpacity(value: number) {
    if (Math.abs(value-this.opacity)<.005) return;
    this.opacity = value; this.materials.forEach(material=>{material.opacity=value;material.depthWrite=value>.95;});
  }
  dispose() {
    this.disposed=true; this.mixer.stopAllAction(); this.mixer.uncacheRoot(this.object);
    this.geometries.forEach(g=>g.dispose()); this.materials.forEach(m=>m.dispose()); this.skeleton.dispose(); this.object.removeFromParent();
  }
}
