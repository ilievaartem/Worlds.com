import {useText} from './Language';
import {useState} from 'react';
import {validOutfit} from './AvatarActor';
import {suits,type Suit} from './ExpeditionSuit';
import {saved,saveStored} from './storage';
import type {WorldData,AvatarOutfit} from './types';

interface Look {name:string;outfit:AvatarOutfit}

export function Outfits({data,account,avatar,outfit,change}:{
 data:WorldData;account:string;avatar:string;outfit:AvatarOutfit;change:(value:AvatarOutfit)=>void
}){
  const t=useText();
 const key='worlds-looks-'+(account||'guest')+'-'+avatar;
 const [looks,setLooks]=useState<Look[]>(()=>{
   try{
     const list:unknown=JSON.parse(saved(key,'[]'));
     if(!Array.isArray(list))return [];
     return list.filter(item=>item&&typeof item.name==='string'&&item.outfit&&typeof item.outfit==='object')
       .slice(0,12).map(item=>({name:item.name.slice(0,24),outfit:validOutfit(data,avatar,item.outfit)}));
   }catch{return []}
 });
 const [label,setLabel]=useState('');
 const [status,setStatus]=useState('');
 const update=(list:Look[])=>{
   if(saveStored(key,JSON.stringify(list))){setLooks(list);setLabel('');setStatus('Збережено в цьому браузері')}
   else setStatus('Локальне сховище недоступне');
 };
 const random=()=>{
   const styles=Object.keys(suits) as Suit[];
   const pick=()=>styles[Math.floor(Math.random()*styles.length)];
   const suit=pick(),accent='#'+suits[pick()].colors[2].toString(16).padStart(6,'0');
   change({...outfit,suit,accent,pack:Math.random()>.5?'none':'trail',boots:pick(),trousers:pick()});
 };
 return <details>
   <summary data-testid="looks-open">{t('Мої комплекти ·')} {looks.length}/12</summary>
   <label>{t('Назва')}<input data-testid="look-name" value={label} maxLength={24} onChange={e=>setLabel(e.target.value)}
    onKeyDown={e=>{if(e.key==='Enter')e.preventDefault()}}/></label>
   <button type="button" data-testid="look-save" disabled={!label.trim()||looks.length>=12||looks.some(l=>l.name===label.trim())}
    onClick={()=>update([...looks,{name:label.trim(),outfit}])}>{t('Запам’ятати комплект')}</button>
   <button type="button" data-testid="look-random" onClick={random}>{t('Випадковий комплект')}</button>
   {looks.map(({name,outfit},i)=><div key={name}>
     <button type="button" data-testid={'look-load-'+i} onClick={()=>change(outfit)}>{name}</button>
     <button type="button" data-testid={'look-remove-'+i} aria-label={'Вилучити '+name} onClick={()=>update(looks.filter(l=>l.name!==name))}>×</button>
   </div>)}
   <small role="status">{status}</small>
 </details>;
}
