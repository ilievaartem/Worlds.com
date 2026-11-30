import type { LegacyObject } from './types';

/** Original local audio only; playback starts after an explicit user gesture. */
export class LegacyAudio {
  private sounds = new Map<number, { audio: HTMLAudioElement; action: LegacyObject; remaining: number }>();
  enabled = false;
  volume = .5;
  constructor(private status: (text: string) => void) {}

  play(action: LegacyObject) {
    if (!action.audioUrl?.startsWith('/imported/audio/')) return;
    const previous = this.sounds.get(action.id);
    if (previous) { previous.audio.currentTime = 0; if (this.enabled) this.start(previous.audio); return; }
    const audio = new Audio(action.audioUrl);
    audio.preload = 'none';
    audio.loop = !!action.continuous || (action.repeat ?? 1) < 0;
    audio.volume = Math.min(1, Math.max(0, action.volume ?? 1)) * this.volume;
    const entry = { audio, action, remaining: Math.max(1, action.repeat ?? 1) };
    audio.onended = () => {
      if (--entry.remaining > 0 && this.enabled) { audio.currentTime = 0; this.start(audio); }
      else this.sounds.delete(action.id);
    };
    audio.onerror = () => this.status('Не вдалося відтворити один зі звуків світу.');
    this.sounds.set(action.id, entry);
    if (this.enabled) this.start(audio);
  }
  private start(audio: HTMLAudioElement) {
    void audio.play().catch(() => this.status('Натисніть «Звук», щоб дозволити відтворення.'));
  }
  configure(enabled: boolean, volume: number) {
    this.enabled = enabled; this.volume = Math.min(1, Math.max(0, volume));
    for (const { audio, action } of this.sounds.values()) {
      audio.volume = Math.min(1, Math.max(0, action.volume ?? 1)) * this.volume;
      if (enabled) this.start(audio); else audio.pause();
    }
  }
  clear() {
    for (const { audio } of this.sounds.values()) { audio.pause(); audio.onended = null; audio.onerror = null; audio.removeAttribute('src'); audio.load(); }
    this.sounds.clear();
  }
}
