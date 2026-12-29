import { test, expect } from '@playwright/test';
import WebSocket from 'ws';

type Event = { type: string; [key: string]: any };
async function guest(baseURL: string, roomId: number, name: string) {
  const socket = new WebSocket(baseURL.replace(/^http/, 'ws') + '/ws');
  const events: Event[] = [];
  socket.on('message', raw => events.push(JSON.parse(raw.toString())));
  await new Promise<void>((resolve, reject) => { socket.once('open', resolve); socket.once('error', reject); });
  const wait = async (predicate: (event: Event) => boolean) => {
    await expect.poll(() => events.find(predicate), { timeout: 8000 }).toBeTruthy();
    return events.find(predicate)!;
  };
  socket.send(JSON.stringify({ type: 'join', roomId, name, avatarId: 'penguin' }));
  const joined = await wait(event => event.type === 'joined');
  return { socket, events, wait, self: joined.self, send: (value: object) => socket.send(JSON.stringify(value)),
    close: () => new Promise<void>(resolve => { if (socket.readyState === WebSocket.CLOSED) return resolve(); socket.once('close', resolve); socket.close(); }) };
}

test('compact directory endpoint exposes isolated room counts without private session data', async ({ request }) => {
  const response = await request.get('/api/directory');
  expect(response.status()).toBe(200);
  const directory = await response.json();
  expect(directory.online).toBeGreaterThanOrEqual(0);
  expect(directory.rooms.length).toBeGreaterThanOrEqual(25);
  expect(directory.worlds.length).toBeGreaterThan(1);
  expect(new Set(directory.rooms.map((room: any) => room.id)).size).toBe(directory.rooms.length);
  for (const room of directory.rooms) {
    expect(room).toEqual(expect.objectContaining({ id: expect.any(Number), name: expect.any(String), worldName: expect.any(String), online: expect.any(Number) }));
    expect(room).not.toHaveProperty('players');
    expect(room).not.toHaveProperty('history');
  }
  expect((await request.post('/api/directory', { data: {} })).status()).toBe(405);
});

test('live directory follows travel and disconnects while typing and AFK stay room-scoped', async ({ request, baseURL }) => {
  const { rooms } = await (await request.get('/api/rooms')).json();
  const reception = rooms.find((room: any) => room.name === 'Reception');
  const elsewhere = rooms.find((room: any) => room.worldId !== reception.worldId);
  const first = await guest(baseURL!, reception.id, `Directory A ${Date.now()}`);
  const second = await guest(baseURL!, reception.id, `Directory B ${Date.now()}`);
  try {
    await first.wait(event => event.type === 'directory' && event.directory.rooms.find((room: any) => room.id === reception.id).online >= 2);
    second.send({ type: 'typing', roomId: reception.id, typing: true });
    await first.wait(event => event.type === 'presence' && event.players.some((player: any) => player.id === second.self.id && player.typing));
    const beforeAway = first.events.length;
    second.send({ type: 'away', away: true });
    await expect.poll(() => first.events.slice(beforeAway).some(event => event.type === 'presence' && event.players.some((player: any) => player.id === second.self.id && player.away && !player.typing))).toBe(true);
    second.send({ type: 'away', away: false });
    second.send({ type: 'typing', typing: true });
    await expect.poll(() => first.events.at(-1)?.type).toBeTruthy();
    const afterTyping = Date.now();
    await expect.poll(() => {
      const state = first.events.filter(event => event.type === 'presence').at(-1)?.players.find((player: any) => player.id === second.self.id);
      return Date.now() - afterTyping > 4000 && state && !state.typing;
    }, { timeout: 7000 }).toBeTruthy();
    second.send({ type: 'join', roomId: elsewhere.id, name: second.self.name, avatarId: 'penguin' });
    await first.wait(event => event.type === 'directory' && event.directory.rooms.find((room: any) => room.id === elsewhere.id).online >= 1);
    const roomState = first.events.filter(event => event.type === 'presence').at(-1);
    expect(roomState.players.some((player: any) => player.id === second.self.id)).toBe(false);
    const countBefore = (await (await request.get('/api/directory')).json()).online;
    await second.close();
    await expect.poll(async () => (await (await request.get('/api/directory')).json()).online).toBe(countBefore - 1);
  } finally { await first.close(); await second.close(); }
});

test('malformed join IDs leave the existing guest in the previous valid room', async ({ request, baseURL }) => {
  const { rooms } = await (await request.get('/api/rooms')).json();
  const room = rooms.find((item: any) => item.name === 'Reception');
  const client = await guest(baseURL!, room.id, `Join validation ${Date.now()}`);
  try {
    for (const roomId of [String(room.id), null, { id: room.id }, [room.id]]) client.send({ type: 'join', roomId, name: 'Must not replace guest' });
    await expect.poll(() => client.events.filter(event => event.type === 'error' && event.message === 'Невідома кімната').length).toBe(4);
    expect(client.events.filter(event => event.type === 'joined')).toHaveLength(1);
    const text = `still in correct room ${Date.now()}`;
    client.send({ type: 'chat', roomId: room.id, text });
    const delivered = await client.wait(event => event.type === 'chat' && event.message.text === text);
    expect(delivered.message.roomId).toBe(room.id);
    expect(delivered.message.senderId).toBe(client.self.id);
    expect(delivered.message.name).toBe(client.self.name);
  } finally { await client.close(); }
});

test('identically named rooms in separate worlds never share presence, chat or history', async ({ request, baseURL }) => {
  const { rooms } = await (await request.get('/api/rooms')).json();
  const roomA = rooms.find((room: any) => rooms.some((other: any) => other.name === room.name && other.worldId !== room.worldId));
  expect(roomA).toBeTruthy();
  const roomB = rooms.find((room: any) => room.name === roomA.name && room.worldId !== roomA.worldId);
  expect(roomB.id).not.toBe(roomA.id);
  const a = await guest(baseURL!, roomA.id, `Namespace A ${Date.now()}`), b = await guest(baseURL!, roomB.id, `Namespace B ${Date.now()}`);
  try {
    const text = `namespace-isolated ${Date.now()}`;
    a.send({ type: 'chat', roomId: roomA.id, text });
    await a.wait(event => event.type === 'chat' && event.message.text === text);
    b.send({ type: 'chat', roomId: roomB.id, text: 'Namespace delivery barrier' });
    await b.wait(event => event.type === 'chat' && event.message.text === 'Namespace delivery barrier');
    expect(b.events.some(event => event.type === 'chat' && event.message.text === text)).toBe(false);
    expect(b.events.filter(event => event.type === 'presence').every(event => !event.players.some((player: any) => player.id === a.self.id))).toBe(true);
    b.send({ type: 'join', roomId: roomB.id, name: b.self.name, avatarId: 'penguin' });
    await expect.poll(() => b.events.filter(event => event.type === 'joined').length).toBe(2);
    expect(b.events.filter(event => event.type === 'joined').at(-1)!.history.some((message: any) => message.text === text)).toBe(false);
    const directory = await (await request.get('/api/directory')).json();
    expect(directory.rooms.find((room: any) => room.id === roomA.id).online).toBeGreaterThanOrEqual(1);
    expect(directory.rooms.find((room: any) => room.id === roomB.id).online).toBeGreaterThanOrEqual(1);
  } finally { await a.close(); await b.close(); }
});

test('actions replay publicly, whispers never leak, and malformed or ambiguous recipients fail closed', async ({ request, baseURL }) => {
  const { rooms } = await (await request.get('/api/rooms')).json();
  const room = rooms.find((item: any) => item.name === 'Reception');
  const otherRoom = rooms.find((item: any) => item.worldId !== room.worldId);
  const suffix = Date.now();
  const alice = await guest(baseURL!, room.id, `Social Alice ${suffix}`), bob = await guest(baseURL!, room.id, `Social Bob ${suffix}`), carol = await guest(baseURL!, room.id, `Social Carol ${suffix}`);
  try {
    const action = `waves across the room ${suffix}`;
    alice.send({ type: 'action', text: action, roomId: room.id });
    const actionMessage = await bob.wait(event => event.type === 'chat' && event.message.text === action);
    expect(actionMessage.message.kind).toBe('action');
    const secret = `only for Bob ${suffix}`;
    alice.send({ type: 'chat', text: secret, toName: bob.self.name, roomId: room.id });
    const whisper = await bob.wait(event => event.type === 'chat' && event.message.text === secret);
    expect(whisper.message.to).toBe(bob.self.id); expect(whisper.message.recipientName).toBe(bob.self.name);
    await alice.wait(event => event.type === 'chat' && event.message.id === whisper.message.id);
    alice.send({ type: 'chat', text: `malformed private ${suffix}`, to: { id: bob.self.id } });
    await alice.wait(event => event.type === 'error' && event.message === 'Некоректний адресат');
    alice.send({ type: 'chat', text: `bad recipient name ${suffix}`, toName: 42 });
    await alice.wait(event => event.type === 'error' && event.message === 'Некоректне ім’я адресата');
    alice.send({ type: 'chat', text: `truncated recipient ${suffix}`, toName: bob.self.name + 'extra' });
    await alice.wait(event => event.type === 'error' && event.message === 'Ім’я адресата задовге');
    alice.send({ type: 'chat', text: `stale room ${suffix}`, roomId: otherRoom.id });
    await alice.wait(event => event.type === 'error' && event.message.includes('Кімната змінилася'));
    carol.send({ type: 'join', roomId: room.id, name: bob.self.name, avatarId: 'penguin' });
    await carol.wait(event => event.type === 'joined' && event.self.name === bob.self.name);
    alice.send({ type: 'chat', text: `ambiguous private ${suffix}`, toName: bob.self.name });
    await alice.wait(event => event.type === 'error' && event.message.includes('Кілька гостей'));
    const marker = `public delivery barrier ${suffix}`;
    alice.send({ type: 'chat', text: marker });
    await carol.wait(event => event.type === 'chat' && event.message.text === marker);
    expect(carol.events.some(event => event.type === 'chat' && [secret, `malformed private ${suffix}`, `ambiguous private ${suffix}`, `stale room ${suffix}`, `bad recipient name ${suffix}`, `truncated recipient ${suffix}`].includes(event.message.text))).toBe(false);
    bob.send({ type: 'join', roomId: room.id, name: bob.self.name, avatarId: 'penguin' });
    await expect.poll(() => bob.events.filter(event => event.type === 'joined').length).toBe(2);
    const replay = bob.events.filter(event => event.type === 'joined').at(-1)!.history;
    expect(replay.some((message: any) => message.id === actionMessage.message.id && message.kind === 'action')).toBe(true);
    expect(replay.some((message: any) => message.text === secret)).toBe(false);
  } finally { await alice.close(); await bob.close(); await carol.close(); }
});

test('changing the local avatar keeps received whispers and /me sends an action', async ({ browser }) => {
  test.setTimeout(90_000);
  const first = await browser.newContext(), second = await browser.newContext();
  try {
    const alice = await first.newPage(), bob = await second.newPage();
    for (const [page, name] of [[alice, 'Action Alice'], [bob, 'Action Bob']] as const) {
      await page.goto('/?play=1'); await expect(page.getByTestId('connection-status')).toHaveText('Online',{timeout:45000});
      await page.getByTestId('avatar').click(); await page.getByTestId('profile-name-input').fill(name); await page.getByTestId('save-profile').click();
    }
    await alice.getByTestId('online-users-toggle').click(); await alice.getByTestId('whisper-Action Bob').click();
    const secret = `keep after profile edit ${Date.now()}`;
    await alice.getByTestId('chat-input').fill(secret); await alice.getByTestId('chat-send').click();
    await expect(bob.getByTestId('chat-messages')).toContainText(secret);
    await bob.getByTestId('avatar').click(); await bob.getByTestId('select-avatar-bear').click(); await bob.getByTestId('save-profile').click();
    await expect(bob.getByTestId('connection-status')).toHaveText('Online'); await expect(bob.getByTestId('chat-messages')).toContainText(secret);
    const action = `tests an action ${Date.now()}`;
    await bob.getByTestId('chat-input').fill(`/me ${action}`); await bob.getByTestId('chat-send').click();
    await expect(alice.getByTestId('chat-messages')).toContainText(action);
  } finally { await first.close(); await second.close(); }
});
