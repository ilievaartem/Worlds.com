import {useEffect,useRef,useState,type RefObject} from 'react';
import {saved,saveStored} from './storage';
import {locationUrl,roomFromUrl} from './navigation';
import type {WorldData} from './types';
import type {WorldViewer} from './WorldViewer';

export function usePlay(viewer:RefObject<WorldViewer|null>,data:WorldData|null,id:number|null,accountId:string){
  const [playing,setPlaying]=useState(()=>new URL(location.href).searchParams.get('play')==='1');
  const [ready,setReady]=useState(false);
  const key='worlds-resume-'+(accountId||'guest');
  const [last,setLast]=useState('');
  const [notice,setNotice]=useState('');
  const pending=useRef<Promise<boolean>|null>(null);
  useEffect(()=>{pending.current=null},[accountId]);
  useEffect(()=>{
    let cancelled=false;
    setLast('');setNotice('');
    if(playing||!data)return;
    if(!accountId){setLast(saved(key,''));return}
    const local=()=>{if(!cancelled){setLast(saved(key,''));setNotice('Синхронізація недоступна · локальна позиція')}};
    void (async()=>{
      try{
        const write=pending.current;
        if(write){
          const ok=await write;
          if(cancelled)return;
          if(!ok){local();return}
          setNotice('Позицію збережено в акаунті');
        }
        const res=await fetch('/api/account/checkpoint',{cache:'no-store'});
        if(res.status===401||res.status===403)return;
        if(!res.ok){local();return}
        const point=await res.json();
        if(cancelled||!point||point.ownerId!==accountId)return;
        const params=new URLSearchParams({world:point.world,room:point.room,
          position:[point.x,point.y,point.z].join(','),yaw:String(point.yaw),pitch:String(point.pitch)});
        setLast('?'+params);
      }catch{local()}
    })();
    return ()=>{cancelled=true};
  },[key,accountId,playing,data]);
  useEffect(()=>{
    const canvas=viewer.current;
    if(!canvas||id===null)return;
    const host=document.querySelector<HTMLElement>('[data-testid=viewport]');
    if(!host)return;
    const check=()=>setReady(host.dataset.assetsReady==='true');
    const observer=new MutationObserver(check);
    observer.observe(host,{attributes:true,attributeFilter:['data-assets-ready']});
    check();
    return ()=>observer.disconnect();
  },[id,data,viewer]);
  function snapshot(){
    if(!playing||id===null||!data||viewer.current?.currentRoomId!==id)return;
    const pose=viewer.current.getPose();
    const url=new URL(locationUrl(data,id,location.href));
    url.searchParams.set('position',pose.position.join(','));
    url.searchParams.set('yaw',String(pose.yaw));
    url.searchParams.set('pitch',String(pose.pitch));
    saveStored(key,url.search);
    if(!accountId)return;
    const [x,y,z]=pose.position;
    const body=JSON.stringify({ownerId:accountId,world:url.searchParams.get('world'),room:url.searchParams.get('room'),
      x,y,z,yaw:pose.yaw%(2*Math.PI),pitch:pose.pitch});
    const write=()=>fetch('/api/account/checkpoint',{method:'POST',keepalive:true,
      headers:{'Content-Type':'application/json'},body}).then(r=>r.ok,()=>false);
    pending.current=pending.current?pending.current.then(write):write();
  }
  useEffect(()=>{
    if(!playing||id===null)return;
    const timer=setInterval(snapshot,10000);
    window.addEventListener('pagehide',snapshot);
    return ()=>{clearInterval(timer);window.removeEventListener('pagehide',snapshot)};
  },[playing,id,key,data]);
  const resume=data&&last.startsWith('?')?roomFromUrl(data,location.origin+'/'+last)?.name:'';
  return {playing,setPlaying,ready,notice,resume:resume||'',continueGame:()=>location.assign('/'+last),
    leave:()=>{snapshot();window.history.replaceState(null,'','/');setPlaying(false)}};
}
