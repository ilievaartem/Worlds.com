import {randomBytes,scrypt as derive,timingSafeEqual,createHash} from 'node:crypto';
import {promisify} from 'node:util';
import {AccountRepository,publicUser} from './repository.js';
import {validWorld} from '../../src/studioModel.js';
const scrypt=promisify(derive);
export class HttpError extends Error {constructor(public status:number,message:string){super(message);}}
export class AccountService {
 async studio(user:{id:string;role:string},method:string,input:{version:number;document:unknown}){
  if(!['ADMIN','CREATOR'].includes(user.role))throw new HttpError(403,'Потрібні права автора');
  if(method==='GET')return await this.repo.draft(user.id)??{version:0};
  if(!Number.isSafeInteger(input.version)||input.version<0||!validWorld(input.document))throw new HttpError(400,'Некоректний проєкт');
  if(!await this.repo.saveDraft(user.id,input.version,input.document))throw new HttpError(409,'Чернетку змінено. Експортуйте копію та відкрийте редактор знову.');
  return {version:input.version+1};
 }
 async moderate(user:{id:string;role:string},method:string,input:{action:string;username:string;reason:string},revoke:(id:string)=>void){
  const staff=['ADMIN','MODERATOR'].includes(user.role);
  if(!staff&&(method==='GET'||input.action!=='report'))throw new HttpError(403,'Недостатньо прав');
  if(method==='GET')return this.repo.events();
  const {action,reason,username}=input;
  if(!['mute','unmute','kick','report'].includes(action)||typeof username!=='string'||typeof reason!=='string'||!reason.trim()||reason.length>300)
    throw new HttpError(400,'Вкажіть користувача й причину');
  const target=await this.repo.users.findUnique({where:{username:username.trim().toLowerCase()}});
  if(!target||target.id===user.id)throw new HttpError(400,'Перевірте логін');
  if(action!=='report'&&['ADMIN','MODERATOR'].includes(target.role))throw new HttpError(403,'Захищена роль');
  await this.repo.moderation(user.id,target.id,action,reason.trim());
  if(action!=='report')revoke(target.id);
  return {ok:true};
 }
 constructor(public repo=new AccountRepository()){}
 async checkpoint(user:{id:string;role:string},method:string,input:Record<string,unknown>,rooms:{id:number;worldId?:string;name:string}[]){
   const read=method==='GET';
   if(!read&&input.ownerId!==user.id)throw new HttpError(403,'Акаунт змінився');
   const source=read?await this.repo.checkpoint(user.id):input;
   if(!source)return null;
   const found=rooms.find(r=>(r.worldId??'')===source.world&&r.name===source.room);
   if(!found){
     if(read)return null;
     throw new HttpError(400,'Кімнати немає в каталозі');
   }
   if(!await this.canEnter(user,found.id)){
     if(read)return null;
     throw new HttpError(403,'Кімната недоступна');
   }
   const {x,y,z,yaw,pitch}=source;
   const valid=(n:unknown,max:number):n is number=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=max;
   if(!valid(x,1e6)||!valid(y,1e6)||!valid(z,1e6)||!valid(pitch,1.4)||!valid(yaw,Math.PI*2)){
     throw new HttpError(400,'Некоректна позиція');
   }
   const pose={world:found.worldId??'',room:found.name,x,y,z,yaw,pitch};
   if(!read)await this.repo.saveCheckpoint(user.id,pose);
   return {...pose,ownerId:user.id};
 }
 hash(token:string){return createHash('sha256').update(token).digest('hex');}
 async current(cookie='') {
  const raw=cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith('worlds_session='))?.slice(15);
  if(!raw||!/^[a-f0-9]{64}$/.test(raw))return null;
  const session=await this.repo.sessions.findUnique({where:{token:this.hash(raw)},include:{user:true}});
  return session&&session.expires>new Date()?session:null;
 }
 require(session:any){if(!session)throw new HttpError(401,'Увійдіть до акаунта');return session.user;}
 async me(session:any){return session?this.repo.users.findUnique({where:{id:session.userId},select:publicUser}):null;}
 async logout(session:any){if(session)await this.repo.sessions.deleteMany({where:{token:session.token}});}
 async auth(action:string,input:any) {
  const username=String(input.username??'').trim().toLowerCase();
  const password=input.password;
  if(!/^[a-z0-9_]{3,24}$/.test(username)||typeof password!=='string'||password.length<10||password.length>128)
   throw new HttpError(400,'Логін: 3–24 латинські літери, цифри або _. Пароль: 10–128 символів.');
  let user=await this.repo.users.findUnique({where:{username}});
  if(action==='register'){
   const salt=randomBytes(16).toString('hex');
   const hash=(await scrypt(password,salt,64) as Buffer).toString('hex');
   try{user=await this.repo.users.create({data:{username,name:username,password:salt+':'+hash}});}
   catch(e:any){if(e.code==='P2002')throw new HttpError(409,'Логін уже зайнятий');throw e;}
  }else{
   const [salt,expected]=(user?.password??('0'.repeat(32)+':'+'0'.repeat(128))).split(':');
   const actual=await scrypt(password,salt,64) as Buffer;
   if(!user||!timingSafeEqual(actual,Buffer.from(expected,'hex')))throw new HttpError(401,'Неправильний логін або пароль');
  }
  const token=randomBytes(32).toString('hex');
  await this.repo.sessions.create({data:{token:this.hash(token),userId:user!.id,expires:new Date(Date.now()+7*86400000)}});
  return {token,user:await this.repo.users.findUnique({where:{id:user!.id},select:publicUser})};
 }
 async profile(user:any,input:any,world:any){
  const name=typeof input.name==='string'?input.name.trim():'';
  if(!name||name.length>24||/[\x00-\x1f\x7f]/.test(name))throw new HttpError(400,'Ім’я: 1–24 символи');
  if(!world.avatars.has(input.avatarId))throw new HttpError(400,'Невідомий аватар');
  let outfit;
  try { outfit=world.outfit(input.avatarId,input.outfit); }
  catch { throw new HttpError(400,'Несумісне вбрання'); }
  return this.repo.users.update({where:{id:user.id},data:{name,avatarId:input.avatarId,outfit,bio:String(input.bio??user.bio).slice(0,1000)},select:publicUser});
 }
 async social(user:any,method:string,path:string,input:any){
  if(path==='/friends'){
   if(method==='GET')return this.repo.friends.findMany({where:{OR:[{senderId:user.id},{recipientId:user.id}]},include:{sender:{select:publicUser},recipient:{select:publicUser}},orderBy:{createdAt:'desc'},take:200});
   const other=await this.repo.users.findUnique({where:{username:String(input.username??'').toLowerCase()}});
   if(!other||other.id===user.id)throw new HttpError(400,'Оберіть іншого користувача');
   const created=await this.repo.requestFriend(user.id,other.id);
   if(!created)throw new HttpError(409,'Запит або дружба вже існує');
   return created;
  }
  if(path.startsWith('/friends/')){
   const id=path.slice(9),friend=await this.repo.friends.findUnique({where:{id}});
   if(!friend||![friend.senderId,friend.recipientId].includes(user.id))throw new HttpError(404,'Запит не знайдено');
   if(method==='DELETE')return this.repo.friends.delete({where:{id}});
   if(friend.recipientId!==user.id)throw new HttpError(403,'Підтвердити може лише одержувач');
   return this.repo.friends.update({where:{id},data:{accepted:true}});
  }
  if(path==='/mail'){
   if(method==='GET')return this.repo.mail.findMany({where:{OR:[{senderId:user.id},{recipientId:user.id}]},include:{sender:{select:publicUser},recipient:{select:publicUser}},orderBy:{createdAt:'desc'},take:100});
   const recipient=await this.repo.users.findUnique({where:{username:String(input.username??'').toLowerCase()}});
   const subject=String(input.subject??'').trim(),body=String(input.body??'').trim();
   if(!recipient||recipient.id===user.id||!subject||subject.length>120||!body||body.length>5000)throw new HttpError(400,'Перевірте одержувача, тему (до 120) і текст (до 5000)');
   const friend=await this.repo.friends.findFirst({where:{accepted:true,OR:[{senderId:user.id,recipientId:recipient.id},{senderId:recipient.id,recipientId:user.id}]}});
   if(!friend)throw new HttpError(403,'Надсилати листи можна підтвердженим друзям');
   return this.repo.mail.create({data:{senderId:user.id,recipientId:recipient.id,subject,body}});
  }
  if(path.startsWith('/mail/')){
   const id=path.slice(6),mail=await this.repo.mail.findUnique({where:{id}});
   if(!mail||mail.recipientId!==user.id)throw new HttpError(404,'Лист не знайдено');
   return this.repo.mail.update({where:{id},data:{readAt:new Date()}});
  }
  throw new HttpError(404,'Не знайдено');
 }
 async onlineFriends(user:{id:string;role:string},sessions:Iterable<{accountId?:string;roomId:number;name:string}>){
  const live=Array.from(sessions).filter(s=>s.accountId && s.accountId!==user.id);
  if(!live.length)return [];
  const ids=live.map(s=>s.accountId!);
  const links=await this.repo.friends.findMany({where:{accepted:true,OR:[
   {senderId:user.id,recipientId:{in:ids}},{recipientId:user.id,senderId:{in:ids}}
  ]},select:{senderId:true,recipientId:true}});
  const accepted=new Set(links.map(f=>f.senderId===user.id?f.recipientId:f.senderId));
  const friends=live.filter(s=>accepted.has(s.accountId!));
  if(!friends.length)return [];
  const hidden=user.role==='ADMIN'?[]:await this.repo.rooms.findMany({
   where:{roomId:{in:friends.map(s=>String(s.roomId))},grants:{none:{userId:user.id}}},select:{roomId:true}
  });
  const denied=new Set(hidden.map(r=>r.roomId));
  const result=new Map<string,{name:string;roomId:number}>();
  for(const s of friends)if(!denied.has(String(s.roomId)))result.set(s.name,{name:s.name,roomId:s.roomId});
  return [...result.values()];
 }
 async canEnter(user:any,roomId:number){
  const room=await this.repo.rooms.findUnique({where:{roomId:String(roomId)}});
  return !room||user?.role==='ADMIN'||!!(user&&await this.repo.grants.findUnique({where:{roomId_userId:{roomId:String(roomId),userId:user.id}}}));
 }
 async access(user:any,input:any){
  if(user.role!=='ADMIN')throw new HttpError(403,'Потрібні права адміністратора');
  const roomId=String(input.roomId);
  if(input.private===false){await this.repo.rooms.deleteMany({where:{roomId}});return {ok:true};}
  if(input.username!==undefined || input.allow!==undefined){
   if(typeof input.username!=='string'||!input.username.trim()||typeof input.allow!=='boolean')throw new HttpError(400,'Вкажіть логін і дозвіл');
   const other=await this.repo.users.findUnique({where:{username:input.username.trim().toLowerCase()}});
   if(!other)throw new HttpError(404,'Акаунт не знайдено');
   if(input.allow===false)await this.repo.grants.deleteMany({where:{roomId,userId:other.id}});
   else await this.repo.grantRoom(roomId,other.id);
  } else await this.repo.rooms.upsert({where:{roomId},create:{roomId},update:{}});
  return {ok:true};
 }
}
