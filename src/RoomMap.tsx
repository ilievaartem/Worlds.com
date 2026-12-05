import { useMemo } from 'react';
import { Matrix4, Vector3 } from 'three';
import type { PlayerState, ViewStats, WorldData } from './types';
type Point = [number, number];
export function roomPlan(data: WorldData, roomId: number) {
  const outlines: Point[][] = [], portals: { id: number; name: string; x: number; y: number; available: boolean }[] = [];
  const room = data.graph.objects[roomId]; let budget = 6000;
  const walk = (id: number, parent: Matrix4, seen: Set<number>) => {
    const n = data.graph.objects[id]; if (!n || seen.has(id) || seen.size > 64 || --budget <= 0 || (n.flags !== undefined && !(n.flags & 1))) return;
    const matrix = parent.clone(); if (n.matrix?.length === 16) matrix.multiply(new Matrix4().fromArray(n.matrix));
    let points: number[][] = [];
    if (['Rect', 'WebPageWall', 'WearWall', 'Portal', 'TwoWayPortal', 'AnimatingDoor', 'MontyDoor', 'Mirror'].includes(n.type)) points = [[0,0,0],[1,0,0],[1,0,1],[0,0,1]];
    else if (n.type === 'Polygon' && n.vertices) for (let i=0;i<n.vertices.length;i+=5) points.push(n.vertices.slice(i,i+3));
    else if (n.type === 'RectPatch') points = [[0,0,0],[n.xDim??1,0,0],[n.xDim??1,n.yDim??1,0],[0,n.yDim??1,0]];
    const projected: Point[] = points.map(p => { const v = new Vector3().fromArray(p).applyMatrix4(matrix); return [v.x,v.y]; });
    if (projected.length && projected.every(p => p.every(v => Number.isFinite(v) && Math.abs(v) <= 1e6))) {
      outlines.push(projected);
      const mirror=n.type==='Mirror'||(!!((n.flags??0)&4)&&n.farPortal===n.id);
      if (n.farRoom&&!mirror) { const mid = new Vector3(.5,0,.5).applyMatrix4(matrix); const world = n.farWorldId ?? n.sourceWorldId ?? room?.worldId; portals.push({ id, name:n.farRoom, x:mid.x,y:mid.y,available:!(n.farWorld&&!n.farWorldId)&&!!data.rooms.find(r=>r.name===n.farRoom&&(!world||r.worldId===world)) }); }
    }
    const branch = new Set(seen).add(id); for (const child of n.children ?? []) walk(child,matrix,branch);
  };
  for (const child of [...(room?.children??[]),...(room?.environment?[room.environment]:[])]) walk(child,new Matrix4(),new Set());
  return { outlines, portals };
}
export function RoomMap({ data, roomId, stats, players, onPortal }: {data:WorldData;roomId:number;stats:ViewStats;players:PlayerState[];onPortal:(id:number)=>void}) {
  const plan=useMemo(()=>roomPlan(data,roomId),[data,roomId]);
  const points=plan.outlines.flat(); const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const minX=points.length?Math.min(...xs):-500,maxX=points.length?Math.max(...xs):500,minY=points.length?Math.min(...ys):-500,maxY=points.length?Math.max(...ys):500;
  const scale=172/Math.max(maxX-minX,maxY-minY,1),x=(v:number)=>14+(v-(minX+maxX)/2)*scale+86,y=(v:number)=>14-(v-(minY+maxY)/2)*scale+86;
  const clamp=(v:number)=>Math.max(5,Math.min(195,v));
  return <div className="room-minimap" data-testid="room-minimap"><div className="room-map-drawing"><svg viewBox="0 0 200 200" role="img" aria-label="Спрощений план стін, виходів і гравців поточної кімнати"><rect width="200" height="200" fill="#102a31"/>{plan.outlines.map((p,i)=><polyline key={i} points={[...p,p[0]].map(v=>`${x(v[0])},${y(v[1])}`).join(' ')} fill="none" stroke="#8dab92" strokeWidth="1" opacity=".65"/>)}{players.filter(p=>p.roomId===roomId).map(p=><circle key={p.id} cx={clamp(x(p.position[0]))} cy={clamp(y(p.position[1]))} r="2.5" fill="#9cbedf"><title>{p.name}</title></circle>)}<g transform={`translate(${clamp(x(stats.position[0]))} ${clamp(y(stats.position[1]))}) rotate(${-(stats.yaw??0)*180/Math.PI})`}><path d="M0-6 4 5 0 3-4 5Z" fill="#eddf8a" stroke="#1c3931"/></g></svg>{plan.portals.map(p=><button key={p.id} data-testid={`minimap-portal-${p.id}`} title={`Перейти: ${p.name}`} aria-label={`Перейти: ${p.name}`} disabled={!p.available} style={{left:`${clamp(x(p.x))/2}%`,top:`${clamp(y(p.y))/2}%`}} onClick={()=>onPortal(p.id)}>●</button>)}</div><span>Схема кімнати · жовтий — ви</span></div>;
}
