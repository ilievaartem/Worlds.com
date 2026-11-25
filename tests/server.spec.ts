import { test, expect } from '@playwright/test';

test('room server health and room catalogue are available through the same site', async ({ request }) => {
  const health = await request.get('/api/health');
  expect(health.status()).toBe(200);
  expect(await health.json()).toEqual({ status: 'ok', roomCount: 25 });
  const catalogue = await request.get('/api/rooms');
  expect(catalogue.status()).toBe(200);
  const { rooms } = await catalogue.json();
  expect(rooms).toHaveLength(25);
  expect(rooms.find((r: { name: string }) => r.name === 'Reception')).toEqual(expect.objectContaining({ name: 'Reception', online: expect.any(Number) }));
});

test('HTTP controller rejects unsupported methods and unknown API routes', async ({ request }) => {
  expect((await request.post('/api/rooms', { data: {} })).status()).toBe(405);
  expect((await request.get('/api/not-found')).status()).toBe(404);
});
