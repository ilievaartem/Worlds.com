import { test, expect } from '@playwright/test';
import WebSocket from 'ws';

test('original wardrobe and timestamped animations synchronize; malformed appearances cannot replace a session',async({request,baseURL})=>{
  const {rooms}=await(await request.get('/api/rooms')).json();
  const roomId=rooms.find((r:any)=>r.name==='Reception').id;
  const clients:WebSocket[]=[];
  const guest=async(name:string)=>{
    const socket=new WebSocket(baseURL!.replace(/^http/,'ws')+'/ws');clients.push(socket);
    const events:any[]=[];socket.on('message',raw=>events.push(JSON.parse(raw.toString())));
    await new Promise<void>((resolve,reject)=>{socket.once('open',resolve);socket.once('error',reject);});
    const send=(value:object)=>socket.send(JSON.stringify(value));
    const wait=async(predicate:(v:any)=>boolean)=>{await expect.poll(()=>events.find(predicate)).toBeTruthy();return events.find(predicate);};
    send({type:'join',roomId,name,avatarId:'3d-tre',outfit:{upper:'3d-simon',shoes:'3d-paul'}});
    const joined=await wait(v=>v.type==='joined');return{events,send,wait,id:joined.self.id};
  };
  try{
    const a=await guest('Avatar A'),b=await guest('Avatar B');
    await a.wait(v=>v.type==='presence'&&v.players.some((p:any)=>p.id===b.id&&p.outfit.upper==='3d-simon'));
    b.send({type:'emote',gesture:'common_a_wave'});
    const motion=await a.wait(v=>v.type==='presence'&&v.players.some((p:any)=>p.id===b.id&&p.gesture==='common_a_wave'));
    const state=motion.players.find((p:any)=>p.id===b.id);
    expect(state.gestureStarted).toBeGreaterThan(Date.now()-10000);expect(state.gestureUntil).toBeGreaterThan(state.gestureStarted);
    for(const outfit of [{upper:'https://invalid/model.glb'},{head:'3d-julie'},{__bad:'3d-paul'},['3d-tre'],null]) b.send({type:'join',roomId,name:'INVALID',avatarId:'3d-tre',outfit});
    await expect.poll(()=>b.events.filter(v=>v.type==='error').length).toBe(5);
    expect(b.events.filter(v=>v.type==='joined')).toHaveLength(1);
    b.send({type:'emote',gesture:'arbitrary-remote-animation'});
    await expect.poll(()=>b.events.filter(v=>v.type==='error').length).toBe(6);
    b.send({type:'emote',gesture:null});
    await expect.poll(()=>a.events.filter(v=>v.type==='presence').at(-1)?.players.find((p:any)=>p.id===b.id)?.gesture).toBeNull();
    b.send({type:'join',roomId,name:'Avatar B',avatarId:'3d-tre',outfit:{lower:'3d-paul'}});
    await a.wait(v=>v.type==='presence'&&v.players.some((p:any)=>p.id===b.id&&p.outfit.lower==='3d-paul'&&!p.outfit.upper));
  }finally{await Promise.all(clients.map(socket=>new Promise<void>(resolve=>{socket.once('close',resolve);socket.close();})));}
});
