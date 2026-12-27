export type Piece={
  shape:'box'|'sphere'|'cylinder'; x:number; y:number; z:number; size:number;
  color:string; angle:number; action:'none'|'spin'|'lift';
};
export type StudioRoom={name:string; pieces:Piece[]};
export type StudioWorld={format:'worlds-studio-1';rooms:StudioRoom[]};

export function validWorld(value:unknown):value is StudioWorld {
  const world=value as StudioWorld;
  const within=(n:number,max:number)=>Number.isFinite(n)&&Math.abs(n)<=max;
  return world?.format==='worlds-studio-1'&&Object.keys(world).length===2&&
    Array.isArray(world.rooms)&&world.rooms.length>0&&world.rooms.length<=10&&
    world.rooms.every(room=>typeof room?.name==='string'&&room.name.trim()&&room.name.length<=40&&
      Object.keys(room).length===2&&Array.isArray(room.pieces)&&room.pieces.length<=50&&
      room.pieces.every((p:Piece)=>p&&Object.keys(p).length===8&&
        ['box','sphere','cylinder'].includes(p.shape)&&['none','spin','lift'].includes(p.action)&&
        within(p.x,9)&&within(p.z,9)&&within(p.y,10)&&p.y>=0&&within(p.angle,360)&&
        within(p.size,5)&&p.size>=.1&&typeof p.color==='string'&&/^#[a-f0-9]{6}$/i.test(p.color)));
}
