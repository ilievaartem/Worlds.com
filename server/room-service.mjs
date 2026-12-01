import { randomUUID } from 'node:crypto';

const clean = (value, max) => typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max) : '';
export class RoomService {
  constructor(store, world) {
    this.store = store;
    this.rooms = world.rooms;
    this.worlds = world.worlds ?? [{ id: 'GroundZero/groundzero.world', name: world.name, rooms: world.rooms.map(r => r.id) }];
    this.catalog = world.catalog ?? [];
    this.avatars = new Set((world.avatars ?? [{ id: 'penguin' }]).map(a => a.id));
  }
  public(session) {
    const { id, name, avatarId, roomId, position, yaw, gesture, gestureUntil } = session;
    return { id, name, avatarId, roomId, position, yaw, gesture, gestureUntil,
      away: Boolean(session.away), typing: !session.away && (session.typingUntil ?? 0) > Date.now() };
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
      rooms: this.rooms.map(room => ({ id: room.id, name: room.name, worldId: room.worldId,
        worldName: this.worlds.find(world => world.id === room.worldId)?.name ?? this.worlds[0]?.name ?? '', online: counts.get(room.id) ?? 0 })),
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
    const session = current ?? { id: randomUUID(), socket, position: [0, 0, 0], yaw: 0, chatTimes: [] };
    session.name = clean(input.name, 24) || `Гість-${session.id.slice(0, 4)}`;
    session.avatarId = this.avatars.has(input.avatarId) ? input.avatarId : [...this.avatars][0];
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
        if (input.toName.trim().length > 24) throw new Error('Ім’я адресата задовге');
        const requested = clean(input.toName, 24).normalize('NFKC').toLowerCase();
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
      if (!['wave', 'dance', 'bow'].includes(input.gesture)) throw new Error('Невідомий жест');
      session.gesture = input.gesture;
      session.gestureUntil = Date.now() + 5000;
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
