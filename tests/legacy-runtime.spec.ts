import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { LegacyRuntime } from '../src/LegacyRuntime';
import type { WorldData } from '../src/types';

const world = JSON.parse(readFileSync('public/imported/world.json', 'utf8')) as WorldData;
// Runtime fixtures explicitly load the original Worlds Chat packet. Browser
// startup now carries only Ground Zero and fetches other worlds on demand.
for (const definition of world.worlds ?? []) if (definition.id === 'WorldsChat/hub22.world' && definition.assetUrl) {
  const packet = JSON.parse(readFileSync('public' + definition.assetUrl, 'utf8')) as WorldData;
  Object.assign(world.graph.objects, packet.graph.objects);
}
function roomNodes(name: string) {
  const source = name === 'hub_center' ? 'WorldsChat/hub22.world' : 'GroundZero/groundzero.world';
  const room = world.graph.objects[world.rooms.find(r => r.name === name && r.worldId === source)!.id];
  const root = new THREE.Group(); root.rotation.x = -Math.PI / 2;
  const nodes = new Map<number, THREE.Object3D>();
  const build = (id: number, parent: THREE.Object3D) => {
    if (nodes.has(id)) return;
    const value = world.graph.objects[id], group = new THREE.Group();
    group.matrixAutoUpdate = false;
    if (value.matrix) group.matrix.fromArray(value.matrix);
    nodes.set(id, group); parent.add(group);
    value.children?.forEach(child => build(child, group));
  };
  [...(room.children ?? []), room.environment!].forEach(id => build(id, root));
  root.updateMatrixWorld(true);
  return { root, nodes };
}

test('original Reception kiosk spins and its startup texture actions execute and pause', () => {
  const { nodes } = roomNodes('Reception');
  const frames: string[] = [];
  const runtime = new LegacyRuntime(world, { texture: (_, url) => frames.push(url), teleport: () => {}, message: () => {}, avatar: () => {}, external: () => {} });
  runtime.enter(nodes);
  const kiosk = nodes.get(830)!;
  const original = kiosk.matrix.toArray();
  runtime.tick(.2, new THREE.Vector3(3584, 120, -1056));
  runtime.tick(.8, new THREE.Vector3(3584, 120, -1056));
  expect(kiosk.matrix.toArray()).not.toEqual(original);
  expect(frames.length).toBeGreaterThan(0);
  expect(frames.every(url => url.startsWith('/imported/'))).toBe(true);
  const paused = kiosk.matrix.toArray(), frameCount = frames.length;
  runtime.enabled = false;
  runtime.tick(10, new THREE.Vector3());
  expect(kiosk.matrix.toArray()).toEqual(paused);
  expect(frames.length).toBe(frameCount);
});

test('an original proximity zone opens its original sliding door', () => {
  const { nodes, root } = roomNodes('AvatarEnter');
  const runtime = new LegacyRuntime(world, { texture: () => {}, teleport: () => {}, message: () => {}, avatar: () => {}, external: () => {} });
  runtime.enter(nodes);
  const handler = world.graph.objects[311];
  const owner = Object.values(world.graph.objects).find(o => o.handlers?.includes(handler.id))!;
  const start = world.graph.objects[handler.start!].xyz!, end = world.graph.objects[handler.end!].xyz!;
  root.updateMatrixWorld(true);
  const camera = new THREE.Vector3().fromArray(start).add(new THREE.Vector3().fromArray(end)).multiplyScalar(.5).applyMatrix4(nodes.get(owner.id)!.matrixWorld);
  const door = nodes.get(279)!;
  const original = door.matrix.toArray();
  runtime.tick(.016, camera);
  runtime.tick(.5, camera);
  expect(door.matrix.toArray()).not.toEqual(original);
  expect(runtime.actionCount).toBeGreaterThan(0);
});

test('original Worlds Center animated doors change frames and emit their own sounds', () => {
  const { nodes, root } = roomNodes('hub_center');
  const frames: string[] = [], sounds: string[] = [];
  const runtime = new LegacyRuntime(world, { texture: (_, url) => frames.push(url), teleport: () => {}, message: () => {}, avatar: () => {}, external: () => {}, sound: action => { if (action.audioUrl) sounds.push(action.audioUrl); } });
  runtime.enter(nodes);
  const doorId = [...nodes.keys()].find(id => world.graph.objects[id].type === 'AnimatingDoor' && (world.graph.objects[id].frameUrls?.length ?? 0) > 1 && world.graph.objects[id].openSoundUrl)!;
  expect(doorId).toBeDefined();
  const door = nodes.get(doorId)!, original = world.graph.objects[doorId];
  root.updateMatrixWorld(true);
  const start = world.graph.objects[original.start!].xyz!, end = world.graph.objects[original.end!].xyz!;
  const camera = new THREE.Vector3().fromArray(start).add(new THREE.Vector3().fromArray(end)).multiplyScalar(.5).applyMatrix4(door.matrixWorld);
  runtime.tick(5, camera);
  expect(door.userData.doorOpen).toBe(true);
  expect(frames).toContain(original.frameUrls!.at(-1));
  expect(sounds).toContain(original.openSoundUrl);
  runtime.tick(5, camera.addScalar(100_000));
  expect(door.userData.doorOpen).toBe(false);
  expect(frames.at(-1)).toBe(original.frameUrls![0]);
});
