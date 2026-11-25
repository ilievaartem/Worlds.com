import * as THREE from 'three';
import type { LegacyObject, WorldData } from './types';

type Bindings = {
  texture: (target: THREE.Object3D, url: string) => void;
  teleport: (action: LegacyObject) => void;
  message: (text: string) => void;
  avatar: () => void;
  external: (url: string) => void;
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
  enabled = true;
  actionCount = 0;

  constructor(private data: WorldData, private bindings: Bindings) {
    for (const value of Object.values(data.graph.objects)) {
      if (value.matrix) for (const id of value.actions ?? []) this.owners.set(id, value.id);
    }
  }
  private get(id?: number) { return id === undefined ? undefined : this.data.graph.objects[id]; }
  private vector(id?: number, fallback: number[] = [0, 0, 0]) { return new THREE.Vector3().fromArray(this.get(id)?.xyz ?? fallback); }

  enter(nodes: Map<number, THREE.Object3D>) {
    this.generation++;
    this.nodes = nodes; this.jobs = []; this.inside.clear(); this.clock = 0;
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
      if (!action || this.jobs.some(job => job.id === id)) continue;
      const owner = this.owners.get(id);
      if (action.killOthers && owner !== undefined) this.jobs = this.jobs.filter(job => job.owner !== owner);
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
  private *run(id: number, depth: number, ancestors: Set<number>): Generator<void> {
    if (depth > 16 || ancestors.has(id)) return;
    const action = this.get(id);
    if (!action) return;
    const seen = new Set(ancestors).add(id);
    const target = this.nodes.get(this.owners.get(id) ?? -1);
    if (action.type === 'SequenceAction') {
      const loops = action.infinite ? Infinity : Math.max(1, Math.min(Math.abs(action.loopCount ?? 1), 1000));
      for (let i = 0; i < loops; i++) {
        for (const child of action.actions ?? []) yield* this.run(child, depth + 1, seen);
        yield; // Protect against legacy infinite sequences without a WaitAction.
      }
    } else if (action.type === 'WaitAction') {
      const end = this.clock + Math.max(0, action.duration ?? 0) * 1000;
      while (this.clock < end) yield;
    } else if (action.type === 'MoveAction' && target) {
      const start = this.clock, cycle = Math.max(16, action.cycleTime ?? 1000);
      const cycles = action.infinite ? Infinity : Math.max(1, action.cycles ?? 1);
      const p = this.vector(action.startPoint), extent = this.vector(action.extentPoint);
      const scale = this.vector(action.startScale, [1, 1, 1]);
      const extentScale = this.vector(action.extentScale, [1, 1, 1]);
      const axis = this.vector(action.startSpin, [0, 0, -1]).normalize();
      const spin = this.vector(action.extentSpin, [0, 0, -1]).normalize();
      do {
        const elapsed = this.clock - start, done = elapsed >= cycle * cycles;
        const t = done ? 1 : (elapsed % cycle) / cycle;
        const quaternion = new THREE.Quaternion().setFromAxisAngle(axis, THREE.MathUtils.degToRad(action.startRotation ?? 0));
        quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(spin, THREE.MathUtils.degToRad((action.extentRotation ?? 0) * t)));
        target.matrix.compose(p.clone().addScaledVector(extent, t), quaternion,
          new THREE.Vector3(scale.x * Math.pow(Math.max(.00001, extentScale.x), t), scale.y * Math.pow(Math.max(.00001, extentScale.y), t), scale.z * Math.pow(Math.max(.00001, extentScale.z), t)));
        target.matrixWorldNeedsUpdate = true;
        if (done) break;
        yield;
      } while (true);
    } else if (action.type === 'AnimateAction' && target && action.frameUrls?.length) {
      const start = this.clock, cycle = Math.max(50, action.cycleTime ?? 1000), frames = action.frameUrls;
      const cycles = action.infinite || action.cycles === 0 ? Infinity : Math.max(1, action.cycles ?? 1);
      let previous = -1;
      do {
        const elapsed = this.clock - start;
        const index = Math.min(frames.length - 1, Math.floor((elapsed % cycle) / cycle * frames.length));
        if (previous !== index) { this.bindings.texture(target, frames[index]); previous = index; }
        if (elapsed >= cycle * cycles) break;
        yield;
      } while (true);
    } else if (action.type === 'SetVisibleBumpableAction' && target) {
      target.visible = action.targetVisible ?? true;
      target.userData.bumpable = action.targetBumpable ?? true;
    } else if (action.type === 'TeleportAction') this.bindings.teleport(action);
    else if (action.type === 'PrintAction') this.bindings.message(action.action ?? '');
    else if (action.type === 'SelectAvatarAction') this.bindings.avatar();
    else if (action.type === 'SendURLAction' && action.destination) this.bindings.external(action.destination);
    // PosableAction needs the original articulated skeleton/animation decoder.
  }

  tick(dt: number, camera: THREE.Vector3) {
    if (!this.enabled) return;
    this.clock += dt * 1000;
    for (const [id, object] of this.nodes) {
      for (const handlerId of this.get(id)?.handlers ?? []) {
        const handler = this.get(handlerId);
        if (handler?.type === 'SpinBehavior') {
          const base = this.get(id)?.matrix;
          if (base) {
            const angle = this.clock / 1000 / Math.max(.01, handler.cycleTime ?? 20) * Math.PI * 2;
            object.matrix.fromArray(base).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(handler.ax ?? 0, handler.ay ?? 0, handler.az ?? 1).normalize(), angle));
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
    for (const job of [...this.jobs]) {
      if (generation !== this.generation) break;
      if (job.runner.next().done) this.jobs = this.jobs.filter(value => value !== job);
    }
  }
}
