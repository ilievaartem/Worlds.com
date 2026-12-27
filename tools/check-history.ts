import {randomUUID} from 'node:crypto';
import {writeFile,readFile} from 'node:fs/promises';
import {db} from '../server/accounts/repository.js';
import WebSocket from 'ws';
import assert from 'node:assert/strict';
const output='artifacts/room-history.json';
const before=process.argv.includes('--before');
const token=before?randomUUID():await readFile(output,'utf8');
const {rooms}=await(await fetch('http://127.0.0.1:5174/api/rooms')).json();
const blocked=new Set((await db.privateRoom.findMany()).map(r=>r.roomId));
const room=rooms.find((r:{id:number;online:number})=>!r.online&&!blocked.has(String(r.id))&&r.id>0);
const previous=before?null:await db.roomPost.findUniqueOrThrow({where:{id:token}});
const roomId=previous?JSON.parse(previous.room)[2]:room.id;
const ws=new WebSocket('ws://127.0.0.1:5174/ws');
try{
 await new Promise<void>((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Timeout')),10000);timer.unref();
  ws.on('error',reject);
  ws.on('open',()=>ws.send(JSON.stringify({type:'join',roomId,name:'Persistence QA'})));
  ws.on('message',raw=>{
    const v=JSON.parse(raw.toString());
    if(v.type==='error')reject(Error(v.message));
    if(v.type==='joined'){
      if(!before){
        if(!v.history.some((m:{id:string})=>m.id===token))reject(Error('History lost'));
        resolve();return;
      }
      ws.send(JSON.stringify({type:'chat',roomId,text:token}));
    }
    if(before&&v.type==='chat'&&v.message.text===token)void writeFile(output,v.message.id).then(resolve,reject);
  });
 });
 if(previous){
   assert.equal((previous.payload as {name:string}).name,'Persistence QA');
   await db.roomPost.delete({where:{id:token}});
 }
 console.log(before?'Saved':'Restored and removed fixture');
}finally{ws.close();await db.$disconnect()}
