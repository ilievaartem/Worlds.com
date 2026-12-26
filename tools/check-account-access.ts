import assert from 'node:assert/strict';
import {PrismaClient} from '@prisma/client';
import WebSocket from 'ws';
import {randomBytes} from 'node:crypto';
const db=new PrismaClient(),base='http://127.0.0.1:5174',ids:string[]=[];
let roomId:number|undefined;
async function call(path:string,method='GET',data?:unknown,cookie=''){
 const response=await fetch(base+'/api/account'+path,{method,headers:{'Content-Type':'application/json',Cookie:cookie},body:method==='GET'?undefined:JSON.stringify(data??{})});
 return {status:response.status,body:await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]??''};
}
try{
 const suffix=randomBytes(6).toString('hex'),password=randomBytes(20).toString('hex');
 const admin=await call('/register','POST',{username:'admin_'+suffix,password}),member=await call('/register','POST',{username:'member_'+suffix,password});
 assert.equal(admin.status,200);assert.equal(member.status,200);ids.push(admin.body.id,member.body.id);
 await db.user.update({where:{id:admin.body.id},data:{role:'ADMIN'}});
 const occupied=new Set((await db.privateRoom.findMany()).map(r=>r.roomId));
 const rooms=await(await fetch(base+'/api/rooms')).json() as any;
 roomId=rooms.rooms.findLast((r:any)=>!occupied.has(String(r.id))).id;
 assert.equal((await call('/access','POST',{roomId,private:true},member.cookie)).status,403);
 assert.equal((await call('/access','POST',{roomId,username:'missing_'+suffix,allow:true},admin.cookie)).status,404);
 assert.equal((await call('/room-access?roomId='+roomId)).body.allowed,true);
 assert.equal((await call('/access','POST',{roomId,private:true},admin.cookie)).status,200);
 assert.equal((await call('/room-access?roomId='+roomId)).body.allowed,false);
 assert.equal((await call('/room-access?roomId='+roomId,'GET',undefined,member.cookie)).body.allowed,false);
 async function join(cookie:string){return new Promise<any>((resolve,reject)=>{
  const ws=new WebSocket('ws://127.0.0.1:5174/ws',{headers:{Cookie:cookie}});
  const timeout=setTimeout(()=>{ws.terminate();reject(Error('WebSocket timeout'));},5000);
  ws.on('open',()=>ws.send(JSON.stringify({type:'join',roomId,name:'Spoofed',avatarId:'penguin'})));
  ws.on('message',raw=>{const message=JSON.parse(String(raw));if(['error','joined'].includes(message.type)){clearTimeout(timeout);ws.close();resolve(message);}});ws.on('error',reject);
 });}
 assert.equal((await join('')).type,'error');
 assert.equal((await call('/access','POST',{roomId,username:member.body.username,allow:true},admin.cookie)).status,200);
 assert.equal((await join(member.cookie)).self.name,'@'+member.body.username);
 assert.equal((await call('/room-access?roomId='+roomId,'GET',undefined,member.cookie)).body.allowed,true);
 assert.equal((await call('/access','POST',{roomId,username:member.body.username,allow:false},admin.cookie)).status,200);
 assert.equal((await join(member.cookie)).type,'error');
 console.log('Real PostgreSQL + HTTP + WebSocket: administrator grants, guest denial, member access and revocation passed');
}finally{
 if(roomId!==undefined)await db.privateRoom.deleteMany({where:{roomId:String(roomId)}});
 await db.user.deleteMany({where:{id:{in:ids}}});await db.$disconnect();
}
