import type {PointerEvent} from 'react';
import {useEffect,useRef} from 'react';
import type {WorldViewer} from './WorldViewer';

export function TravelStick({viewer}:{viewer:{current:WorldViewer|null}}){
  const stick=useRef<HTMLButtonElement>(null);
  const pointer=useRef<number|null>(null);
  function release(){
    pointer.current=null;
    stick.current?.style.removeProperty('--stick-x');
    stick.current?.style.removeProperty('--stick-y');
    viewer.current?.steer(0,0);
  }
  useEffect(()=>{
    const reset=()=>release();
    window.addEventListener('blur',reset);
    return ()=>{window.removeEventListener('blur',reset);reset();};
  },[]);
  function move(e:PointerEvent<HTMLButtonElement>){
    if(e.pointerId!==pointer.current)return;
    const rect=e.currentTarget.getBoundingClientRect();
    const x=(e.clientX-rect.left-rect.width/2)/34,y=(e.clientY-rect.top-rect.height/2)/34;
    const radius=Math.hypot(x,y),limit=Math.max(1,radius);
    e.currentTarget.style.setProperty('--stick-x',x/limit*34+'px');
    e.currentTarget.style.setProperty('--stick-y',y/limit*34+'px');
    if(radius<.12)viewer.current?.steer(0,0);
    else viewer.current?.steer(x/limit,-y/limit);
  }
  return <button ref={stick} type="button" className="travel-stick" data-testid="travel-stick"
    aria-label="Джойстик руху" onPointerDown={e=>{
      if(pointer.current!==null)return;
      e.preventDefault();pointer.current=e.pointerId;
      e.currentTarget.setPointerCapture(e.pointerId);viewer.current?.focus();move(e);
    }} onPointerMove={move} onLostPointerCapture={release} onPointerCancel={release} onPointerUp={release}
    onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();viewer.current?.steer(0,1);}}}
    onKeyUp={release} onBlur={release}><span/></button>;
}
