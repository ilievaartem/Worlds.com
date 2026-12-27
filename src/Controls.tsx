import {useState} from 'react';
import {saved,saveStored} from './storage';

const names={KeyW:'Уперед',KeyS:'Назад',KeyA:'Ліворуч',KeyD:'Праворуч',KeyE:'Взаємодія',Space:'Стрибок',ShiftLeft:'Біг',KeyC:'Камера',KeyI:'Персонаж',KeyF:'Друзі',KeyM:'Карта',KeyG:'Жести',KeyH:'Інтерфейс'};
const actions=Object.keys(names) as (keyof typeof names)[];
const allowed=/^(Key[A-PR-UW-Z]|Digit[0-9]|Space|ShiftLeft)$/;
const defaults=()=>Object.fromEntries(actions.map(key=>[key,[key,'']])) as Record<string,string[]>;
export function bindings(){
 const result=defaults();
 try{
  const input=JSON.parse(saved('worlds-input','{}'));
  const used=new Set<string>();
  for(const action of actions){
   const keys=input[action];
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
export function Controls({keys,apply}:{keys:Bindings;apply:(value:Bindings)=>void}){
 const [draft,set]=useState(keys),[warning,show]=useState('');
 return <details>
  <summary data-testid="controls-open">Клавіші Expedition</summary>
  <p>Оберіть поле й натисніть клавішу. Delete стирає додаткову прив’язку. Q та V зарезервовані.</p>
  {actions.map(action=><div key={action} className="key-pair">{names[action]}
    {draft[action].map((code,i)=><input key={i} data-testid={'bind-'+action+i} aria-label={names[action]+' '+(i+1)} value={code.replace(/^Key/,'')||'—'} readOnly onKeyDown={e=>{
      if(e.code==='Tab'||e.code==='Escape')return;
      e.preventDefault();
      const next=i&&e.code==='Delete'?'':e.code;
      if(next&&!allowed.test(next)){show('Клавішу зарезервовано');return}
      if(next&&code!==next&&Object.values(draft).flat().includes(next)){show('Ця клавіша вже зайнята');return}
      show('');set({...draft,[action]:draft[action].map((v,n)=>n===i?next:v)});
    }}/>)}
  </div>)}
  <p role="status">{warning}</p>
  <button data-testid="bindings-save" onClick={()=>{apply(draft);saveStored('worlds-input',JSON.stringify(draft));show('Застосовано')}}>Застосувати</button>
  <button data-testid="bindings-cancel" onClick={()=>{set(keys);show('')}}>Скасувати</button>
  <button data-testid="bindings-reset" onClick={()=>{set(defaults());show('')}}>Типові клавіші</button>
 </details>
}
