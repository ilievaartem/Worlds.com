import {useEffect,useRef,useState} from 'react';
import type {ConnectedPlayer} from './useRoomConnection';
import type {ViewStats} from './types';

type Signal={from:string;description:RTCSessionDescriptionInit};
type Link={pc:RTCPeerConnection;audio:HTMLAudioElement};
export function useVoice(room:number|null,self:string|null,players:ConnectedPlayer[],stats:ViewStats,send:(v:object)=>boolean){
 const [active,setActive]=useState(false),[talk,talking]=useState(false),[error,notify]=useState('');
 const stream=useRef<MediaStream|null>(null);
 const links=useRef(new Map<string,Link>());
 const generation=useRef(0);
 function drop(id:string){
   const link=links.current.get(id);if(!link)return;
   link.audio.pause();link.audio.srcObject=null;link.pc.close();links.current.delete(id);
 }
 function stop(){
   generation.current++;
   stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;
   for(const id of links.current.keys())drop(id);
   setActive(false);talking(false);
 }
 useEffect(()=>()=>stop(),[room,self]);
 async function toggle(){
   if(active){send({type:'voice',enabled:false});stop();return}
   const token=++generation.current;
   notify('');
   try{
    const audio=await navigator.mediaDevices.getUserMedia({audio:true});
    audio.getAudioTracks().forEach(t=>t.enabled=false);
    if(token!==generation.current||!send({type:'voice',enabled:true})){audio.getTracks().forEach(t=>t.stop());return}
    stream.current=audio;setActive(true);
   }catch{notify('Немає доступу до мікрофона')}
 }
 function speak(on:boolean){
   if(!stream.current)return;
   stream.current.getAudioTracks().forEach(t=>t.enabled=on);
   talking(on);
 }
 useEffect(()=>{
   if(!active)return;
   const press=(e:KeyboardEvent)=>{
     if(e.code==='KeyV'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!document.querySelector('dialog[open]')&&
       !(e.target as HTMLElement)?.closest?.('input,select,textarea,[contenteditable]'))speak(true);
   };
   const end=()=>speak(false);
   const release=(e:KeyboardEvent)=>{if(e.code==='KeyV')end()};
   window.addEventListener('keydown',press);window.addEventListener('keyup',release);window.addEventListener('blur',end);
   return ()=>{window.removeEventListener('keydown',press);window.removeEventListener('keyup',release);window.removeEventListener('blur',end)};
 },[active]);
 function make(id:string){
   const pc=new RTCPeerConnection({iceServers:[]}),audio=new Audio();
   links.current.set(id,{pc,audio});
   stream.current!.getTracks().forEach(track=>pc.addTrack(track,stream.current!));
   pc.ontrack=event=>{audio.srcObject=event.streams[0];void audio.play().catch(()=>notify('Браузер заблокував звук'))};
   pc.onicecandidate=event=>{
     if(!event.candidate&&pc.localDescription&&links.current.get(id)?.pc===pc)
       send({type:'signal',to:id,description:pc.localDescription.toJSON()});
   };
   pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')notify('Немає прямого зв’язку з учасником')};
   return pc;
 }
 async function receive(signal:Signal){
   if(!stream.current||!self||signal.from===self)return;
   try{
    if(signal.description.type==='offer'&&signal.from<self){
      drop(signal.from);
      const pc=make(signal.from);
      await pc.setRemoteDescription(signal.description);
      await pc.setLocalDescription(await pc.createAnswer());
    }else if(signal.description.type==='answer'&&signal.from>self){
      await links.current.get(signal.from)?.pc.setRemoteDescription(signal.description);
    }
   }catch{notify('Не вдалося узгодити аудіозв’язок')}
 }
 useEffect(()=>{
   if(!active||!self||!stream.current)return;
   const peers=players.filter(p=>p.voice&&p.id!==self);
   for(const id of links.current.keys())if(!peers.some(p=>p.id===id))drop(id);
   for(const p of peers){
     if(self<p.id&&!links.current.has(p.id)){
       const pc=make(p.id);
       void pc.createOffer().then(v=>pc.setLocalDescription(v)).catch(()=>notify('Помилка з’єднання'));
     }
     const link=links.current.get(p.id);
     if(link)link.audio.volume=Math.max(0,1-Math.hypot(...p.position.map((n,i)=>n-stats.position[i]))/1600);
   }
 },[players,stats,active,self]);
 return {receive,toggle,active,talk,error,speak,stop};
}
