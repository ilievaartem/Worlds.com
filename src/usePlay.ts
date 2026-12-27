import {useEffect,useState,type RefObject} from 'react';
import {saved,saveStored} from './storage';
import {locationUrl,roomFromUrl} from './navigation';
import type {WorldData} from './types';
import type {WorldViewer} from './WorldViewer';

export function usePlay(viewer:RefObject<WorldViewer|null>,data:WorldData|null,id:number|null,accountId:string){
  const [playing,setPlaying]=useState(()=>new URL(location.href).searchParams.get('play')==='1');
  const [ready,setReady]=useState(false);
  const key='worlds-resume-'+(accountId||'guest');
  const [last,setLast]=useState('');
  useEffect(()=>setLast(saved(key,'')),[key,playing]);
  useEffect(()=>{
    const canvas=viewer.current;
    if(!canvas||!id)return;
    const host=document.querySelector<HTMLElement>('[data-testid=viewport]');
    if(!host)return;
    const check=()=>setReady(host.dataset.assetsReady==='true');
    const observer=new MutationObserver(check);
    observer.observe(host,{attributes:true,attributeFilter:['data-assets-ready']});
    check();
    return ()=>observer.disconnect();
  },[id,data,viewer]);
  function snapshot(){
    if(!playing||!id||!data||!viewer.current)return;
    const pose=viewer.current.getPose();
    const url=new URL(locationUrl(data,id,location.href));
    url.searchParams.set('position',pose.position.join(','));
    url.searchParams.set('yaw',String(pose.yaw));
    url.searchParams.set('pitch',String(pose.pitch));
    saveStored(key,url.search);
  }
  useEffect(()=>{
    if(!playing||!id)return;
    const timer=setInterval(snapshot,10000);
    window.addEventListener('pagehide',snapshot);
    return ()=>{clearInterval(timer);window.removeEventListener('pagehide',snapshot)};
  },[playing,id,key,data]);
  const resume=data&&last.startsWith('?')?roomFromUrl(data,location.origin+'/'+last)?.name:'';
  return {playing,setPlaying,ready,resume:resume||'',continueGame:()=>location.assign('/'+last),
    leave:()=>{snapshot();window.history.replaceState(null,'','/');setPlaying(false)}};
}
