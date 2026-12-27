import {db} from './repository.js';
const username=process.argv[2]?.toLowerCase();
if(!username||!/^[a-z0-9_]{3,24}$/.test(username))throw Error('Usage: npm run account:admin -- existing_username');
const role=process.argv[3]??'ADMIN';
if(!['USER','ADMIN','CREATOR','MODERATOR'].includes(role))throw Error('Unknown role');
try{
 await db.user.update({where:{username},data:{role}});
 console.log(`@${username} · ${role}`);
}finally{await db.$disconnect();}
