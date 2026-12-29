import {useText} from './Language';
import {Moderation} from './Moderation';
import {useEffect,useRef,useState} from 'react';
import type {AvatarOutfit} from './types';
export type Account={id:string;username:string;name:string;avatarId:string;outfit:AvatarOutfit;bio:string;role:string};
export async function accountApi(path:string,method='GET',data?:unknown){
 const response=await fetch('/api/account'+path,{method,headers:method==='GET'?{}:{'Content-Type':'application/json'},body:method==='GET'?undefined:JSON.stringify(data??{})});
 const result=await response.json();if(!response.ok)throw Error(result.error??'Помилка запиту');return result;
}
export function AccountPanel({open,onClose,onIdentity}:{open:boolean;onClose:()=>void;onIdentity:(user:Account|null)=>void}){
  const t=useText();
 const dialog=useRef<HTMLDialogElement>(null),identity=useRef(onIdentity);identity.current=onIdentity;
 const [user,setUser]=useState<Account|null>(null),[username,setUsername]=useState(''),[password,setPassword]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[friends,setFriends]=useState<any[]>([]),[mail,setMail]=useState<any[]>([]);
 const [target,setTarget]=useState(''),[subject,setSubject]=useState(''),[body,setBody]=useState(''),[bio,setBio]=useState('');
 const [room,setRoom]=useState(''),[allowUser,setAllowUser]=useState('');
 const [friendName,setFriendName]=useState('');
 async function refresh(){setFriends(await accountApi('/friends'));setMail(await accountApi('/mail'));}
 useEffect(()=>{void accountApi('/me').then(value=>{setUser(value);if(value){setBio(value.bio);identity.current(value);}}).catch(e=>setError(e.message));},[]);
 useEffect(()=>{if(open){dialog.current?.showModal();if(user)void refresh().catch(e=>setError(e.message));}else dialog.current?.close();},[open,user?.id]);
 async function run(action:()=>Promise<void>){if(busy)return;setBusy(true);setError('');try{await action();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
 async function auth(mode:string){const value=await accountApi('/'+mode,'POST',{username,password});setPassword('');setUser(value);setBio(value.bio);identity.current(value);}
 return <dialog ref={dialog} data-testid="account-dialog" onCancel={e=>{e.preventDefault();onClose();}}>
  <div className="dialog-title"><h2>{t('Акаунт, друзі та пошта')}</h2><button data-testid="account-close" onClick={onClose}>×</button></div>
  <div className="dialog-body account-panel" aria-busy={busy}>
   {error&&<p role="alert" data-testid="account-error">{error}</p>}
   {!user?<form onSubmit={e=>{e.preventDefault();void run(()=>auth('login'));}}>
    <p>{t('Акаунт зберігає профіль між пристроями. Гості можуть продовжувати огляд світів.')}</p>
    <label>{t('Логін')}<input data-testid="account-username" autoComplete="username" required minLength={3} maxLength={24} value={username} onChange={e=>setUsername(e.target.value)}/></label>
    <label>{t('Пароль')}<input data-testid="account-password" type="password" autoComplete="current-password" required minLength={10} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)}/></label>
    <button data-testid="account-login" disabled={busy}>{t('Увійти')}</button> <button type="button" data-testid="account-register" disabled={busy} onClick={()=>void run(()=>auth('register'))}>{t('Зареєструватися')}</button>
   </form>:<>
    <Moderation key={user.id} role={user.role}/>
    <p data-testid="account-identity">@{user.username} · {user.role==='ADMIN'?'Адміністратор':'Користувач'}</p>
    <p>Вигляд та ім’я зберігайте через меню «Персонаж». У чаті підтверджені акаунти позначені @логіном.</p>
    <label>{t('Про себе')}<textarea data-testid="account-bio" maxLength={1000} value={bio} onChange={e=>setBio(e.target.value)}/></label>
    <button data-testid="account-save-bio" disabled={busy} onClick={()=>void run(async()=>{const current=await accountApi('/me');const value=await accountApi('/me','PATCH',{...current,bio});setUser(value);identity.current(value);})}>{t('Зберегти опис')}</button>
    <button data-testid="account-logout" disabled={busy} onClick={()=>void run(async()=>{await accountApi('/logout','POST');setUser(null);setFriends([]);setMail([]);setBody('');setSubject('');setTarget('');setFriendName('');setRoom('');setAllowUser('');setBio('');identity.current(null);})}>{t('Вийти')}</button>
    <h2>{t('Друзі')}</h2><form onSubmit={e=>{e.preventDefault();void run(async()=>{await accountApi('/friends','POST',{username:friendName.trim()});setFriendName('');await refresh();});}}>
     <label>{t('Логін друга')}<input data-testid="friend-username" value={friendName} onChange={e=>setFriendName(e.target.value)} required/></label><button data-testid="friend-send" disabled={busy}>{t('Надіслати запит')}</button>
    </form>
    <ul data-testid="friend-list">{friends.map(f=><li key={f.id}>{f.senderId===user.id?f.recipient.username:f.sender.username} · {f.accepted?t('Друзі'):f.senderId===user.id?'Запит надіслано':'Вхідний запит'}
     {!f.accepted&&f.recipientId===user.id&&<button data-testid={'friend-accept-'+f.id} disabled={busy} onClick={()=>void run(async()=>{await accountApi('/friends/'+f.id,'PATCH');await refresh();})}>{t('Прийняти')}</button>}
     <button data-testid={'friend-remove-'+f.id} disabled={busy} onClick={()=>void run(async()=>{await accountApi('/friends/'+f.id,'DELETE');await refresh();})}>{f.accepted?t('Видалити'):'Скасувати / відхилити'}</button>
    </li>)}</ul>
    <h2>{t('Внутрішня пошта')}</h2><p>Листи зберігаються для офлайн-друзів. Це пошта Worlds, без надсилання на зовнішню email-адресу.</p>
    <form onSubmit={e=>{e.preventDefault();void run(async()=>{await accountApi('/mail','POST',{username:target,subject,body});setSubject('');setBody('');await refresh();});}}>
     <label>{t('Логін одержувача')}<input data-testid="mail-to" value={target} onChange={e=>setTarget(e.target.value)} required/></label>
     <label>{t('Тема')}<input data-testid="mail-subject" value={subject} onChange={e=>setSubject(e.target.value)} maxLength={120} required/></label>
     <label>{t('Лист')}<textarea data-testid="mail-body" value={body} onChange={e=>setBody(e.target.value)} maxLength={5000} required/></label>
     <button data-testid="mail-send" disabled={busy}>{t('Надіслати лист')}</button>
    </form><button data-testid="social-refresh" disabled={busy} onClick={()=>void run(refresh)}>Оновити друзів і пошту</button>
    <div data-testid="mail-list">{mail.map(m=><article key={m.id}><strong>{m.subject}</strong><p>Від @{m.sender.username} → @{m.recipient.username} · {m.readAt?'Прочитано':'Не прочитано'}</p><p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{m.body}</p>{m.recipientId===user.id&&!m.readAt&&<button data-testid={'mail-read-'+m.id} disabled={busy} onClick={()=>void run(async()=>{await accountApi('/mail/'+m.id,'PATCH');await refresh();})}>Позначити прочитаним</button>}</article>)}</div>
    {user.role==='ADMIN'&&<section><h2>Доступ до кімнат</h2><label>ID кімнати<input data-testid="access-room" value={room} onChange={e=>setRoom(e.target.value)}/></label><label>Логін користувача<input data-testid="access-user" value={allowUser} onChange={e=>setAllowUser(e.target.value)}/></label>{[['Приватна',{}],['Дозволити',{username:allowUser,allow:true}],['Забрати доступ',{username:allowUser,allow:false}],['Публічна',{private:false}]].map(([label,options],i)=><button key={i} data-testid={'access-'+i} disabled={busy} onClick={()=>void run(async()=>{await accountApi('/access','POST',{roomId:room,...options as object});})}>{label as string}</button>)}</section>}
   </>}
  </div>
 </dialog>;
}
