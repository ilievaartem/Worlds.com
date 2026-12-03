import { test, expect } from '@playwright/test';
import { WorldRepository } from '../src/WorldRepository';
import type { WorldData } from '../src/types';

const url = '/imported/worlds/' + 'a'.repeat(24) + '.json';
function fixture() {
  return { rooms: [{ id: 1, name: 'Main', worldId: 'One/one.world' }], worlds: [{ id: 'One/one.world', name: 'One', assetUrl: url, rooms: [1] }],
    graph: { objects: {} }, models: {} } as unknown as WorldData;
}
const packet = () => ({ graph: { objects: { 1: { id: 1, type: 'Room', sourceWorldId: 'One/one.world' } } }, models: {}, report: { worldFile: 'One/one.world' }, audioTracks: [] });

test('lazy packets share a request and publish once; reopening uses the loaded graph', async () => {
  const data = fixture(), original = globalThis.fetch;
  let requests = 0, publications = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  globalThis.fetch = async () => { requests++; await gate; return Response.json(packet()); };
  const repository = new WorldRepository(data, () => { publications++; });
  try {
    const first = repository.loadRoom(1), second = repository.loadRoom(1);
    expect(requests).toBe(1); expect(data.graph.objects[1]).toBeUndefined();
    release(); await Promise.all([first, second]); await repository.loadRoom(1);
    expect(requests).toBe(1); expect(publications).toBe(1); expect(data.graph.objects[1].type).toBe('Room');
  } finally { repository.dispose(); globalThis.fetch = original; }
});

test('failed packet downloads can retry and foreign identifiers never modify the graph', async () => {
  const data = fixture(), original = globalThis.fetch;
  let response = new Response('missing', { status: 404 });
  globalThis.fetch = async () => response;
  const repository = new WorldRepository(data, () => {});
  try {
    await expect(repository.loadRoom(1)).rejects.toThrow('Не вдалося');
    const foreign = packet(); foreign.graph.objects[1].sourceWorldId = 'Foreign/foreign.world';
    response = Response.json(foreign);
    await expect(repository.loadRoom(1)).rejects.toThrow('Некоректний');
    expect(data.graph.objects).toEqual({});
    response = Response.json(packet()); await repository.loadRoom(1);
    expect(data.graph.objects[1].sourceWorldId).toBe('One/one.world');
  } finally { repository.dispose(); globalThis.fetch = original; }
});
