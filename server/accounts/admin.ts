import {db} from './repository.js';
const username=process.argv[2]?.toLowerCase();
if(!username||!/^[a-z0-9_]{3,24}$/.test(username))throw Error('Usage: npm run account:admin -- existing_username');
try{await db.user.update({where:{username},data:{role:'ADMIN'}});console.log(`Administrator granted to @${username}`);}finally{await db.$disconnect();}
