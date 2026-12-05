import type { TextureSequence } from './types';

/** Milliseconds; 0 loops infinitely, -1 plays once, positive n repeats n times. */
export function textureFrame(sequence: TextureSequence, elapsed: number): number {
  const durations = sequence.frames.map((_, i) => Math.max(10, sequence.durations[i] || 100));
  const duration = durations.reduce((sum, d) => sum + d, 0);
  if (!duration) return 0;
  if (sequence.loop !== 0 && elapsed >= duration * Math.max(1, sequence.loop + 1)) return durations.length - 1;
  let time = Math.max(0, elapsed) % duration;
  for (let i=0; i<durations.length; i++) { if (time < durations[i]) return i; time -= durations[i]; }
  return 0;
}

export function hologramSide(x: number, y: number, count: number): number {
  if (count < 2) return 0;
  const angle = Math.atan2(x, -y);
  return ((Math.round(angle / (2 * Math.PI) * count) % count) + count) % count;
}
