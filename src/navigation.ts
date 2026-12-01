import type { WorldData } from './types';
type Destination = { world: string; room: string };
export function destination(data: WorldData, value: Destination) {
  return data.rooms.find(r => (r.worldId ?? '') === value.world && r.name === value.room);
}
export function roomFromUrl(data: WorldData, url: string) {
  const params = new URL(url).searchParams;
  if (!params.has('room')) return undefined;
  return destination(data, { room: params.get('room')!, world: params.get('world') ?? '' });
}
export function locationUrl(data: WorldData, id: number, url: string) {
  const room = data.rooms.find(r => r.id === id); if (!room) return url;
  const next = new URL(url); next.search = ''; next.hash = '';
  next.searchParams.set('world', room.worldId ?? ''); next.searchParams.set('room', room.name);
  return next.toString();
}
export function bookmarkFile(data: WorldData, bookmarks: number[]) {
  return { format: 'worlds-browser-bookmarks', version: 1, places: bookmarks.flatMap(id => { const r = data.rooms.find(r => r.id === id); return r ? [{ world: r.worldId ?? '', room: r.name }] : []; }) };
}
export function readBookmarkFile(data: WorldData, value: unknown): number[] {
  if (!value || typeof value !== 'object') throw new Error('Некоректний файл закладок.');
  const v = value as { format?: string; version?: number; places?: unknown };
  if (v.format !== 'worlds-browser-bookmarks' || v.version !== 1 || !Array.isArray(v.places) || v.places.length > 500) throw new Error('Непідтримуваний формат закладок або понад 500 місць.');
  return [...new Set(v.places.flatMap(p => { if (!p || typeof p !== 'object' || typeof p.world !== 'string' || typeof p.room !== 'string') throw new Error('Некоректне місце у файлі.'); const r = destination(data, p); return r ? [r.id] : []; }))];
}
export function downloadJson(value: unknown, filename: string) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
