import { test, expect } from '@playwright/test';
import * as THREE from 'three';
import { LegacyRuntime } from '../src/LegacyRuntime';
import { LegacyAudio } from '../src/LegacyAudio';
import type { LegacyObject, WorldData } from '../src/types';

const matrix = new THREE.Matrix4().toArray();
function fixture(objects: LegacyObject[]) {
  return { graph: { objects: Object.fromEntries(objects.map(o => [o.id, o])) }, rooms: [], report: {} } as unknown as WorldData;
}
function runtime(data: WorldData, textures: string[] = [], messages: string[] = []) {
  return new LegacyRuntime(data, { texture: (_, url) => textures.push(url), message: text => messages.push(text), teleport() {}, avatar() {}, external() {} });
}

test('parallel FIRST resumes its parent while remaining children continue with inherited ownership', () => {
  const messages: string[] = [];
  const data = fixture([
    { id: 1, type: 'WObject', matrix, actions: [2] },
    { id: 2, type: 'SequenceAction', loopCount: 1, actions: [3, 8] },
    { id: 3, type: 'ParallelAction', waitState: 1, actions: [4, 5] },
    { id: 4, type: 'PrintAction', action: 'quick' },
    { id: 5, type: 'SequenceAction', loopCount: 1, actions: [6, 7] },
    { id: 6, type: 'WaitAction', duration: .1 }, { id: 7, type: 'PrintAction', action: 'slow' },
    { id: 8, type: 'PrintAction', action: 'parent' },
  ]);
  const runner = runtime(data, [], messages); runner.enter(new Map([[1, new THREE.Group()]])); runner.trigger([2]);
  for (let i = 0; i < 10; i++) runner.tick(.03, new THREE.Vector3());
  expect(messages).toEqual(['quick', 'parent', 'slow']); expect(runner.owner(7)).toBe(1);
});

test('postspin rotates an object around its authored pivot without accumulating drift', () => {
  const data=fixture([{id:1,type:'WObject',matrix:new THREE.Matrix4().makeTranslation(10,0,0).toArray(),handlers:[2]},
    {id:2,type:'PostspinBehavior',cycleTime:4,ax:0,ay:0,az:1,xCenter:0,yCenter:0,zCenter:0}]);
  const runner=runtime(data), object=new THREE.Group();runner.enter(new Map([[1,object]]));runner.tick(1,new THREE.Vector3());
  expect(new THREE.Vector3().setFromMatrixPosition(object.matrix).x).toBeCloseTo(0);
  expect(new THREE.Vector3().setFromMatrixPosition(object.matrix).y).toBeCloseTo(10);
  runner.tick(3,new THREE.Vector3());expect(new THREE.Vector3().setFromMatrixPosition(object.matrix).x).toBeCloseTo(10);
});

test('unsupported native actions warn once per type and reset on room entry', () => {
  const messages:string[]=[],data=fixture([{id:1,type:'WObject',matrix,actions:[2]},{id:2,type:'GravityAction'}]);
  const runner=runtime(data,[],messages),nodes=new Map([[1,new THREE.Group()]]);
  runner.enter(nodes);runner.trigger([2]);runner.tick(0,new THREE.Vector3());runner.trigger([2]);runner.tick(0,new THREE.Vector3());
  expect(messages).toHaveLength(1);expect(messages[0]).toContain('GravityAction');
  runner.enter(nodes);runner.trigger([2]);runner.tick(0,new THREE.Vector3());expect(messages).toHaveLength(2);
});

test('nested startup animation inherits its owner, completes on the last frame and zero-loop sequences stay idle', () => {
  const frames: string[] = [], messages: string[] = [];
  const data = fixture([
    { id: 1, type: 'WObject', matrix, actions: [2, 6], handlers: [5] },
    { id: 2, type: 'SequenceAction', actions: [3], loopCount: 1 },
    { id: 3, type: 'AnimateAction', cycleTime: 100, cycles: 1, frameUrls: ['/imported/a.png', '/imported/b.png', '/imported/c.png'] },
    { id: 5, type: 'StartupSensor', actions: [2, 6] },
    { id: 6, type: 'SequenceAction', actions: [7], loopCount: 0 },
    { id: 7, type: 'PrintAction', action: 'must not run' },
  ]);
  const runner = runtime(data, frames, messages); runner.enter(new Map([[1, new THREE.Group()]]));
  runner.tick(0, new THREE.Vector3()); runner.tick(.06, new THREE.Vector3()); runner.tick(.04, new THREE.Vector3());
  expect(frames).toEqual(['/imported/a.png', '/imported/b.png', '/imported/c.png']);
  runner.tick(2, new THREE.Vector3()); expect(frames.at(-1)).toBe('/imported/c.png'); expect(messages).toEqual([]);
});

test('AdvancingAction state belongs to a runtime session, not the shared imported graph', () => {
  const data = fixture([
    { id: 1, type: 'WObject', matrix, actions: [2] },
    { id: 2, type: 'AdvancingAction', actions: [3, 4, 5], nextAction: 2 },
    ...['a', 'b', 'c'].map((action, i) => ({ id: i + 3, type: 'PrintAction', action })),
  ]);
  const first: string[] = [], second: string[] = [], nodes = new Map([[1, new THREE.Group()]]);
  const one = runtime(data, [], first), two = runtime(data, [], second); one.enter(nodes); two.enter(nodes);
  one.trigger([2]); one.tick(0, new THREE.Vector3()); one.trigger([2]); one.tick(0, new THREE.Vector3());
  two.trigger([2]); two.tick(0, new THREE.Vector3());
  expect(first).toEqual(['c', 'a']); expect(second).toEqual(['c']); expect(data.graph.objects[2].nextAction).toBe(2);
  one.enter(nodes); one.trigger([2]); one.tick(0, new THREE.Vector3()); expect(first.at(-1)).toBe('c');
});

test('legacy negative loops repeat safely and explicit modern zero cycles finish immediately', () => {
  const messages: string[] = [], frames: string[] = [];
  const data = fixture([
    { id: 1, type: 'WObject', matrix, actions: [2, 5] },
    { id: 2, type: 'SequenceAction', loopCount: -1, actions: [3] }, { id: 3, type: 'PrintAction', action: 'repeat' },
    { id: 5, type: 'AnimateAction', infinite: false, cycles: 0, cycleTime: 100, frameUrls: ['/imported/a.png', '/imported/b.png'] },
  ]);
  const runner = runtime(data, frames, messages); runner.enter(new Map([[1, new THREE.Group()]])); runner.trigger([2, 5]);
  for (let i = 0; i < 4; i++) runner.tick(.01, new THREE.Vector3());
  expect(messages).toHaveLength(4); expect(frames).toEqual(['/imported/b.png']);
  runner.enabled = false; runner.tick(10, new THREE.Vector3()); expect(messages).toHaveLength(4);
});

test('MoveAction uses original rotation composition and killing motion leaves texture animations alive', () => {
  const frames: string[] = [];
  const data = fixture([
    { id: 1, type: 'WObject', matrix, actions: [2, 3, 4] },
    { id: 2, type: 'MoveAction', cycleTime: 1000, cycles: 1, startSpin: 10, extentSpin: 11, startRotation: 90, extentRotation: 90 },
    { id: 3, type: 'MoveAction', cycleTime: 100, cycles: 1, killOthers: true, extentPoint: 12 },
    { id: 4, type: 'AnimateAction', infinite: true, cycleTime: 100, frameUrls: ['/imported/a.png', '/imported/b.png'] },
    { id: 10, type: 'Point3', xyz: [0, 0, 1] }, { id: 11, type: 'Point3', xyz: [1, 0, 0] }, { id: 12, type: 'Point3', xyz: [10, 0, 0] },
  ]);
  const node = new THREE.Group(); node.matrixAutoUpdate = false;
  const runner = runtime(data, frames); runner.enter(new Map([[1, node]])); runner.trigger([2, 4]); runner.tick(0, new THREE.Vector3()); runner.tick(.5, new THREE.Vector3());
  const expected = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 4).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2));
  const actual = new THREE.Quaternion().setFromRotationMatrix(node.matrix);
  expect(actual.angleTo(expected)).toBeLessThan(.000001);
  runner.trigger([3]); runner.tick(.01, new THREE.Vector3()); const count = frames.length;
  runner.tick(.06, new THREE.Vector3()); runner.tick(.06, new THREE.Vector3());
  expect(frames.length).toBeGreaterThan(count); expect(new THREE.Vector3().setFromMatrixPosition(node.matrix).x).toBeCloseTo(10);
});

test('SetFloatAction interpolates opacity without changing another surface sharing its material', () => {
  const material = new THREE.MeshBasicMaterial(), first = new THREE.Group(), second = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), material), other = new THREE.Mesh(new THREE.PlaneGeometry(), material); first.add(mesh); second.add(other);
  const data = fixture([
    { id: 1, type: 'WObject', matrix, actions: [3] }, { id: 2, type: 'WObject', matrix },
    { id: 3, type: 'SetFloatAction', target: 1, property: 'Opacity', value: 0, duration: 1 },
  ]);
  const runner = runtime(data); const nodes = new Map([[1, first], [2, second]]); runner.enter(nodes); runner.trigger([3]);
  runner.tick(0, new THREE.Vector3()); runner.tick(.5, new THREE.Vector3());
  expect((mesh.material as THREE.Material).opacity).toBeCloseTo(.5); expect(other.material.opacity).toBe(1); expect(mesh.material).not.toBe(other.material);
  runner.tick(.5, new THREE.Vector3()); expect(mesh.material.opacity).toBe(0);
  runner.enter(nodes); expect(mesh.material.opacity).toBe(1);
  mesh.geometry.dispose(); other.geometry.dispose(); material.dispose(); mesh.material.dispose();
});

test('SetPoint3Action changes a following move extent while preserving source data', () => {
  const data = fixture([
    { id: 1, type: 'WObject', matrix, actions: [2, 4] },
    { id: 2, type: 'SequenceAction', loopCount: 1, actions: [3, 4] },
    { id: 3, type: 'SetPoint3Action', target: 4, property: 'Translation Extent', valuePoint: 11, duration: .1 },
    { id: 4, type: 'MoveAction', cycleTime: 100, cycles: 1, extentPoint: 10 },
    { id: 10, type: 'Point3', xyz: [0, 0, 0] }, { id: 11, type: 'Point3', xyz: [20, 10, 0] },
  ]);
  const node = new THREE.Group(); node.matrixAutoUpdate = false; const runner = runtime(data); runner.enter(new Map([[1, node]]));runner.trigger([2]);
  runner.tick(0, new THREE.Vector3()); runner.tick(.05, new THREE.Vector3()); runner.tick(.05, new THREE.Vector3()); runner.tick(.1, new THREE.Vector3());
  expect(new THREE.Vector3().setFromMatrixPosition(node.matrix).toArray()).toEqual([20, 10, 0]); expect(data.graph.objects[10].xyz).toEqual([0, 0, 0]);
});

test('very long instantaneous sequences yield their work across frames', () => {
  const messages: string[] = [], data = fixture([
    { id: 1, type: 'WObject', matrix, actions: [2] },
    { id: 2, type: 'SequenceAction', loopCount: 1, actions: Array(5000).fill(3) },
    { id: 3, type: 'PrintAction', action: 'step' },
  ]);
  const runner = runtime(data, [], messages); runner.enter(new Map([[1, new THREE.Group()]])); runner.trigger([2]); runner.tick(0, new THREE.Vector3());
  expect(messages.length).toBeGreaterThan(0); expect(messages.length).toBeLessThanOrEqual(2048);
  runner.tick(.016, new THREE.Vector3()); runner.tick(.016, new THREE.Vector3()); expect(messages).toHaveLength(5000);
});

class FakeAudio {
  static all: FakeAudio[] = [];
  paused = true; currentTime = 0; loop = false; volume = 1; preload = ''; plays = 0; removed = false;
  onended: (() => void) | null = null; onerror: (() => void) | null = null;
  constructor(public src: string) { FakeAudio.all.push(this); }
  play() { this.paused = false; this.plays++; return Promise.resolve(); }
  pause() { this.paused = true; }
  removeAttribute() { this.removed = true; }
  load() {}
}
const originalAudio = Object.getOwnPropertyDescriptor(globalThis, 'Audio');
test.afterEach(() => { if (originalAudio) Object.defineProperty(globalThis, 'Audio', originalAudio); else Reflect.deleteProperty(globalThis, 'Audio'); });
function audio() { FakeAudio.all = []; Object.defineProperty(globalThis, 'Audio', { value: FakeAudio, configurable: true }); return new LegacyAudio(() => {}); }

test('muted one-shots are not queued while continuous ambience resumes and is cleaned up', () => {
  const sound = audio(); sound.play({ id: 1, type: 'Sound', audioUrl: '/imported/audio/click.wav' }); expect(FakeAudio.all).toHaveLength(0);
  sound.play({ id: 2, type: 'Sound', audioUrl: '/imported/audio/ambient.wav', continuous: true }); const ambient = FakeAudio.all[0]; expect(ambient.plays).toBe(0);
  sound.configure(true, .5); expect(ambient.plays).toBe(1);sound.configure(false, .5); expect(ambient.paused).toBeTruthy();sound.configure(true, .5);expect(ambient.plays).toBe(2);
  sound.play({ id: 3, type: 'Sound', audioUrl: '/imported/audio/door.wav' });const oneShot = FakeAudio.all[1];sound.configure(false, .5);sound.configure(true, .5);expect(oneShot.plays).toBe(1);expect(oneShot.removed).toBeTruthy();
  sound.clear();expect(ambient.removed).toBeTruthy();expect(ambient.onended).toBeNull();
});

test('retriggering resets repeat count, distance attenuates and invalid volume stays finite', () => {
  const sound = audio();sound.configure(true, 1);const action: LegacyObject = { id: 1, type: 'Sound', audioUrl: '/imported/audio/note.wav', repeat: 3, stopDistance: 100, sourcePosition: [0, 0, 0] };
  sound.play(action);const element = FakeAudio.all[0];element.onended?.();expect(element.plays).toBe(2);sound.play(action);expect(element.plays).toBe(3);
  element.onended?.();element.onended?.();expect(element.plays).toBe(5);element.onended?.();expect(element.removed).toBeTruthy();
  sound.play({ ...action, id: 2, continuous: true });const spatial = FakeAudio.all[1];sound.update({ x: 50, y: 0, z: 0 });expect(spatial.volume).toBeCloseTo(.5);sound.update({ x: 200, y: 0, z: 0 });expect(spatial.volume).toBe(0);
  sound.configure(true, Number.NaN);expect(Number.isFinite(spatial.volume)).toBeTruthy();sound.clear();
});
