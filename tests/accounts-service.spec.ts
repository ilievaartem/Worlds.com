import {test,expect} from '@playwright/test';
import {AccountService} from '../server/accounts/service';
test('private rooms deny guests and ungranted accounts; admins and grants permit access',async()=>{
 const repo:any={rooms:{findUnique:async()=>({roomId:'1'})},grants:{findUnique:async({where}:any)=>where.roomId_userId.userId==='allowed'?{}:null}};
 const service=new AccountService(repo);
 expect(await service.canEnter(null,1)).toBe(false);expect(await service.canEnter({id:'denied',role:'USER'},1)).toBe(false);
 expect(await service.canEnter({id:'allowed',role:'USER'},1)).toBe(true);expect(await service.canEnter({id:'admin',role:'ADMIN'},1)).toBe(true);
 await expect(service.access({role:'USER'},{roomId:1})).rejects.toMatchObject({status:403});
});
test('online friends show only accepted contacts in accessible rooms',async()=>{
 const repo:any={friends:{findMany:async()=>[{senderId:'me',recipientId:'a'},{senderId:'b',recipientId:'me'}]},rooms:{findMany:async()=>[{roomId:'2'}]}};
 const service=new AccountService(repo);
 const live=[{accountId:'a',name:'@a',roomId:1},{accountId:'b',name:'@b',roomId:2},{accountId:'other',name:'@other',roomId:1}];
 expect(await service.onlineFriends({id:'me',role:'USER'},live)).toEqual([{name:'@a',roomId:1}]);
});
