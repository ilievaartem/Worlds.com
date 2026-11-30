import { test, expect } from '@playwright/test';

test('room server health and room catalogue are available through the same site', async ({ request }) => {
  const health = await request.get('/api/health');
  expect(health.status()).toBe(200);
  const state = await health.json();
  expect(state.status).toBe('ok');
  expect(state.roomCount).toBeGreaterThanOrEqual(25);
  expect(state.worldCount).toBeGreaterThan(1);
  const catalogue = await request.get('/api/rooms');
  expect(catalogue.status()).toBe(200);
  const { rooms } = await catalogue.json();
  expect(rooms.length).toBeGreaterThanOrEqual(25);
  expect(rooms.find((r: { name: string }) => r.name === 'Reception')).toEqual(expect.objectContaining({ name: 'Reception', online: expect.any(Number) }));
});

test('world catalogue exposes imported worlds, archive compatibility and isolated room IDs', async ({ request }) => {
  const response = await request.get('/api/worlds');
  expect(response.status()).toBe(200);
  const { worlds, catalog } = await response.json();
  expect(worlds.length).toBeGreaterThan(1);
  expect(catalog.length).toBeGreaterThan(500);
  expect(worlds).toContainEqual(expect.objectContaining({ id: 'AvatarGallery/avatar.world', online: expect.any(Number) }));
  expect(catalog.some((w: { status: string; error?: string }) => w.status === 'unsupported' && w.error)).toBe(true);
  const { rooms } = await (await request.get('/api/rooms')).json();
  expect(new Set(rooms.map((r: { id: number }) => r.id)).size).toBe(rooms.length);
  expect(rooms.every((r: { worldId: string }) => worlds.some((w: { id: string }) => w.id === r.worldId))).toBe(true);
});

test('HTTP controller rejects unsupported methods and unknown API routes', async ({ request }) => {
  expect((await request.post('/api/rooms', { data: {} })).status()).toBe(405);
  expect((await request.get('/api/not-found')).status()).toBe(404);
});
