import {test, expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {appendPost,history} from '../server/history';
import {db} from '../server/accounts/repository';

test('concurrent room posts keep fifty rows per channel and omit whispers',async()=>{
  test.skip(process.env.WORLDS_TEST_DB!=='local','Requires local PostgreSQL fixture');
  const room='qa-'+randomUUID(), other=room+'-other';
  const post=(channel:string)=>appendPost(channel,{id:randomUUID(),text:randomUUID()});
  try{
    await post(other);
    await expect(appendPost(room,{id:randomUUID(),to:'private'})).rejects.toThrow('Private message');
    await db.roomPost.createMany({data:Array.from({length:50},(_,i)=>({
      id:randomUUID(),room,at:new Date(1000+i),payload:{text:'initial '+i}
    }))});
    await Promise.all(Array.from({length:12},()=>post(room)));
    const messages=await history(room);
    expect(messages).toHaveLength(50);
    expect(await history(other)).toHaveLength(1);
    expect(await db.roomPost.count({where:{room}})).toBe(50);
    expect(messages[0]).toEqual({text:'initial 12'});
  }finally{
    await db.roomPost.deleteMany({where:{room:{in:[room,other]}}});
    await db.$disconnect();
  }
});
