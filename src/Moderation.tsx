import {useState} from 'react';
import {accountApi} from './AccountPanel';
type Event={id:string;action:string;actor:string;target:string;reason:string;at:string};

export function Moderation({role}:{role:string}){
 const staff=role==='ADMIN'||role==='MODERATOR';
 const [username,target]=useState(''),[reason,describe]=useState(''),[notice,notify]=useState('');
 const [events,setEvents]=useState<Event[]>([]);
 const [busy,setBusy]=useState(false);
 async function perform(action:string){
  if(action!=='report'&&action!=='log'&&!confirm('Застосувати дію до @'+username+'?'))return;
  setBusy(true);
  try{
   if(action!=='log'){
    await accountApi('/moderation','POST',{username,action,reason});
    notify('Дію записано');describe('');
   }
   if(staff)setEvents(await accountApi('/moderation'));
  }catch(e){notify((e as Error).message)}
  finally{setBusy(false)}
 }
 return <details>
  <summary data-testid="staff-open">{staff?'Модерація · журнал дій':'Поскаржитися на гравця'}</summary>
  <label>Логін без @<input data-testid="staff-user" value={username} maxLength={24} onChange={e=>target(e.target.value)}/></label>
  <label>Причина<textarea data-testid="staff-reason" value={reason} maxLength={300} onChange={e=>describe(e.target.value)}/></label>
  {Object.entries({report:'Надіслати скаргу',mute:'Заборонити чат',unmute:'Дозволити чат',kick:'Завершити сеанси',log:'Показати журнал'})
    .filter(([a])=>staff||a==='report').map(([a,label])=><button key={a} data-testid={'staff-'+a} disabled={busy} onClick={()=>void perform(a)}>{label}</button>)}
  <p role="status">{notice}</p>
  {events.map(e=><article key={e.id}>{new Date(e.at).toLocaleString('uk')} · @{e.actor} → @{e.target} · {e.action}<p>{e.reason}</p></article>)}
 </details>
}
