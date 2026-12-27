import {useEffect,useRef,useState} from 'react';
import * as T from 'three';
import {OrbitControls} from 'three/examples/jsm/controls/OrbitControls.js';
import {accountApi} from './AccountPanel';
import {downloadJson} from './navigation';
import {validWorld,type StudioWorld,type Piece} from './studioModel';

function Stage({pieces,selected,select,preview}:{pieces:Piece[];selected:number;select:(index:number)=>void;preview:boolean}){
 const host=useRef<HTMLDivElement>(null);
 const state=useRef({pieces,selected,preview});
 state.current={pieces,selected,preview};
 useEffect(()=>{
  const node=host.current!;
  const renderer=new T.WebGLRenderer({antialias:true});
  node.appendChild(renderer.domElement);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(48,1,.1,100);
  camera.position.set(13,13,16);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.target.y=1;controls.maxDistance=45;controls.minDistance=3;controls.maxPolarAngle=Math.PI/2-.02;controls.update();
  const resize=new ResizeObserver(()=>{
    camera.aspect=node.clientWidth/Math.max(1,node.clientHeight);
    camera.updateProjectionMatrix();renderer.setSize(node.clientWidth,node.clientHeight);
  });
  resize.observe(node);
  scene.background=new T.Color('#14202b');
  const grid=new T.GridHelper(20,20,0x83dbc7,0x475765);
  const key=new T.DirectionalLight(0xffefd8,2);
  key.position.set(4,8,-2);
  scene.add(grid,key,new T.HemisphereLight(0xffffff,0x777799,1.4));
  const models={box:new T.BoxGeometry(),sphere:new T.SphereGeometry(.5),cylinder:new T.CylinderGeometry(.5,.5,1,32)};
  const objects:T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>[]=[];
  const pick=(event:MouseEvent)=>{
    const rect=node.getBoundingClientRect(),ray=new T.Raycaster();
    ray.setFromCamera(new T.Vector2((event.clientX-rect.left)/rect.width*2-1,1-2*(event.clientY-rect.top)/rect.height),camera);
    const hit=ray.intersectObjects(objects,false)[0];
    if(hit)select(hit.object.userData.index);
  };
  node.addEventListener('click',pick);
  renderer.setAnimationLoop(time=>{
    const {pieces,selected,preview}=state.current;
    while(objects.length>pieces.length){const obj=objects.pop()!;scene.remove(obj);obj.material.dispose()}
    pieces.forEach((p,i)=>{
      if(!objects[i]){
        const obj=new T.Mesh<T.BufferGeometry,T.MeshStandardMaterial>(models[p.shape],new T.MeshStandardMaterial());
        obj.userData.index=i;objects.push(obj);scene.add(obj);
      }
      const obj=objects[i];
      obj.geometry=models[p.shape];obj.material.color.set(p.color);
      obj.material.emissive.set(i===selected&&!preview?0x16483d:0);
      obj.position.set(p.x,p.y+p.size/2+(preview&&p.action==='lift'?1-Math.cos(time*.002):0),p.z);
      obj.rotation.y=p.angle*Math.PI/180+(preview&&p.action==='spin'?time*.001:0);
      obj.scale.setScalar(p.size);
    });
    renderer.render(scene,camera);
  });
  return ()=>{
    renderer.setAnimationLoop(null);controls.dispose();resize.disconnect();node.removeEventListener('click',pick);
    objects.forEach(o=>o.material.dispose());Object.values(models).forEach(g=>g.dispose());
    grid.dispose();renderer.dispose();renderer.domElement.remove();
  }
 },[select]);
 return <div ref={host} data-testid="studio-stage" style={{height:'min(38vh,360px)',overflow:'hidden'}}/>;
}

const empty:StudioWorld={format:'worlds-studio-1',rooms:[{name:'Studio',pieces:[]}]};
export function Studio(){
 const [world,set]=useState(empty),[index,roomIndex]=useState(0),[selected,select]=useState(0);
 const [version,revision]=useState(-1),[saving,busy]=useState(false),[notice,status]=useState('Завантаження…');
 const [preview,toggle]=useState(false);
 const past=useRef<StudioWorld[]>([]),future=useRef<StudioWorld[]>([]);
 useEffect(()=>{let active=true;void accountApi('/studio').then(v=>{
   if(!active)return;
   if(v.version&&!validWorld(v.document))throw Error('Несумісна версія');
   set(v.document??empty);revision(v.version);status('Готово');
 }).catch(e=>status(e.message));return ()=>{active=false}},[]);
 const room=world.rooms[index],piece=room.pieces[selected];
 function change(next:StudioWorld){
   if(!validWorld(next)){status('Перевірте межі значень або кількість об’єктів');return}
   past.current=[...past.current.slice(-39),world];future.current=[];set(next);status('Є незбережені зміни');
 }
 function jump(from:StudioWorld[],to:StudioWorld[]){
   const next=from.pop();if(!next)return;
   to.push(world);set(next);roomIndex(Math.min(index,next.rooms.length-1));select(0);status('Є незбережені зміни');
 }
 function replace(pieces:Piece[],name=room.name){
   change({...world,rooms:world.rooms.map((r,i)=>i===index?{name,pieces}:r)});
 }
 function update(value:Partial<Piece>){replace(room.pieces.map((p,i)=>i===selected?{...p,...value}:p))}
 async function save(){
   busy(true);
   try{
     if(new Blob([JSON.stringify(world)]).size>23000)throw Error('Проєкт понад 23 КБ. Експортуйте JSON.');
     const result=await accountApi('/studio','POST',{version,document:world});
     revision(result.version);status('Збережено · v'+result.version);
   }catch(e){status((e as Error).message)}finally{busy(false)}
 }
 async function load(file?:File){
   if(!file)return;
   try{
    if(file.size>250000)throw Error();
    const next=JSON.parse(await file.text());
    if(!validWorld(next))throw Error();
    change(next);roomIndex(0);select(0);
   }catch{status('Непідтримуваний файл')}
 }
 return <div className="settings-panel studio" data-dirty={past.current.length>0&&notice!==("Збережено · v"+version)}>
   <p role="status" data-testid="studio-status">{notice}</p>
   <Stage pieces={room.pieces} selected={selected} select={select} preview={preview}/>
   <fieldset disabled={version<0||saving}>
    <label>Кімната<select data-testid="studio-room" value={index} onChange={e=>{roomIndex(+e.target.value);select(0)}}>
      {world.rooms.map((r,i)=><option key={i} value={i}>{r.name}</option>)}
    </select></label>
    <button data-testid="studio-new" disabled={world.rooms.length>=10} onClick={()=>{
      change({...world,rooms:[...world.rooms,{name:'Room '+(world.rooms.length+1),pieces:[]}]});roomIndex(world.rooms.length);select(0)
    }}>+ Кімната</button>
    <button data-testid="studio-rename" onClick={()=>{const name=prompt('Назва кімнати',room.name);if(name)replace(room.pieces,name.trim())}}>Назвати</button>
    <button data-testid="studio-preview" aria-pressed={preview} onClick={()=>toggle(!preview)}>{preview?'Редагувати':'Перегляд дій'}</button>

    <button data-testid="studio-add" disabled={room.pieces.length>=50} onClick={()=>{
      replace([...room.pieces,{shape:'box',size:2,x:room.pieces.length%4*3,y:0,z:0,angle:0,color:'#ec8239',action:'none'}]);select(room.pieces.length)
    }}>+ Об’єкт</button>
    <button data-testid="studio-undo" disabled={!past.current.length} onClick={()=>jump(past.current,future.current)}>Скасувати</button>
    <button data-testid="studio-redo" disabled={!future.current.length} onClick={()=>jump(future.current,past.current)}>Повторити</button>
    {piece&&<>
      <label>Об’єкт<select data-testid="studio-object" value={selected} onChange={e=>select(+e.target.value)}>{room.pieces.map((p,i)=><option key={i} value={i}>{i+1} · {p.shape}</option>)}</select></label>
      <label>Модель<select data-testid="studio-shape" value={piece.shape} onChange={e=>update({shape:e.target.value as Piece['shape']})}><option value="box">Куб</option><option value="sphere">Сфера</option><option value="cylinder">Циліндр</option></select></label>
      {(['x','y','z','angle','size'] as const).map(k=><label key={k}>{({x:"X",y:"Висота",z:"Z",angle:"Кут",size:"Розмір"})[k]} · {piece[k]}<input data-testid={'studio-'+k} type="range" min={k==='size'?.1:k==='x'||k==='z'?-9:0} max={k==='angle'?360:k==='size'?5:9} step={k==='angle'?5:.1} value={piece[k]} onChange={e=>update({[k]:+e.target.value})}/></label>)}
      <label>Колір<input data-testid="studio-color" type="color" value={piece.color} onChange={e=>update({color:e.target.value})}/></label>
      <label>Дія<select data-testid="studio-action" value={piece.action} onChange={e=>update({action:e.target.value as Piece['action']})}><option value="none">Спокій</option><option value="spin">Обертання</option><option value="lift">Підйом</option></select></label>
      <button data-testid="studio-delete" onClick={()=>{if(confirm('Видалити об’єкт?')){replace(room.pieces.filter((_,i)=>i!==selected));select(0)}}}>Видалити</button>
    </>}
    <hr/>
    <button data-testid="studio-save" onClick={()=>void save()}>Зберегти</button>
    <button data-testid="studio-export" onClick={()=>downloadJson(world,'worlds-studio.json')}>Експорт JSON</button>
    <label>Імпорт<input data-testid="studio-import" type="file" accept=".json" onChange={e=>void load(e.target.files?.[0])}/></label>
   </fieldset>
 </div>
}
