import type {IncomingMessage,ServerResponse} from 'node:http';
import {AccountService,HttpError} from './service.js';
import {allowedOrigin} from './origin.js';
const attempts=new Map<string,{count:number;until:number}>();
export function accountController(accounts:AccountService,world:any,revoke:(id:string)=>void){
 return async(req:IncomingMessage,res:ServerResponse)=>{
  const url=new URL(req.url!,'http://local'),path=url.pathname.slice('/api/account'.length),method=req.method!;
  res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store');
  try{
   const allowed:Record<string,string[]>={'/register':['POST'],'/login':['POST'],'/logout':['POST'],'/me':['GET','PATCH'],'/friends':['GET','POST'],'/mail':['GET','POST'],'/access':['POST'],'/room-access':['GET']};
   allowed['/online-friends']=['GET'];
   allowed['/moderation']=['GET','POST'];
   allowed['/studio']=['GET','POST'];
   allowed['/checkpoint']=['GET','POST'];
   const methods=allowed[path]??(path.startsWith('/friends/')?['PATCH','DELETE']:path.startsWith('/mail/')?['PATCH']:[]);
   if(!methods.includes(method))throw new HttpError(405,'Метод не дозволений');
   if(method!=='GET'){
    const origin=req.headers.origin;
    if(!allowedOrigin(origin,req.headers.host)||req.headers['sec-fetch-site']==='cross-site')throw new HttpError(403,'Чужий сайт');
    if(!req.headers['content-type']?.startsWith('application/json'))throw new HttpError(415,'Потрібен application/json');
    const key=(req.socket.remoteAddress??'local')+(path==='/login'||path==='/register'?':auth':':write');
    if(attempts.size>10000)for(const [k,v]of attempts)if(v.until<Date.now())attempts.delete(k);
    const rate=attempts.get(key);const current=rate&&rate.until>Date.now()?rate:{count:0,until:Date.now()+60000};
    if(++current.count>(key.endsWith(':auth')?30:120))throw new HttpError(429,'Забагато запитів. Спробуйте за хвилину');attempts.set(key,current);
   }
   req.setEncoding('utf8');
   let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>24000)throw new HttpError(413,'Запит завеликий');}
   let input:any={};try{input=raw?JSON.parse(raw):{};}catch{throw new HttpError(400,'Некоректний JSON');}
   if(!input||typeof input!=='object'||Array.isArray(input))throw new HttpError(400,'Потрібен об’єкт');
   const session=await accounts.current(req.headers.cookie);let body:any;
   const cookie=(value:string,age:number)=>res.setHeader('Set-Cookie',`worlds_session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${process.env.COOKIE_SECURE==='true'?'; Secure':''}`);
   if(path==='/register'||path==='/login'){
    const result=await accounts.auth(path.slice(1),input);cookie(result.token,604800);body=result.user;
   }else if(path==='/logout'){
    await accounts.logout(session);if(session)revoke(session.userId);cookie('',0);body={ok:true};
   }else if(path==='/me'){
    if(method==='GET')body=await accounts.me(session);
    else {body=await accounts.profile(accounts.require(session),input,world);revoke(session!.userId);}
   }else if(path==='/checkpoint'){
    body=await accounts.checkpoint(accounts.require(session),method,input,world.rooms);
   }else if(path==='/studio'){
    body=await accounts.studio(accounts.require(session),method,input);
   }else if(path==='/moderation'){
    body=await accounts.moderate(accounts.require(session),method,input,revoke);
   }else if(path==='/online-friends'){
    body=await accounts.onlineFriends(accounts.require(session),world.store.sessions.values());
   }else if(path==='/room-access'){
    const roomId=Number(url.searchParams.get('roomId'));
    if(!world.rooms.some((r:any)=>r.id===roomId))throw new HttpError(404,'Невідома кімната');
    body={allowed:await accounts.canEnter(session?.user,roomId)};
   }else if(path==='/access'){
    if(!world.rooms.some((r:any)=>String(r.id)===String(input.roomId)))throw new HttpError(400,'Невідома кімната');
    body=await accounts.access(accounts.require(session),input);revoke('room:'+input.roomId);
   }else body=await accounts.social(accounts.require(session),method,path,input);
   res.end(JSON.stringify(body));
  }catch(e:any){res.statusCode=e instanceof HttpError?e.status:500;res.end(JSON.stringify({error:e instanceof HttpError?e.message:'Помилка сервера'}));if(!(e instanceof HttpError))console.error(e);}
 };
}
