import * as THREE from 'three';
import type { LegacyObject, WorldData } from './types';

type Bindings = {
  texture: (target: THREE.Object3D, url: string) => void;
  teleport: (action: LegacyObject) => void;
  message: (text: string) => void;
  avatar: (source?: string) => void;
  external: (url: string) => void;
  sound?: (action: LegacyObject) => void;
};
type Job = { id: number; owner?: number; runner: Generator<void> };

/** Interprets the data-only action subset. It never evals scripts or Java. */
export class LegacyRuntime {
  private owners = new Map<number, number>();
  private nodes = new Map<number, THREE.Object3D>();
  private jobs: Job[] = [];
  private inside = new Set<number>();
  private clock = 0;
  private generation = 0;
  private doors = new Map<number, { state: number; frame: number; inside: boolean }>();
  private advancing = new Map<number, number>();
  private overrides = new Map<number, Partial<LegacyObject>>();
  private movementTokens = new Map<number, number>();
  private instructionBudget = 2048;
  private spatialSounds = new Map<number, { owner: number; action: LegacyObject }>();
  private unsupported = new Set<string>();
  enabled = true;
  actionCount = 0;

  constructor(private data: WorldData, private bindings: Bindings) {
    this.registerObjects();
  }
  owner(id: number) { return this.owners.get(id) ?? -1; }
  registerObjects(values = Object.values(this.data.graph.objects)) {
    for (const value of values) {
      if (value.matrix) for (const id of value.actions ?? []) this.owners.set(id, value.id);
    }
    // Sequence children and sensor-only actions may inherit an owner. Explicit
    // ownership above wins, so a sensor can still operate another object's door.
    const inherit = (id: number, owner: number, seen: Set<number>) => {
      if (seen.has(id)) return;
      seen.add(id);
      if (!this.owners.has(id)) this.owners.set(id, owner);
      for (const child of this.get(id)?.actions ?? []) inherit(child, this.owners.get(id)!, seen);
    };
    for (const value of values) if (value.matrix) {
      for (const id of value.actions ?? []) inherit(id, value.id, new Set());
      for (const handler of value.handlers ?? []) for (const id of this.get(handler)?.actions ?? []) inherit(id, value.id, new Set());
    }
  }
  private get(id?: number) {
    if (id === undefined) return undefined;
    const value = this.data.graph.objects[id], override = this.overrides.get(id);
    return value && override ? { ...value, ...override } : value;
  }
  private vector(id?: number, fallback: number[] = [0, 0, 0]) { return new THREE.Vector3().fromArray(this.get(id)?.xyz ?? fallback); }

  enter(nodes: Map<number, THREE.Object3D>) {
    this.generation++;
    this.unsupported.clear();
    this.nodes = nodes; this.jobs = []; this.inside.clear(); this.clock = 0;
    this.doors.clear();
    this.advancing.clear(); this.overrides.clear(); this.spatialSounds.clear(); this.movementTokens.clear();
    for (const object of nodes.values()) object.traverse(child => {
      if (!(child instanceof THREE.Mesh) || child.userData.legacyBaseOpacity === undefined) return;
      for (const [index, material] of (Array.isArray(child.material) ? child.material : [child.material]).entries()) {
        material.opacity = child.userData.legacyBaseOpacity[index] ?? 1;
        material.transparent = material.opacity < 1;
        material.needsUpdate = true;
      }
    });
    for (const [id] of nodes) {
      const value = this.get(id)!;
      for (const handlerId of value.handlers ?? []) {
        const handler = this.get(handlerId);
        if (handler && ['StartupSensor', 'SameRoomSensor'].includes(handler.type)) this.trigger(handler.actions ?? []);
      }
    }
  }
  trigger(ids: number[]) {
    for (const id of ids) {
      const action = this.get(id);
      if (!action || this.jobs.length >= 256 || (this.jobs.some(job => job.id === id) && !(action.type === 'AdvancingAction' && action.singleTrigger === false))) continue;
      const owner = this.owners.get(id);
      this.jobs.push({ id, owner, runner: this.run(id, 0, new Set()) });
      this.actionCount++;
    }
  }
  click(id: number) {
    const value = this.get(id);
    const sensors = (value?.handlers ?? []).map(i => this.get(i)).filter(v => v?.type === 'ClickSensor');
    sensors.forEach(sensor => this.trigger(sensor!.actions ?? []));
    return sensors.length > 0;
  }
  bump(id: number) {
    for (const handlerId of this.get(id)?.handlers ?? []) {
      const handler = this.get(handlerId);
      if (handler?.type === 'BumpSensor') this.trigger(handler.actions ?? []);
    }
  }
  clickables() {
    return [...this.nodes.keys()].filter(id => (this.get(id)?.handlers ?? []).some(i => this.get(i)?.type === 'ClickSensor'))
      .map(id => ({ id, name: this.get(id)?.name ?? String(id) }));
  }
  private propertyTarget(action: LegacyObject) {
    if (action.target !== undefined && this.get(action.target)) return this.get(action.target);
    if (action.targetName) {
      return [...this.nodes.keys()].map(id => this.get(id)!).find(value => value.name === action.targetName);
    }
    return this.get(this.owners.get(action.id));
  }
  private propertyNodes(target: LegacyObject) {
    const node = this.nodes.get(target.id);
    if (node) return [node];
    // Material is a graph object, not a scene node. Resolve its actual users.
    return [...this.nodes.entries()].filter(([id]) => this.get(id)?.material === target.id).map(([, object]) => object);
  }
  private writeProperty(target: LegacyObject, property: string, value: string | boolean | number | number[]) {
    const names: Record<string, keyof LegacyObject> = {
      'duration': 'duration', 'duration (s)': 'duration', 'cycle time': 'cycleTime', 'cycles': 'cycles',
      'loop count': 'loopCount', 'start rotation': 'startRotation', 'extent rotation amount': 'extentRotation',
      'max volume': 'volume', 'stop distance': 'stopDistance', 'times to repeat': 'repeat',
      'loop infinite': target.type === 'Sound' ? 'continuous' : 'infinite',
      'attenuate with distance': 'attenuate', 'kill other move actions': 'killOthers',
    };
    if (property === 'cycle time (in seconds)' && typeof value === 'number') {
      this.overrides.set(target.id, { ...this.overrides.get(target.id), cycleTime: Math.max(0, value * 1000) });
    } else if (names[property] && (typeof value === 'number' || typeof value === 'boolean')) {
      this.overrides.set(target.id, { ...this.overrides.get(target.id), [names[property]]: value });
    } else if (property === 'opacity' && typeof value === 'number') {
      for (const root of this.propertyNodes(target)) root.traverse(child => {
        if (!(child instanceof THREE.Mesh)) return;
        if (target.type === 'Material' && child.userData.node?.material !== target.id) return;
        if (!child.userData.legacyMaterials) {
          child.userData.legacyBaseOpacity = (Array.isArray(child.material) ? child.material : [child.material]).map(material => material.opacity);
          const materials = (Array.isArray(child.material) ? child.material : [child.material]).map(material => material.clone());
          child.userData.legacyMaterials = materials;
          child.material = Array.isArray(child.material) ? materials : materials[0];
        }
        for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
          material.opacity = THREE.MathUtils.clamp(value, 0, 1); material.transparent = material.opacity < 1; material.needsUpdate = true;
        }
      });
    } else if (['visible', 'bumpable'].includes(property) && typeof value === 'boolean') {
      for (const object of this.propertyNodes(target)) {
        if (property === 'visible') object.visible = value;
        else object.userData.bumpable = value;
      }
    } else if (['texture', 'textureurl'].includes(property) && typeof value === 'string' && value.startsWith('/imported/')) {
      for (const object of this.propertyNodes(target)) this.bindings.texture(object, value);
    } else if (Array.isArray(value)) {
      const points: Record<string, keyof LegacyObject> = { 'translation extent': 'extentPoint', 'scale extent': 'extentScale', 'spin axis for extent': 'extentSpin', 'start point': 'startPoint', 'start scale': 'startScale', 'start spin': 'startSpin' };
      const point = points[property] && target[points[property]];
      if (typeof point === 'number') this.overrides.set(point, { xyz: [...value] });
    }
  }
  private readProperty(target: LegacyObject, property: string): number | number[] | undefined {
    const names: Record<string, keyof LegacyObject> = { 'duration': 'duration', 'duration (s)': 'duration', 'cycle time': 'cycleTime', 'cycles': 'cycles', 'loop count': 'loopCount', 'start rotation': 'startRotation', 'extent rotation amount': 'extentRotation', 'max volume': 'volume', 'stop distance': 'stopDistance', 'times to repeat': 'repeat' };
    if (property === 'cycle time (in seconds)') return (target.cycleTime ?? 1000) / 1000;
    if (property === 'opacity') {
      let opacity: number | undefined;
      for (const root of this.propertyNodes(target)) root.traverse(child => {
        if (target.type === 'Material' && child.userData.node?.material !== target.id) return;
        if (opacity === undefined && child instanceof THREE.Mesh) opacity = (Array.isArray(child.material) ? child.material[0] : child.material).opacity;
      });
      return opacity;
    }
    if (names[property] && typeof target[names[property]] === 'number') return target[names[property]] as number;
    const points: Record<string, keyof LegacyObject> = { 'translation extent': 'extentPoint', 'scale extent': 'extentScale', 'spin axis for extent': 'extentSpin', 'start point': 'startPoint', 'start scale': 'startScale', 'start spin': 'startSpin' };
    const ref = points[property] && target[points[property]];
    return typeof ref === 'number' ? this.get(ref)?.xyz : undefined;
  }
  private *run(id: number, depth: number, ancestors: Set<number>): Generator<void> {
    if (depth > 16 || ancestors.has(id)) return;
    while (this.instructionBudget <= 0) yield;
    this.instructionBudget--;
    const action = this.get(id);
    if (!action) return;
    const seen = new Set(ancestors).add(id);
    const target = this.nodes.get(this.owners.get(id) ?? -1);
    if (action.type === 'ParallelAction') {
      const completed: boolean[] = [];
      for (const child of (action.actions ?? []).slice(0, Math.max(0, 256 - this.jobs.length))) {
        const index = completed.push(false) - 1;
        const runner = this.run(child, depth + 1, seen);
        this.jobs.push({ id: child, owner: this.owners.get(child), runner: (function* () {
          yield* runner; completed[index] = true;
        })() });
      }
      if (action.waitState === 0) return;
      while (completed.length && (action.waitState === 1 ? !completed.some(Boolean) : !completed.every(Boolean))) yield;
    } else if (action.type === 'SequenceAction') {
      const loops = (action.infinite ?? ((action.loopCount ?? 1) < 0)) ? Infinity : Math.max(0, Math.min(Math.abs(action.loopCount ?? 1), 1000));
      for (let i = 0; i < loops; i++) {
        for (const child of action.actions ?? []) yield* this.run(child, depth + 1, seen);
        yield; // Protect against legacy infinite sequences without a WaitAction.
      }
    } else if (action.type === 'WaitAction') {
      const end = this.clock + Math.max(0, action.duration ?? 0) * 1000;
      while (this.clock < end) yield;
    } else if (action.type === 'MoveAction' && target) {
      const owner = this.owners.get(id)!;
      if (action.killOthers) this.movementTokens.set(owner, (this.movementTokens.get(owner) ?? 0) + 1);
      const movementToken = this.movementTokens.get(owner) ?? 0;
      const start = this.clock, cycle = Math.max(16, action.cycleTime ?? 1000);
      const cycles = (action.infinite ?? action.cycles === 0) ? Infinity : Math.max(0, action.cycles ?? 1);
      const p = this.vector(action.startPoint), extent = this.vector(action.extentPoint);
      const scale = this.vector(action.startScale, [1, 1, 1]);
      const extentScale = this.vector(action.extentScale, [1, 1, 1]);
      const axis = this.vector(action.startSpin, [0, 0, -1]).normalize();
      const spin = this.vector(action.extentSpin, [0, 0, -1]).normalize();
      do {
        if ((this.movementTokens.get(owner) ?? 0) !== movementToken) return;
        const elapsed = this.clock - start, done = elapsed >= cycle * cycles;
        const t = done ? 1 : (elapsed % cycle) / cycle;
        const quaternion = new THREE.Quaternion().setFromAxisAngle(spin, THREE.MathUtils.degToRad((action.extentRotation ?? 0) * t));
        quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(axis, THREE.MathUtils.degToRad(action.startRotation ?? 0)));
        target.matrix.compose(p.clone().addScaledVector(extent, t), quaternion,
          new THREE.Vector3(scale.x * Math.pow(Math.max(.00001, extentScale.x), t), scale.y * Math.pow(Math.max(.00001, extentScale.y), t), scale.z * Math.pow(Math.max(.00001, extentScale.z), t)));
        target.matrixWorldNeedsUpdate = true;
        if (done) break;
        yield;
      } while (true);
    } else if (action.type === 'AnimateAction' && target && action.frameUrls?.length) {
      const start = this.clock, cycle = Math.max(50, action.cycleTime ?? 1000), frames = action.frameUrls;
      const cycles = (action.infinite ?? action.cycles === 0) ? Infinity : Math.max(0, action.cycles ?? 1);
      let previous = -1;
      do {
        const elapsed = this.clock - start;
        const index = elapsed >= cycle * cycles ? frames.length - 1 : Math.min(frames.length - 1, Math.floor((elapsed % cycle) / cycle * frames.length));
        if (previous !== index) { this.bindings.texture(target, frames[index]); previous = index; }
        if (elapsed >= cycle * cycles) break;
        yield;
      } while (true);
    } else if (action.type === 'SetVisibleBumpableAction' && target) {
      target.visible = action.targetVisible ?? true;
      target.userData.bumpable = action.targetBumpable ?? true;
    } else if (action.type === 'TeleportAction') this.bindings.teleport(action);
    else if (['PrintAction', 'TalkAction'].includes(action.type)) this.bindings.message(action.action ?? '');
    else if (action.type === 'SelectAvatarAction') this.bindings.avatar(action.world);
    else if (['SendURLAction', 'OpenURLAction'].includes(action.type) && action.destination) this.bindings.external(action.destination);
    else if (action.type === 'Sound') {
      const owner = this.owners.get(id), source = owner === undefined ? undefined : this.nodes.get(owner);
      const position = source?.getWorldPosition(new THREE.Vector3());
      const sound = { ...action, ...(position ? { sourcePosition: position.toArray() as [number, number, number] } : {}) };
      if (owner !== undefined && position) this.spatialSounds.set(id, { owner, action: sound });
      this.bindings.sound?.(sound);
    }
    else if (action.type === 'AdvancingAction' && action.actions?.length) {
      const index = this.advancing.get(id) ?? Math.max(0, action.nextAction ?? 0);
      if (action.singleTrigger === false) this.advancing.set(id, (index + 1) % action.actions.length);
      yield* this.run(action.actions[index % action.actions.length], depth + 1, seen);
      if (action.singleTrigger !== false) this.advancing.set(id, (index + 1) % action.actions.length);
    } else if (['SetBooleanAction', 'SetStringAction', 'SetFloatAction', 'SetPoint3Action'].includes(action.type)) {
      const property = action.property?.trim().toLowerCase() ?? '', targetValue = this.propertyTarget(action);
      if (!targetValue) return;
      const value = action.type === 'SetPoint3Action' ? this.get(action.valuePoint ?? undefined)?.xyz : action.value;
      if (value === undefined || (typeof value === 'number' && !Number.isFinite(value)) || (Array.isArray(value) && !value.every(Number.isFinite))) return;
      const start = this.readProperty(targetValue, property), begin = this.clock, duration = Math.max(0, action.duration ?? 0) * 1000;
      if (duration && ((typeof value === 'number' && typeof start === 'number') || (Array.isArray(value) && Array.isArray(start)))) {
        do {
          const t = Math.min(1, (this.clock - begin) / duration);
          const next = Array.isArray(value) && Array.isArray(start) ? value.map((v, i) => (start[i] ?? 0) + (v - (start[i] ?? 0)) * t) : (start as number) + ((value as number) - (start as number)) * t;
          this.writeProperty(targetValue, property, next);
          if (t >= 1) break;
          yield;
        } while (true);
      } else this.writeProperty(targetValue, property, value);
    }
    else if (['GravityAction','TradeAction','VideoControlAction','PortalConnectAction','SlidingDoorAction','SetURLAction','PosableAction'].includes(action.type) && !this.unsupported.has(action.type)) {
      this.unsupported.add(action.type);
      this.bindings.message(`Дію ${action.type} ще не відтворено браузерним рушієм.`);
    }
  }

  tick(dt: number, camera: THREE.Vector3) {
    if (!this.enabled) return;
    if (!Number.isFinite(dt) || dt < 0) return;
    this.clock += dt * 1000;
    for (const [id, object] of this.nodes) {
      const value = this.get(id)!;
      if (value.type === 'AnimatingDoor') {
        object.updateWorldMatrix(true, false);
        const local = camera.clone().applyMatrix4(object.matrixWorld.clone().invert());
        const inside = new THREE.Box3().setFromPoints([this.vector(value.start), this.vector(value.end)]).containsPoint(local);
        const door = this.doors.get(id) ?? { state: 0, frame: -1, inside: false };
        const frames = value.frameUrls ?? [];
        const duration = Math.max(.1, (value.perFrame ?? 100) * Math.max(1, frames.length - 2) / 1000);
        door.state = THREE.MathUtils.clamp(door.state + (inside ? dt : -dt) / duration, 0, 1);
        const frame = Math.round(door.state * Math.max(0, frames.length - 1));
        if (frames.length && frame !== door.frame) { this.bindings.texture(object, frames[frame]); door.frame = frame; }
        object.userData.doorOpen = door.state > .95;
        if (inside !== door.inside) {
          const url = inside ? value.openSoundUrl : value.closeSoundUrl;
          if (url) this.bindings.sound?.({ id: -id * 2 - Number(inside), type: 'Sound', audioUrl: url, volume: 1, repeat: 1, sourcePosition: object.getWorldPosition(new THREE.Vector3()).toArray() as [number, number, number] });
        }
        door.inside = inside; this.doors.set(id, door);
      }
      for (const handlerId of this.get(id)?.handlers ?? []) {
        const handler = this.get(handlerId);
        if (handler && ['SpinBehavior', 'PostspinBehavior'].includes(handler.type) && (handler.cycleTime ?? 20) > 0) {
          const base = this.get(id)?.matrix;
          if (base) {
            const angle = this.clock / 1000 / Math.max(.01, handler.cycleTime ?? 20) * Math.PI * 2;
            const rotation = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(handler.ax ?? 0, handler.ay ?? 0, handler.az ?? 1).normalize(), angle);
            if (handler.type === 'PostspinBehavior') {
              const x=handler.xCenter??0,y=handler.yCenter??0,z=handler.zCenter??0;
              object.matrix.makeTranslation(x,y,z).multiply(rotation).multiply(new THREE.Matrix4().makeTranslation(-x,-y,-z)).multiply(new THREE.Matrix4().fromArray(base));
            } else object.matrix.fromArray(base).multiply(rotation);
            object.matrixWorldNeedsUpdate = true;
          }
        } else if (handler?.type === 'ProximitySensor') {
          object.updateWorldMatrix(true, false);
          const local = camera.clone().applyMatrix4(object.matrixWorld.clone().invert());
          const start = this.vector(handler.start), end = this.vector(handler.end);
          const box = new THREE.Box3().setFromPoints([start, end]);
          const inside = box.containsPoint(local), wasInside = this.inside.has(handlerId);
          if (inside !== wasInside) {
            if (inside) this.inside.add(handlerId); else this.inside.delete(handlerId);
            if (inside ? handler.triggerIn : handler.triggerOut) this.trigger(handler.actions ?? []);
          }
        }
      }
    }
    const generation = this.generation;
    this.instructionBudget = 2048;
    for (const job of [...this.jobs]) {
      if (generation !== this.generation) break;
      if (!this.jobs.includes(job)) continue;
      if (job.runner.next().done) this.jobs = this.jobs.filter(value => value !== job);
    }
    for (const { owner, action } of this.spatialSounds.values()) {
      const position = this.nodes.get(owner)?.getWorldPosition(new THREE.Vector3());
      if (position && action.sourcePosition) position.toArray(action.sourcePosition);
    }
  }
}
