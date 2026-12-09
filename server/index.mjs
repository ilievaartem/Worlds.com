import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { SessionStore } from './session-store.mjs';
import { RoomService } from './room-service.mjs';
import { httpController, socketController } from './controller.mjs';
import { AccountService } from './accounts/service.ts';
import { accountController } from './accounts/controller.ts';
import {allowedOrigin} from './accounts/origin.ts';

const world = JSON.parse(await readFile(new URL('../public/imported/world.json', import.meta.url), 'utf8'));
const service = new RoomService(new SessionStore(), world);
const accounts=new AccountService();
const authenticated=new Map();
const revoke=id=>{if(id==='*')for(const s of service.store.sessions.values())s.socket.close(4001,'Access changed');for(const [socket,value]of authenticated)if(id==='*'||value.userId===id)socket.close(4001,'Session changed');};
const accountHttp=accountController(accounts,service,revoke);
const server = createServer((req,res)=>{if(req.url?.startsWith('/api/account/'))void accountHttp(req,res);else httpController(service)(req,res);});
const sockets = new WebSocketServer({ server, path: '/ws', maxPayload: 8192, perMessageDeflate: false });
sockets.on('connection', (socket,request) => {
 socket.alive=true;socket.on('pong',()=>{socket.alive=true;});
 const origin=request.headers.origin;
 if(!allowedOrigin(origin,request.headers.host)){socket.close(1008,'Origin rejected');return;}
 socketController(service,socket,async input=>{
  const session=await accounts.current(request.headers.cookie);
  if(request.headers.cookie?.includes('worlds_session=')&&!session)throw new Error('Сесія завершилася. Увійдіть знову');
  if(!await accounts.canEnter(session?.user,input.roomId))throw new Error('Немає доступу до приватної кімнати');
  if(session){authenticated.set(socket,{userId:session.userId,token:session.token});return {...input,name:'@'+session.user.username,avatarId:session.user.avatarId,outfit:session.user.outfit,accountId:session.user.id};}
  // @ is reserved for authenticated identity; guests cannot impersonate it.
  return {...input,accountId:undefined,name:typeof input.name==='string'?input.name.normalize('NFKC').replaceAll('@',''):input.name};
 });
 socket.on('close',()=>authenticated.delete(socket));
});
const tick = setInterval(() => {
  const rooms = new Set([...service.store.sessions.values()].map(s => s.roomId));
  rooms.forEach(room => service.presence(room));
}, 150);
const heartbeat = setInterval(() => {
  for(const [socket,identity]of authenticated)void accounts.repo.sessions.findUnique({where:{token:identity.token}}).then(s=>{if(!s||s.expires<new Date())socket.close(4001,'Session expired');}).catch(()=>socket.close(1011,'Database unavailable'));
  sockets.clients.forEach(socket => { if (!socket.alive) socket.terminate(); else { socket.alive = false; socket.ping(); } });
}, 30_000);
server.listen(5174, '0.0.0.0', () => console.log('Worlds local room server: 5174'));
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(tick); clearInterval(heartbeat);
  sockets.clients.forEach(socket => socket.close(1001, 'Local server restarting'));
  const forceClose = setTimeout(() => sockets.clients.forEach(socket => socket.terminate()), 1500);
  forceClose.unref();
  sockets.close(() => clearTimeout(forceClose));
  server.close();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
