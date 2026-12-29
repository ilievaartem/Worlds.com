import {test,expect} from '@playwright/test';
import {RoomService} from '../server/room-service.mjs';

function fixture(){
  const store={sessions:new Map(),save(s:any){this.sessions.set(s.id,s)},
    inRoom(room:number){return [...this.sessions.values()].filter(s=>s.roomId===room)},
    history(){return []},remove(id:string){this.sessions.delete(id)}};
  const server=new RoomService(store,{rooms:[{id:1},{id:2}]});
  const join=(name:string)=>{
    const events:any[]=[];
    const socket={readyState:1,send:(m:string)=>events.push(JSON.parse(m))};
    const session=server.join(socket,null,{roomId:1,name});
    return {events,session,socket};
  };
  const a=join('A'),b=join('B'),c=join('C');
  const invite=()=>server.message(a.session,{type:'dance-invite',to:b.session.id});
  const reply=(player=b,accept=true,token=b.events.find(e=>e.type==='dance-offer').token)=>
    server.message(player.session,{type:'dance-reply',token,accept});
  return {a,b,c,server,invite,reply};
}

test('only the invited player can accept once and observers see a shared start',()=>{
  const {a,b,c,server,invite,reply}=fixture();
  invite();
  expect(c.events.some(e=>e.type==='dance-offer')).toBe(false);
  reply(a);reply(c);reply(b,true,'wrong');
  expect(a.session.gesture).toBeFalsy();
  reply();
  const players=c.events.at(-1).players;
  for(const p of players.slice(0,2))expect(p).toMatchObject({
    gesture:'dance',gestureSpeed:1,gestureLoop:true,gestureStarted:a.session.gestureStarted});
  expect(players[2].gesture).toBeFalsy();
  server.message(b.session,{type:'emote',gesture:null});
  reply();
  expect(b.session.gesture).toBeNull();
  expect(a.session.gesture).toBe('dance');
  expect(invite).toThrow();
});

test('dance consent expires or is revoked by either party, emotes, room changes and disconnects',()=>{
  for(const reason of ['decline','cancel','expired','leave','travel','emote','afk']){
    const {a,b,server,invite,reply}=fixture();
    invite();
    if(reason==='decline')reply(b,false);
    if(reason==='cancel')reply(a,false);
    if(reason==='expired')a.session.danceOffer.expires=0;
    if(reason==='leave')server.leave(a.session);
    if(reason==='travel')server.join(a.socket,a.session,{roomId:2,name:'A'});
    if(reason==='emote')server.message(a.session,{type:'emote',gesture:'wave'});
    if(reason==='afk')server.message(a.session,{type:'away',away:true});
    reply();
    expect(b.session.gesture).toBeFalsy();
    expect(b.session.danceOffer).toBeUndefined();
  }
});

test('dance invites respect room, DND, moderation, availability and pending consent',()=>{
  const {a,b,c,server,invite}=fixture();
  for(const restriction of [{channel:'private'},{muted:true},{manual:'dnd'},{manual:'afk'},{roomId:2}]){
    const original={...b.session};
    Object.assign(b.session,restriction);
    expect(invite).toThrow();
    for(const field of Object.keys(restriction))b.session[field]=original[field];
  }
  invite();
  expect(()=>server.message(c.session,{type:'dance-invite',to:b.session.id})).toThrow();
  expect(()=>server.message(a.session,{type:'dance-invite',to:c.session.id})).toThrow();
});

test('Classic and Modern guests accept a private invitation and stop independently',async({browser,baseURL})=>{
  test.setTimeout(150000);
  const clients=await Promise.all([browser.newContext(),browser.newContext()]);
  try {
    const [classic,modern]=await Promise.all(clients.map(c=>c.newPage()));
    const starts=new Map<string,number[]>();
    for(const [page,name] of [[classic,'ClassicA'],[modern,'ModernB']] as const){
      await page.addInitScript(name=>{
        localStorage.setItem('worlds-modern',String(name==='ModernB'));
        localStorage.setItem('worlds-profile',JSON.stringify({name,avatarId:'3d-paul'}));
      },name);
      page.on('websocket',socket=>socket.on('framereceived',({payload})=>{
        const packet=JSON.parse(String(payload));
        if(packet.type==='presence')starts.set(name,packet.players.filter((p:any)=>p.gesture==='dance'&&p.gestureLoop).map((p:any)=>p.gestureStarted));
      }));
      await page.goto(baseURL+'/?play=1');
      await expect(page.getByTestId('connection-status')).toHaveText('Online',{timeout:45000});
    }
    await classic.getByTestId('world-canvas').focus();
    await classic.keyboard.press('Tab');
    await classic.getByTestId('room-peer-ModernB').click();
    await classic.getByTestId('peer-dance').click();
    await expect(modern.getByTestId('dance-offer')).toContainText('ClassicA');
    expect(starts.get('ModernB')).toHaveLength(0);
    await modern.getByTestId('dance-accept').click();
    await expect.poll(()=>starts.get('ClassicA')?.length).toBe(2);
    await expect.poll(()=>starts.get('ModernB')?.length).toBe(2);
    expect(new Set([...starts.values()].flat()).size).toBe(1);
    await expect(classic.getByTestId('dance-offer')).toHaveCount(0);
    await modern.getByTestId('world-canvas').focus();
    await modern.keyboard.press('g');
    await modern.getByTestId('step-stop').click();
    await expect.poll(()=>starts.get('ClassicA')?.length).toBe(1);
  } finally {await Promise.all(clients.map(c=>c.close()));}
});
