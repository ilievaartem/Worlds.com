import {useText} from './Language';
import {useState} from 'react';
import {saved,saveStored} from './storage';

const names={KeyW:'Уперед',KeyS:'Назад',KeyA:'Ліворуч',KeyD:'Праворуч',KeyE:'Взаємодія',Space:'Стрибок',ShiftLeft:'Біг',KeyC:'Камера',KeyI:'Персонаж',KeyF:'Друзі',KeyM:'Карта',KeyG:'Жести',KeyH:'Інтерфейс',KeyZ:'Присісти',KeyB:'Повільний крок'};
const actions=Object.keys(names) as (keyof typeof names)[];
const allowed=/^(Key[A-PR-UW-Z]|Digit[0-9]|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Space|ShiftLeft|Mouse[134])$/;
export const mouseCode=(button:number)=>[1,3,4].includes(button)?'Mouse'+button:'';
export const inputLabel=(code:string)=>code==='Mouse1'?'M3':code==='Mouse3'?'M4':code==='Mouse4'?'M5':code.replace(/^Key/,'');
const defaults=()=>Object.fromEntries(actions.map(key=>[key,[key,'']])) as Record<string,string[]>;
export function bindings(modern=true){
 const result=defaults();
 try{
  const input=JSON.parse(saved(modern?'worlds-input':'worlds-classic-input','{}'));
  const used=new Set<string>();
  for(const action of actions){
   const keys=input[action]??result[action];
   if(!Array.isArray(keys)||keys.length!==2||!keys[0])return defaults();
   for(const key of keys){
    if(key==='')continue;
    if(typeof key!=='string'||!allowed.test(key)||used.has(key))return defaults();
    used.add(key);
   }
   result[action]=keys;
  }
  return result;
 }catch{return defaults()}
}
export type Bindings=ReturnType<typeof bindings>;
export function mapped(keys:Bindings,code:string){
 return actions.find(action=>keys[action].includes(code))??(actions.some(a=>a===code)?'':code);
}
export function Controls({keys,apply,expanded=false,modern=true}:{modern?:boolean;expanded?:boolean;keys:Bindings;apply:(value:Bindings)=>void}){
  const t=useText();
 const [draft,set]=useState(keys),[warning,show]=useState('');
 function assign(action:string,index:number,next:string){
   if(next&&!allowed.test(next)){show(t('Клавішу зарезервовано'));return}
   if(next&&draft[action][index]!==next&&Object.values(draft).flat().includes(next)){show(t('Ця клавіша вже зайнята'));return}
   show('');set({...draft,[action]:draft[action].map((v,n)=>n===index?next:v)});
 }
 function reset(action:string){
   if(actions.some(other=>other!==action&&draft[other].includes(action))){show(t('Ця клавіша вже зайнята'));return}
   show('');set({...draft,[action]:[action,'']});
 }
 return <details open={expanded||undefined}>
  <summary data-testid="controls-open">{t('Клавіші')} {modern?'Expedition':'Classic'}</summary>
  <div className="presets">
    <button data-testid="preset-wasd" onClick={()=>{set(defaults());show(t('Натисніть «Застосувати»'))}}>WASD</button>
    <button data-testid="preset-arrows" onClick={()=>{set({...defaults(),KeyW:['ArrowUp',''],KeyS:['ArrowDown',''],KeyA:['ArrowLeft',''],KeyD:['ArrowRight','']});show(t('Натисніть «Застосувати»'))}}>{t('Стрілки')}</button>
  </div>
  <p>{t('Оберіть поле й натисніть клавішу або клацніть у полі коліщатком (M3) чи бічною кнопкою (M4, M5). Delete стирає додаткову прив’язку. Q та V зарезервовані.')}</p>
  {actions.map(action=><div key={action} className="key-pair">{t(names[action])}
    {draft[action].map((code,i)=><input key={i} data-testid={'bind-'+action+i} aria-label={t(names[action])+' '+(i+1)} value={inputLabel(code)||'—'} readOnly
      onMouseDown={e=>{
        const next=mouseCode(e.button);
        if(next){e.preventDefault();assign(action,i,next)}
      }}
      onMouseUp={e=>{if(mouseCode(e.button))e.preventDefault()}}
      onAuxClick={e=>e.preventDefault()} onKeyDown={e=>{
      if(e.code==='Tab'||e.code==='Escape')return;
      e.preventDefault();
      const next=i&&e.code==='Delete'?'':e.code;
      assign(action,i,next);
    }}/>)}
    <button type="button" aria-label={t('Скинути')+' '+t(names[action])} data-testid={'reset-'+action} onClick={()=>reset(action)}>↺</button>
  </div>)}
  <p role="status">{warning}</p>
  <button data-testid="bindings-save" onClick={()=>{apply(draft);saveStored(modern?'worlds-input':'worlds-classic-input',JSON.stringify(draft));show(t('Застосовано'))}}>{t('Застосувати')}</button>
  <button data-testid="bindings-cancel" onClick={()=>{set(keys);show('')}}>{t('Скасувати')}</button>
  <button data-testid="bindings-reset" onClick={()=>{set(defaults());show('')}}>{t('Типові клавіші')}</button>
 </details>
}
