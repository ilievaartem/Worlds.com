import {useText} from './Language';
import {useRef,useState} from 'react';
import type {WorldData} from './types';
import type {RoomDirectory} from './useRoomConnection';
import {saved,saveStored} from './storage';

// Curated shortcuts, not a reconstruction of archived portal edges.
const hubs=['GroundZero/groundzero.world','WorldsChat/hub22.world','AvatarGallery/avatar.world',
 'Meteor/meteor.world','AnimalHouse/AnimalHouse.world','AnimalHouse/AHclub.world'];

export function UniverseMap({data,current,directory,visit,back,modern}:{
 data:WorldData;current?:string;directory:RoomDirectory|null;visit:(id:string)=>void;back?:()=>void;modern:boolean
}){
  const t=useText();
 const worlds=data.worlds??[];
 const counts=new Map(directory?.worlds.map(w=>[w.id,w.online]));
 const [query,search]=useState('');
 const [selected,select]=useState(current);
 const [favorites,save]=useState(()=>saved<string[]>('worlds-starred',[]));
 const [zoom,scale]=useState(1);
 const [offset,pan]=useState({x:0,y:0});
 const drag=useRef<{x:number;y:number}|undefined>(undefined);
 const world=worlds.find(w=>w.id===selected);
 const star=!!selected&&favorites.includes(selected);
 const results=worlds.filter(w=>(w.name+' '+w.id).toLowerCase().includes(query.trim().toLowerCase()))
   .sort((a,b)=>Number(favorites.includes(b.id))-Number(favorites.includes(a.id)));
 const nodes=[...new Set([current,...hubs])].map(id=>worlds.find(w=>w.id===id)).filter(w=>!!w);
 return <>
  {modern?<div className="atlas" data-testid="atlas"
    onPointerDown={e=>{if(e.target instanceof HTMLElement&&e.target.closest('button'))return;
      drag.current={x:e.clientX-offset.x,y:e.clientY-offset.y};e.currentTarget.setPointerCapture(e.pointerId)}}
    onLostPointerCapture={()=>drag.current=undefined}
    onPointerMove={e=>{if(drag.current)pan({x:e.clientX-drag.current.x,y:e.clientY-drag.current.y})}}>
    <div style={{transform:'translate('+offset.x+'px,'+offset.y+'px) scale('+zoom+')'}}>
    {nodes.map((w,i)=>{
      const angle=(i-1)*Math.PI*2/(nodes.length-1)-Math.PI/2;
      return <button key={w.id} data-testid={'hub-'+w.id} aria-pressed={selected===w.id}
       style={{left:(i?50+31*Math.cos(angle):50)+'%',top:(i?50+35*Math.sin(angle):50)+'%'}}
       onClick={()=>select(w.id)}>{w.name}<small>{current===w.id?'Ви тут · ':''}{counts.get(w.id)??'—'} онлайн</small></button>
    })}
    </div>
    <aside><button data-testid="atlas-minus" onClick={()=>scale(Math.max(.7,zoom-.2))}>−</button>
    <button data-testid="atlas-center" onClick={()=>{scale(1);pan({x:0,y:0})}}>{t('Центр')}</button>
    <button data-testid="atlas-plus" onClick={()=>scale(Math.min(2.4,zoom+.2))}>+</button></aside>
  </div>:<div className="original-map-crop"><img className="original-map" src="/imported/ui/groundzero-map.gif" alt="Карта WorldsPlayer"/></div>}
  {back&&<button data-testid="atlas-back" onClick={back}>← {t('Попередня кімната')}</button>}
  {world&&<section className="atlas-choice"><strong>{world.name}</strong> · {world.defaultRoom} · {world.rooms.length} кімнат
    <small>{world.id}</small>
    <button data-testid="atlas-star" aria-pressed={star} onClick={()=>{
      const next=star?favorites.filter(id=>id!==world.id):[world.id,...favorites].slice(0,100);
      save(next);saveStored('worlds-starred',next);
    }}>{star?'★ '+t('З обраного'):'☆ '+t('В обране')}</button>
    <button data-testid="atlas-go" onClick={()=>visit(world.id)}>{t('Перейти до')} {world.name}</button>
  </section>}
  <label>{t('Пошук світу')}<input type="search" data-testid="atlas-search" value={query} onChange={e=>search(e.target.value)}/></label>
  <div className="destination-list">{results.map(w=><button key={w.id} data-testid={'map-world-'+w.id}
    aria-pressed={selected===w.id} onClick={e=>{if(!modern)return visit(w.id);select(w.id);e.currentTarget.closest('dialog')?.querySelector('.atlas-choice')?.scrollIntoView({block:'center'})}}>
    {favorites.includes(w.id)?'★ ':''}{w.name}<span>{counts.get(w.id)??'—'} онлайн · {w.id}</span></button>)}</div>
 </>;
}
