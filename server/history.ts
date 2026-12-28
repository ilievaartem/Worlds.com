import {db} from './accounts/repository.js';
import type {Prisma} from '@prisma/client';

export async function history(room:string){
  const rows=await db.roomPost.findMany({where:{room},orderBy:[{at:'desc'},{id:'desc'}],take:50});
  return rows.reverse().map(row=>row.payload);
}

export async function appendPost(room:string,message:Prisma.InputJsonObject & {id:string}){
  if(message.to)throw new Error('Private message');
  await db.$transaction(async tx=>{
    // Serialize the insert and trim for a single channel across server instances.
    // The transaction-scoped lock is released on either commit or rollback.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${room}::text, 0))`;
    await tx.roomPost.create({data:{room,id:message.id,payload:message}});
    const expired=await tx.roomPost.findMany({where:{room},orderBy:[{at:'desc'},{id:'desc'}],skip:50,select:{id:true}});
    if(expired.length)await tx.roomPost.deleteMany({where:{id:{in:expired.map(r=>r.id)}}});
  });
}
