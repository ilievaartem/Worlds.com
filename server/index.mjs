import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { SessionStore } from './session-store.mjs';
import { RoomService } from './room-service.mjs';
import { httpController, socketController } from './controller.mjs';

const world = JSON.parse(await readFile(new URL('../public/imported/world.json', import.meta.url), 'utf8'));
const service = new RoomService(new SessionStore(), world);
const server = createServer(httpController(service));
const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: 8192, perMessageDeflate: false });
sockets.on('connection', socket => { socket.alive = true; socket.on('pong', () => { socket.alive = true; }); socketController(service, socket); });
const tick = setInterval(() => {
  const rooms = new Set([...service.store.sessions.values()].map(s => s.roomId));
  rooms.forEach(room => service.presence(room));
}, 150);
const heartbeat = setInterval(() => {
  sockets.clients.forEach(socket => { if (!socket.alive) socket.terminate(); else { socket.alive = false; socket.ping(); } });
}, 30_000);
server.listen(5174, '0.0.0.0', () => console.log('Worlds local room server: 5174'));
process.on('SIGTERM', () => { clearInterval(tick); clearInterval(heartbeat); sockets.close(); server.close(); });
