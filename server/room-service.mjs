import { randomUUID } from 'node:crypto';

const clean = (value, max) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '';
export class RoomService {
  constructor(store, world) {
    this.store = store;
    this.rooms = world.rooms;
    this.worlds = world.worlds ?? [{ id: 'GroundZero/groundzero.world', name: world.name, rooms: world.rooms.map(r => r.id) }];
    this.catalog = world.catalog ?? [];
    const names = new Map(this.worlds.map(w => [w.id, w.name]));
    this.roomDirectory = this.rooms.map(room => ({ id: room.id, name: room.name, worldId: room.worldId,
      worldName: names.get(room.worldId) ?? this.worlds[0]?.name ?? '' }));
    this.avatars = new Set((world.avatars ?? [{ id: 'penguin' }]).map(a => a.id));
    this.avatarDefinitions = new Map((world.avatars ?? []).map(a => [a.id,a]));
    this.avatarAnimations = new Map((world.avatarAnimations ?? []).map(a => [a.id,a]));
  }
  outfit(avatarId, input) {
    if (input === undefined) return {};
    if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length > 4) throw new Error('Некоректний гардероб');
    const avatar = this.avatarDefinitions.get(avatarId), result = {};
    for (const [slot,id] of Object.entries(input)) {
      const source = this.avatarDefinitions.get(id);
      if (!['upper','lower','shoes','head'].includes(slot) || typeof id !== 'string' || avatar?.kind !== 'skeletal' || source?.kind !== 'skeletal' || source.bodyType !== avatar.bodyType) throw new Error('Несумісна частина вбрання');
      if (id !== avatarId) result[slot] = id;
    }
    return result;
  }
  public(session) {
    const { id, name, avatarId, roomId, position, yaw, gesture, gestureUntil, gestureStarted, outfit = {} } = session;
    return { id, name, avatarId, roomId, position, yaw, gesture, gestureUntil,
      gestureStarted, outfit, away: Boolean(session.away), typing: !session.away && (session.typingUntil ?? 0) > Date.now() };
  }
  send(session, value) {
    if (session.socket.readyState === 1) session.socket.send(JSON.stringify(value));
  }
  broadcast(roomId, value) { this.store.inRoom(roomId).forEach(s => this.send(s, value)); }
  presence(roomId) {
    this.broadcast(roomId, { type: 'presence', roomId, players: this.store.inRoom(roomId).map(s => this.public(s)) });
  }
  summary() { return this.rooms.map(r => ({ ...r, online: this.store.inRoom(r.id).length })); }
  worldSummary() { return this.worlds.map(w => ({ id: w.id, name: w.name, roomCount: w.rooms.length,
    online: w.rooms.reduce((count, id) => count + this.store.inRoom(id).length, 0) })); }
  directory() {
    const counts = new Map();
    for (const session of this.store.sessions.values()) counts.set(session.roomId, (counts.get(session.roomId) ?? 0) + 1);
    return { online: this.store.sessions.size,
      rooms: this.roomDirectory.map(room => ({ ...room, online: counts.get(room.id) ?? 0 })),
      worlds: this.worldSummary() };
  }
  directoryChanged() {
    const value = { type: 'directory', directory: this.directory() };
    this.store.sessions.forEach(session => this.send(session, value));
  }
  join(socket, current, input) {
    const room = this.rooms.find(r => r.id === input.roomId);
    if (!room) throw new Error('Невідома кімната');
    const oldRoom = current?.roomId;
    const changedRoom = oldRoom !== room.id;
    const avatarId = this.avatars.has(input.avatarId) ? input.avatarId : [...this.avatars][0];
    const outfit = this.outfit(avatarId,input.outfit);
    const session = current ?? { id: randomUUID(), socket, position: [0, 0, 0], yaw: 0, chatTimes: [] };
    session.name = clean(input.name, input.accountId?25:24) || `Гість-${session.id.slice(0, 4)}`;
    session.accountId = input.accountId;
    if (session.avatarId !== avatarId) { session.gesture = null; session.gestureUntil = 0; }
    session.avatarId = avatarId; session.outfit = outfit;
    session.roomId = room.id;
    if (changedRoom) { session.position = [0, 0, 0]; session.gesture = null; session.typingUntil = 0; session.lastPose = 0; }
    this.store.save(session);
    this.send(session, { type: 'joined', self: this.public(session), history: this.store.history(room.id), requestId: input.requestId });
    if (changedRoom && oldRoom !== undefined) this.presence(oldRoom);
    this.presence(room.id);
    // Counts change on travel, joins and leave; never broadcast private chat in the directory.
    if (changedRoom) this.directoryChanged();
    return session;
  }
  message(session, input) {
    if (!session) throw new Error('Спочатку приєднайтеся до кімнати');
    if (input.roomId !== undefined && input.roomId !== session.roomId) {
      if (input.type === 'pose' || input.type === 'typing') return; // A delayed frame from the previous room.
      throw new Error('Кімната змінилася. Дочекайтеся переходу та повторіть повідомлення.');
    }
    if (input.type === 'pose') {
      if (!Array.isArray(input.position) || input.position.length !== 3 || !input.position.every(v => Number.isFinite(v) && Math.abs(v) < 10_000_000) || !Number.isFinite(input.yaw)) throw new Error('Некоректні координати');
      if (Date.now() - (session.lastPose ?? 0) < 45) return;
      session.lastPose = Date.now();
      session.position = input.position;
      session.yaw = input.yaw;
    } else if (input.type === 'chat' || input.type === 'action') {
      const text = clean(input.text, 500);
      if (!text) throw new Error('Порожнє повідомлення');
      if (input.to !== undefined && input.to !== null && typeof input.to !== 'string') throw new Error('Некоректний адресат');
      if (input.toName !== undefined && typeof input.toName !== 'string') throw new Error('Некоректне ім’я адресата');
      if (input.to && input.toName) throw new Error('Оберіть одного адресата');
      if (input.type === 'action' && (input.to || input.toName)) throw new Error('Дія /me призначена загальному чату');
      let recipient = null;
      if (input.toName !== undefined) {
        const limit=input.toName.startsWith('@')?25:24;
        if (input.toName.trim().length > limit) throw new Error('Ім’я адресата задовге');
        const requested = clean(input.toName, limit).normalize('NFKC').toLowerCase();
        if (!requested) throw new Error('Вкажіть ім’я адресата');
        const candidates = this.store.inRoom(session.roomId).filter(s => s.name.normalize('NFKC').toLowerCase() === requested);
        if (candidates.length > 1) throw new Error('Кілька гостей мають це ім’я. Оберіть адресата у списку учасників.');
        recipient = candidates[0];
        if (!recipient) throw new Error('Користувача немає в цій кімнаті');
      } else if (input.to) {
        recipient = this.store.sessions.get(input.to);
        if (!recipient || recipient.roomId !== session.roomId || recipient.socket.readyState !== 1) throw new Error('Користувач уже вийшов із кімнати');
      }
      const now = Date.now();
      session.chatTimes = session.chatTimes.filter(t => now - t < 10_000);
      if (session.chatTimes.length >= 10) throw new Error('Забагато повідомлень. Зачекайте кілька секунд.');
      session.chatTimes.push(now);
      session.typingUntil = 0;
      const message = { id: randomUUID(), roomId: session.roomId, name: session.name, senderId: session.id, text, at: now,
        kind: input.type === 'action' ? 'action' : 'say', to: recipient?.id ?? null,
        ...(recipient ? { recipientName: recipient.name } : {}) };
      if (recipient) {
        this.send(session, { type: 'chat', message });
        if (recipient !== session) this.send(recipient, { type: 'chat', message });
      } else {
        this.store.append(session.roomId, message);
        this.broadcast(session.roomId, { type: 'chat', message });
      }
    } else if (input.type === 'emote') {
      const avatar = this.avatarDefinitions.get(session.avatarId);
      const map = avatar?.animations ?? {};
      const clipId = map[input.gesture === 'dance' ? 'dance1' : input.gesture] ?? input.gesture;
      const clip = this.avatarAnimations.get(clipId);
      if (input.gesture !== null && !['wave', 'dance', 'bow'].includes(input.gesture) && !(avatar?.kind === 'skeletal' && clip)) throw new Error('Невідомий жест');
      if (input.hold !== undefined && typeof input.hold !== 'boolean') throw new Error('Некоректний режим пози');
      session.gesture = input.gesture;
      session.gestureStarted = Date.now();
      session.gestureUntil = input.gesture === null ? 0 : Date.now() + (input.hold ? 8 * 60 * 60 * 1000 : clip ? Math.min(clip.duration,120) * 1000 : 5000);
      this.presence(session.roomId);
    } else if (input.type === 'away') {
      if (typeof input.away !== 'boolean') throw new Error('Некоректний стан присутності');
      session.away = input.away;
      if (session.away) session.typingUntil = 0;
      this.presence(session.roomId);
    } else if (input.type === 'typing') {
      if (typeof input.typing !== 'boolean') throw new Error('Некоректний стан набору');
      session.typingUntil = input.typing && !session.away ? Date.now() + 4000 : 0;
      this.presence(session.roomId);
    } else throw new Error('Невідомий тип повідомлення');
  }
  leave(session) {
    if (!session) return;
    this.store.remove(session.id);
    this.presence(session.roomId);
    this.directoryChanged();
  }
}
