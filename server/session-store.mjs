// In-memory DAL. History is intentionally ephemeral; no account database.
export class SessionStore {
  sessions = new Map();
  histories = new Map();
  save(session) { this.sessions.set(session.id, session); }
  remove(id) { this.sessions.delete(id); }
  inRoom(roomId) { return [...this.sessions.values()].filter(s => s.roomId === roomId); }
  history(roomId) { return this.histories.get(roomId) ?? []; }
  append(roomId, message) {
    this.histories.set(roomId, [...this.history(roomId).slice(-49), message]);
  }
}
