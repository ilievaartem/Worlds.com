import type { LegacyObject } from './types';

type Entry = { source?:MediaElementAudioSourceNode; pan?:StereoPannerNode; audio: HTMLAudioElement; action: LegacyObject; remaining: number; gain: number };
const clamp = (value: number | undefined, fallback: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value!)) : fallback;

/** Local audio only; finite sounds never accumulate while muted. */
export class LegacyAudio {
  private context?:AudioContext;
  private yaw=0;
  private sounds = new Map<number, Entry>();
  private listener = { x: 0, y: 0, z: 0 };
  private blockedNotice = false;
  enabled = false;
  volume = .5;
  constructor(private status: (text: string) => void) {}

  play(action: LegacyObject) {
    if (!action.audioUrl?.startsWith('/imported/audio/')) return;
    const looping = !!action.continuous || (action.repeat ?? 1) < 0;
    // Muting must not queue old clicks/door sounds to play on unmute.
    if (!this.enabled && !looping) return;
    let entry = this.sounds.get(action.id);
    if (entry && entry.action.audioUrl !== action.audioUrl) { this.remove(action.id, entry); entry = undefined; }
    if (entry) {
      entry.action = action; entry.remaining = this.repeats(action);
      entry.audio.loop = looping; entry.audio.currentTime = 0;
      this.gain(entry);
      if (this.enabled) this.start(action.id, entry);
      return;
    }
    if (this.sounds.size >= 32) {
      const oldest = this.sounds.entries().next().value as [number, Entry] | undefined;
      if (oldest) this.remove(...oldest);
    }
    const audio = new Audio(action.audioUrl);
    audio.preload = 'none'; audio.loop = looping;
    const created: Entry = { audio, action, remaining: this.repeats(action), gain: 1 };
    audio.onended = () => {
      if (this.sounds.get(action.id) !== created) return;
      if (--created.remaining > 0 && this.enabled) { audio.currentTime = 0; this.start(action.id, created); }
      else this.remove(action.id, created);
    };
    audio.onerror = () => {
      if (this.sounds.get(action.id) !== created) return;
      this.remove(action.id, created);
      this.status('Не вдалося відтворити один зі звуків світу.');
    };
    this.sounds.set(action.id, created); this.gain(created);
    if (this.enabled) this.start(action.id, created);
  }
  private repeats(action: LegacyObject) {
    const repeat = action.repeat ?? 1;
    return Number.isFinite(repeat) ? Math.max(1, Math.min(1000, Math.floor(repeat))) : 1;
  }
  private gain(entry: Entry) {
    const position = entry.action.sourcePosition;
    entry.gain = 1;
    if (position?.every(Number.isFinite) && entry.action.attenuate !== false) {
      const distance = Math.hypot(position[0] - this.listener.x, position[1] - this.listener.y, position[2] - this.listener.z);
      const limit = entry.action.stopDistance ?? 1000;
      if (Number.isFinite(limit) && limit > 0) entry.gain = Math.max(0, 1 - distance / limit);
    }
    if(position&&entry.pan&&position.every(Number.isFinite)){
      const dx=position[0]-this.listener.x,dz=position[2]-this.listener.z;
      const pan=(dx*Math.cos(this.yaw)-dz*Math.sin(this.yaw))/Math.max(1,Math.hypot(dx,dz));
      entry.pan.pan.setTargetAtTime(Math.max(-1,Math.min(1,pan)),entry.pan.context.currentTime,.04);
    }
    entry.audio.volume = clamp(entry.action.volume, 1) * this.volume * entry.gain;
  }
  /** Logical player position, including in third-person view. */
  update(position: { x: number; y: number; z: number },yaw=0) {
    this.yaw=yaw;
    if (![position.x, position.y, position.z].every(Number.isFinite)) return;
    this.listener = { x: position.x, y: position.y, z: position.z };
    for (const entry of this.sounds.values()) this.gain(entry);
  }
  private start(id: number, entry: Entry) {
    if(this.context&&!entry.source&&entry.action.sourcePosition){
      entry.source=this.context.createMediaElementSource(entry.audio);
      entry.pan=this.context.createStereoPanner();
      entry.source.connect(entry.pan).connect(this.context.destination);
    }
    void entry.audio.play().catch(() => {
      if (this.sounds.get(id) !== entry) return;
      if (!entry.audio.loop) this.remove(id, entry);
      if (!this.blockedNotice) { this.blockedNotice = true; this.status('Натисніть «Звук», щоб дозволити відтворення.'); }
    });
  }
  private remove(id: number, entry: Entry) {
    entry.source?.disconnect();entry.pan?.disconnect();
    entry.audio.pause(); entry.audio.onended = null; entry.audio.onerror = null;
    entry.audio.removeAttribute('src'); entry.audio.load();
    if (this.sounds.get(id) === entry) this.sounds.delete(id);
  }
  configure(enabled: boolean, volume: number) {
    if(enabled&&typeof AudioContext!=='undefined'){
      this.context??=new AudioContext();
      if(this.context.state==='suspended')void this.context.resume().catch(()=>this.status('Натисніть для дозволу звуку'));
    }
    const wasEnabled = this.enabled;
    this.enabled = enabled; this.volume = clamp(volume, .5);
    if (enabled && !wasEnabled) this.blockedNotice = false;
    for (const [id, entry] of this.sounds) {
      this.gain(entry);
      if (!enabled) {
        if (entry.audio.loop) entry.audio.pause();
        else this.remove(id, entry);
      } else if (entry.audio.paused) this.start(id, entry);
    }
  }
  dispose(){this.clear();void this.context?.close()}
  clear() {
    for (const [id, entry] of this.sounds) this.remove(id, entry);
    this.blockedNotice = false;
  }
}
