import {PrismaClient} from '@prisma/client';
export const db = new PrismaClient();
export const publicUser = {id:true,username:true,name:true,avatarId:true,outfit:true,bio:true,role:true} as const;
export class AccountRepository {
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
