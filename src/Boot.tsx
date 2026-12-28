'use client';
import {useEffect,useState} from 'react';
import {SiteCopy} from './SiteCopy';

export function Boot(){
  const [Player,setPlayer]=useState<typeof import('./App').App>();
  const [error,setError]=useState(false);
  useEffect(()=>{
    let active=true;
    import('./App').then(module=>{if(active)setPlayer(()=>module.App)}).catch(()=>{if(active)setError(true)});
    return ()=>{active=false};
  },[]);
  return Player?<Player/>:<><SiteCopy/>{error&&<button className="reboot-retry" data-testid="retry-player" onClick={()=>location.reload()}>Повторити завантаження</button>}</>;
}
