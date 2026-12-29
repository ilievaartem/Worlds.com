import {useText} from './Language';
import {useState} from 'react';
import {AvatarPreview} from './AvatarPreview';
import {saved,saveStored} from './storage';
import type {WorldData,AvatarOutfit} from './types';

const basic={dance:'Танець',wave:'Привітання',bow:'Уклін'};
const dances={dancex2:'Фристайл',qdance7:'Перемога',common_a_funky2:'Фанк',common_a_macarena3:'Макарена',
 robot_windmill:'Брейкданс',common_a_spin2:'Оберт',waltza_0:'Вальс',ymca:'YMCA'};
const actions={cheer:'Підбадьорити',common_a_yes:'Кивнути',common_a_no3:'Заперечити',bupoint:'Вказати',sit:'Сісти',snooze:'Дрімати'};

export function MotionPicker({data,profile,modern,play}:{
 data:WorldData;profile:{avatarId:string;outfit?:AvatarOutfit};modern:boolean;play:(id:string)=>void
}){
  const t=useText();
 const [query,search]=useState('');
 const [tab,change]=useState('all');
 const [hot,highlight]=useState('dance');
 const [stars,setStars]=useState(()=>saved<string[]>('worlds-emote-stars',[]));
 const [recent,setRecent]=useState(()=>saved<string[]>('worlds-emote-recent',[]));
 const skeletal=data.avatars?.some(a=>a.id===profile.avatarId&&a.kind==='skeletal');
 const entries=Object.entries(skeletal?{...basic,...dances,...actions}:basic).map(([id,title])=>[id,t(title)] as const);
 const list=entries.filter(([id,title])=>{
   if(!Object.hasOwn(basic,id)&&!data.avatarAnimations?.some(clip=>clip.id===id))return false;
   if(!(id+' '+title).toLowerCase().includes(query.toLowerCase().trim()))return false;
   if(tab==='favorites')return stars.includes(id);
   if(tab==='recent')return recent.includes(id);
   const dancing=id==='dance'||Object.hasOwn(dances,id);
   return tab==='all'||(tab==='dance'?dancing:!dancing);
 });
 if(tab==='recent')list.sort(([a],[b])=>recent.indexOf(a)-recent.indexOf(b));
 const wheel=modern&&list.length>=3&&!query;
 const count=Math.min(8,list.length);
 const focus=list.find(([id])=>id===hot)??list[0];
 function run(id:string){
   const next=[id,...recent.filter(item=>item!==id)].slice(0,8);
   setRecent(next);saveStored('worlds-emote-recent',next);play(id);
 }
 const buttons=list.map(([id,title],i)=>{
    const a=2*Math.PI*i/count;
    return <button key={id} data-testid={'step-'+id} onMouseEnter={()=>highlight(id)} onFocus={()=>highlight(id)}
     style={wheel&&i<count?{left:(50+36*Math.sin(a))+'%',top:(50-42*Math.cos(a))+'%'}:undefined}
     onClick={()=>run(id)}>{stars.includes(id)?'★ ':''}{title}</button>;
 });
 return <>
  <label>{t('Пошук рухів')}<input type="search" data-testid="motion-search" value={query} onChange={e=>search(e.target.value)}/></label>
  <label>{t('Колекція')}<select data-testid="motion-collection" value={tab} onChange={e=>change(e.target.value)}>
   <option value="all">{t('Усі')}</option><option value="dance">{t('Танці')}</option><option value="gestures">{t('Жести')}</option>
   <option value="favorites">{t('Обрані')}</option><option value="recent">{t('Нещодавні')}</option>
  </select></label>
  {wheel&&<div className="motion-wheel">
    {skeletal&&focus&&<AvatarPreview modern data={data} avatarId={profile.avatarId} outfit={profile.outfit??{}} animation={focus[0]}/>}
    {buttons.slice(0,count)}
  </div>}
  {focus?<button className="motion-star" data-testid="motion-star" aria-pressed={stars.includes(focus[0])} onClick={()=>{
     const id=focus[0],next=stars.includes(id)?stars.filter(s=>s!==id):[...stars,id];
     setStars(next);saveStored('worlds-emote-stars',next);
  }}>{stars.includes(focus[0])?'★':'☆'} {focus[1]}</button>:<p>{t('Рухів не знайдено.')}</p>}
  {buttons.slice(wheel?count:0)}
 </>;
}
