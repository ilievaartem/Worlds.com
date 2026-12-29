import {useSyncExternalStore} from 'react';
import {messages} from './messages';
import {saved,saveStored} from './storage';

export const languages=[
  ['uk','Українська'],['en','English'],['pl','Polski'],['es','Español'],
  ['fr','Français'],['pt-BR','Português (Brasil)'],['zh-CN','简体中文'],['hi','हिन्दी'],
] as const;
const key='worlds-language';
const valid=(value:string)=>languages.some(([code])=>code===value);
const defaultLanguage='en';
const initial=saved<string>(key,defaultLanguage);
let selected=valid(initial)?initial:defaultLanguage;
const listeners=new Set<()=>void>();
function subscribe(update:()=>void){
  listeners.add(update);
  return ()=>{listeners.delete(update)};
}
const lookup=new Map(messages.map(row=>[row[0],row]));
const translators=languages.map((_,i)=>(label:string)=>lookup.get(label)?.[i]??label);
export const currentLanguage=()=>selected;
function useLanguage(){
  return useSyncExternalStore(subscribe,()=>selected,()=>defaultLanguage);
}
export function useText(){
  const language=useLanguage();
  return translators[languages.findIndex(([code])=>code===language)];
}
export function LanguageSelect({place}:{place:'launcher'|'settings'|'pause'}){
  const language=useLanguage();
  const t=useText();
  return <label className="game-language">
    <span>◎ {t('Мова')}</span>
    <select data-testid={'language-'+place} value={language} onChange={event=>{
      const value=event.currentTarget.value;
      if(!valid(value))return;
      selected=value;
      saveStored(key,value);
      listeners.forEach(update=>update());
    }}>
      {languages.map(([code,name])=><option lang={code} key={code} value={code}>{name}</option>)}
    </select>
  </label>;
}
