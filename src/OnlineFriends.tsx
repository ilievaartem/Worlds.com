import {useEffect,useState} from 'react';
import {accountApi} from './AccountPanel';

type Contact={name:string;roomId:number};
type Props={
  accountId:string;
  roomId:number|null;
  refresh:boolean;
  onVisit:(id:number)=>void;
  onWhisper:(name:string)=>void;
  onAccount:()=>void;
};

export function OnlineFriends({accountId,roomId,refresh,onVisit,onWhisper,onAccount}:Props){
  const [contacts,setContacts]=useState<Contact[]>([]);
  useEffect(()=>{
    let active=true;
    setContacts([]);
    if(!accountId || refresh)return;
    let timer:number;
    async function update(){
      try{
        const result=await accountApi('/online-friends');
        if(active)setContacts(result);
      }catch{if(active)setContacts([]);}
      if(active)timer=window.setTimeout(update,15000);
    }
    void update();
    return ()=>{active=false;window.clearTimeout(timer);};
  },[accountId,refresh,roomId]);

  return <section className="friend-rail" aria-label="Друзі онлайн">
    <button data-testid="friends-online" onClick={onAccount}>Друзі онлайн · {contacts.length}</button>
    {contacts.map(({name,roomId:id})=><button key={name} data-testid={'friend-go-'+name}
      title={roomId===id?'Приватне повідомлення':'Перейти до кімнати друга'}
      onClick={()=>roomId===id?onWhisper(name):onVisit(id)}>
      {name} <span>{roomId===id?'✉':'↗'}</span>
    </button>)}
  </section>;
}
