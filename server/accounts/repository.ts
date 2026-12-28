import {PrismaClient} from '@prisma/client';
export const db = new PrismaClient();
export const publicUser = {id:true,username:true,name:true,avatarId:true,outfit:true,bio:true,role:true} as const;
export class AccountRepository {
 checkpoint(ownerId:string){
   return db.playerCheckpoint.findUnique({where:{ownerId}});
 }
 saveCheckpoint(ownerId:string,pose:{world:string;room:string;x:number;y:number;z:number;yaw:number;pitch:number}){
   return db.playerCheckpoint.upsert({where:{ownerId},create:{ownerId,...pose},update:pose});
 }
 async moderation(actor:string,target:string,action:string,reason:string){
   const event=db.staffEvent.create({data:{actor,target,action,reason}});
   if(action==='report')return event;
   await db.$transaction([event,action==='kick'?db.session.deleteMany({where:{userId:target}}):
     db.user.update({where:{id:target},data:{muted:action==='mute'}})]);
 }
 async events(){
   const events=await db.staffEvent.findMany({orderBy:{at:'desc'},take:50});
   const users=await db.user.findMany({where:{id:{in:events.flatMap(e=>[e.actor,e.target])}},select:{id:true,username:true}});
   const names=new Map(users.map(u=>[u.id,u.username]));
   return events.map(e=>({...e,actor:names.get(e.actor),target:names.get(e.target)}));
 }
 draft(ownerId:string){return db.studioDraft.findUnique({where:{ownerId}});}
 async saveDraft(ownerId:string,version:number,document:import('../../src/studioModel.js').StudioWorld){
   if(version===0)return (await db.studioDraft.createMany({data:[{ownerId,document}],skipDuplicates:true})).count;
   return (await db.studioDraft.updateMany({where:{ownerId,version},data:{version:{increment:1},document}})).count;
 }
 async grantRoom(roomId:string,userId:string){
  await db.$transaction([
   db.privateRoom.upsert({where:{roomId},create:{roomId},update:{}}),
   db.roomGrant.upsert({where:{roomId_userId:{roomId,userId}},create:{roomId,userId},update:{}})
  ]);
 }
 async requestFriend(senderId:string,recipientId:string){
  for(let retry=0;retry<3;retry++)try{return await db.$transaction(async tx=>{
   const exists=await tx.friendship.findFirst({where:{OR:[{senderId,recipientId},{senderId:recipientId,recipientId:senderId}]}});
   return exists?null:tx.friendship.create({data:{senderId,recipientId}});
  },{isolationLevel:'Serializable'});}catch(e:any){if(e.code==='P2002')return null;if(e.code!=='P2034'||retry===2)throw e;}
  return null;
 }
  users=db.user;
  sessions=db.session;
  friends=db.friendship;
  mail=db.mail;
  rooms=db.privateRoom;
  grants=db.roomGrant;
}
