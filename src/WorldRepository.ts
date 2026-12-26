import type { LegacyObject, WorldData } from './types';

/** Deduplicates local packet requests; publishes a validated packet in one step. */
export class WorldRepository {
  private pending = new Map<string, Promise<void>>();
  private abort = new AbortController();
  constructor(private data: WorldData, private changed: (objects: LegacyObject[]) => void) {}

  async loadRoom(id: number): Promise<void> {
    if (this.data.graph.objects[id]) return;
    const room = this.data.rooms.find(r => r.id === id);
    const world = this.data.worlds?.find(w => w.id === room?.worldId);
    if (!world?.assetUrl || !/^\/imported\/worlds\/[a-f0-9]{24}\.json$/.test(world.assetUrl)) throw new Error('Пакет світу відсутній у каталозі.');
    const existing = this.pending.get(world.id);
    if (existing) return existing;
    const request = (async () => {
      const response = await fetch(world.assetUrl!, { signal: this.abort.signal });
      if (!response.ok || !response.headers.get('content-type')?.includes('json')) throw new Error(`Не вдалося завантажити світ ${world.name}. Повторіть перехід.`);
      const packet = await response.json() as WorldData;
      if (!packet.graph?.objects || !packet.models || packet.report?.worldFile !== world.id ||
          !world.rooms.every(roomId => packet.graph.objects[roomId]) ||
          Object.entries(packet.graph.objects).some(([key,o]) => !o || key !== String(o.id) || o.sourceWorldId !== world.id || !Number.isSafeInteger(o.id) ||
            (this.data.graph.objects[o.id] && this.data.graph.objects[o.id].sourceWorldId !== world.id))) {
        throw new Error('Некоректний пакет світу: об’єкти або ідентифікатори не відповідають каталогу.');
      }
      if (this.abort.signal.aborted) return;
      Object.assign(this.data.graph.objects, packet.graph.objects);
      Object.assign(this.data.models, packet.models);
      Object.assign(this.data.textureAnimations ??= {}, packet.textureAnimations ?? {});
      world.report = packet.report;
      this.data.audioTracks ??= [];
      for (const track of packet.audioTracks ?? []) if (!this.data.audioTracks.some(t => t.id === track.id)) this.data.audioTracks.push(track);
      this.changed(Object.values(packet.graph.objects));
    })();
    this.pending.set(world.id, request);
    try { await request; } finally { this.pending.delete(world.id); }
  }
  dispose() { this.abort.abort(); }
}
