/**
 * The sound of the tower: recorded clicks, tin, wood and iron (see
 * apps/web/scripts/art/five-of-me-audio.py), placed left and right where they
 * happen. Each of you ticks, so you can hear how many of you there are.
 */
import { TILE, type WorldEvent } from "@khelghar/five-of-me";

const BASE = "/audio/five-of-me/";
const NAMES = [
  ...["tick1", "tick2", "tick3", "tick4", "wind1", "wind2", "click", "step1", "step2", "step3"],
  ...["step4", "hop", "land", "tin", "bump", "lost", "crash", "take", "catch", "throw", "clank1"],
  ...["clank2", "clank3", "plate", "plateoff", "lever", "gateup", "gatedown", "socket", "crack"],
  ...["fall", "creak", "door", "bell"],
] as const;
export type SoundName = (typeof NAMES)[number];

export class TowerSounds {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private buffers = new Map<SoundName, AudioBuffer>();
  private playing = new Set<AudioBufferSourceNode>();
  private winding: AudioBufferSourceNode | null = null;
  private last = new Map<SoundName, number>();
  private n = 0;
  on = true;
  /** Width of the room in tiles, for left and right. */
  width = 14;

  /** Browsers only allow sound after a tap or a key: call this from one. */
  wake() {
    if (!this.on) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      const squeeze = this.ctx.createDynamicsCompressor();
      squeeze.threshold.value = -14;
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.9;
      this.out.connect(squeeze).connect(this.ctx.destination);
      for (const name of NAMES) void this.fetch(name);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  private async fetch(name: SoundName) {
    try {
      const res = await fetch(`${BASE}${name}.mp3`);
      if (!res.ok || !this.ctx) return;
      this.buffers.set(name, await this.ctx.decodeAudioData(await res.arrayBuffer()));
    } catch {
      // The game plays on without that sound.
    }
  }

  mute(on: boolean) {
    this.on = on;
    if (!on) this.hush();
  }

  play(name: SoundName, { x = -1, volume = 1, rate = 1 } = {}) {
    const { ctx, out } = this;
    const buffer = this.buffers.get(name);
    if (!this.on || !ctx || !out || !buffer || ctx.state !== "running") return null;
    // Five of you landing at once is one thud, not five.
    if (ctx.currentTime - (this.last.get(name) ?? -1) < 0.03) return null;
    this.last.set(name, ctx.currentTime);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    // Never quite the same twice.
    this.n = (this.n + 5) % 13;
    source.playbackRate.value = rate * (0.97 + 0.005 * this.n);
    const gain = ctx.createGain();
    gain.gain.value = volume;
    const pan = ctx.createStereoPanner();
    pan.pan.value = x < 0 ? 0 : Math.max(-0.7, Math.min(0.7, (x / this.width - 0.5) * 1.5));
    source.connect(gain).connect(pan).connect(out);
    // The bell rings on over whatever comes next.
    if (name !== "bell") {
      source.onended = () => this.playing.delete(source);
      this.playing.add(source);
    }
    source.start();
    return source;
  }

  /** What just happened in the room. `live` is louder than the copies. */
  hear(events: readonly WorldEvent[], live: number) {
    for (const e of events) {
      const at = { x: e.x / TILE, volume: e.slot >= 0 && e.slot !== live ? 0.5 : 1 };
      const hard = Math.min(1, (e.force ?? 100) / 160);
      switch (e.kind) {
        case "jump":
          this.play("hop", { ...at, volume: at.volume * 0.7 });
          break;
        case "land":
          this.play("land", { ...at, volume: at.volume * (0.35 + 0.65 * hard) });
          break;
        case "shoulders":
          this.play("tin", at);
          break;
        case "clank":
          this.play((["clank1", "clank2", "clank3"] as const)[this.n % 3], {
            ...at,
            volume: 0.25 + 0.75 * hard,
          });
          break;
        case "drop":
          this.play("take", { ...at, rate: 0.85 });
          break;
        case "lever-off":
          this.play("click", { ...at, rate: 0.7 });
          break;
        case "plate-off":
          this.play("plateoff", at);
          break;
        case "flip":
          this.play("plate", { ...at, rate: 1.2 });
          break;
        case "gate":
          this.play(e.force ? "gateup" : "gatedown", at);
          break;
        case "out":
          this.play("crash", at);
          break;
        case "win":
          this.play("door", at);
          break;
        default:
          this.play(e.kind, at);
      }
    }
  }

  footstep(x: number, live: boolean) {
    this.play((["step1", "step2", "step3", "step4"] as const)[this.n % 4], {
      x,
      volume: live ? 0.8 : 0.35,
    });
  }

  /** Tick. Everyone ticks in turn, half a second for the round. */
  tick(slot: number, live: boolean) {
    this.play((["tick1", "tick2", "tick3", "tick4", "click"] as const)[slot], {
      volume: live ? 0.7 : 0.45,
    });
  }

  /** The spring being wound: the sound of a rewind. */
  wind(on: boolean) {
    if (on && !this.winding) {
      this.winding = this.play(this.n % 2 ? "wind1" : "wind2", { rate: 1.25, volume: 0.9 });
      if (this.winding) this.winding.loop = true;
    } else if (!on && this.winding) {
      try {
        this.winding.stop();
      } catch {
        // Already over.
      }
      this.winding = null;
    }
  }

  /** Stop all sound while the page is hidden. */
  sleep(on: boolean) {
    if (on) void this.ctx?.suspend();
    else void this.ctx?.resume();
  }

  hush() {
    this.wind(false);
    for (const s of this.playing) {
      try {
        s.stop();
      } catch {
        // Already over.
      }
    }
    this.playing.clear();
  }

  dispose() {
    this.hush();
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
