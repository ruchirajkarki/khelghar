/** Everything you hear, from recordings cut by scripts/art/high-pressure/sounds.py. */
import type { Game, GameEvent, Vec } from "@khelghar/high-pressure";
import { LOOP, SPRITE } from "./sprite";

const BASE = "/audio/high-pressure/";
type One = keyof typeof SPRITE;
type Loop = keyof typeof LOOP;

/** What the air sounds like in each place. */
const AIR: Record<string, Partial<Record<Loop, number>>> = {
  town: { sea: 0.5, night: 0.6 },
  bakery: { street: 0.7 },
  toys: { street: 0.7 },
  theatre: { night: 0.8 },
  ship: { sea: 0.9 },
  fireworks: { night: 0.8 },
  tower: { wind: 0.6, street: 0.4 },
  railway: { train: 0.75, wind: 0.4 },
  lighthouse: { rain: 0.8, sea: 0.7, wind: 0.5 },
};

export class Sounds {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private bus: GainNode | null = null;
  private bits: AudioBuffer | null = null;
  private loops = new Map<
    Loop,
    { gain: GainNode; pan: StereoPannerNode | null; low: BiquadFilterNode }
  >();
  private wanted = new Set<Loop>();
  private on = true;
  private gone = false;
  private voices = 0;
  private last = new Map<string, number>();
  private stride = 0;
  private ear = { x: 0, y: 0, z: 0, yaw: 0 };
  volume = 0.9;

  /** Call from a tap: browsers only start sound then. */
  async wake() {
    if (this.gone) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      const squeeze = this.ctx.createDynamicsCompressor();
      squeeze.threshold.value = -14;
      squeeze.ratio.value = 5;
      squeeze.attack.value = 0.004;
      squeeze.release.value = 0.2;
      this.out = this.ctx.createGain();
      this.out.gain.value = this.on ? this.volume : 0;
      this.bus = this.ctx.createGain();
      this.bus.connect(squeeze);
      squeeze.connect(this.out);
      this.out.connect(this.ctx.destination);
      try {
        this.bits = await this.fetch("effects");
      } catch {
        // Silence is better than stopping the game.
      }
      for (const l of this.wanted) void this.startLoop(l);
    }
    if (this.ctx.state === "suspended") await this.ctx.resume().catch(() => {});
  }

  private async fetch(name: string): Promise<AudioBuffer> {
    const r = await fetch(`${BASE}${name}.mp3`);
    if (!r.ok) throw new Error(name);
    return this.ctx!.decodeAudioData(await r.arrayBuffer());
  }

  setOn(on: boolean) {
    this.on = on;
    if (this.out && this.ctx)
      this.out.gain.setTargetAtTime(on ? this.volume : 0, this.ctx.currentTime, 0.04);
  }

  pause(quiet: boolean) {
    if (!this.ctx) return;
    if (quiet) void this.ctx.suspend().catch(() => {});
    else void this.ctx.resume().catch(() => {});
  }

  private async startLoop(name: Loop) {
    this.wanted.add(name);
    const c = this.ctx;
    if (!c || this.loops.has(name)) return;
    const gain = c.createGain();
    gain.gain.value = 0;
    const low = c.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 18000;
    const pan = c.createStereoPanner ? c.createStereoPanner() : null;
    low.connect(gain);
    if (pan) gain.connect(pan).connect(this.bus!);
    else gain.connect(this.bus!);
    this.loops.set(name, { gain, pan, low });
    try {
      const buffer = await this.fetch(name);
      if (this.gone || this.loops.get(name)?.gain !== gain) return;
      const s = c.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      // Encoders leave a sliver of silence at the start.
      s.loopStart = 0.06;
      s.loopEnd = Math.min(buffer.duration, 0.06 + LOOP[name]);
      s.connect(low);
      s.start(0, 0.06);
    } catch {
      this.loops.delete(name);
    }
  }

  private loop(name: Loop, gain: number, o: { pan?: number; low?: number; rate?: number } = {}) {
    if (gain > 0.001 && !this.loops.has(name)) void this.startLoop(name);
    const l = this.loops.get(name);
    if (!l || !this.ctx) return;
    const t = this.ctx.currentTime;
    l.gain.gain.setTargetAtTime(gain, t, 0.07);
    if (o.pan !== undefined) l.pan?.pan.setTargetAtTime(o.pan, t, 0.08);
    if (o.low) l.low.frequency.setTargetAtTime(o.low, t, 0.08);
  }

  play(name: One, o: { gain?: number; rate?: number; at?: Vec; gap?: number } = {}) {
    const c = this.ctx;
    if (!c || !this.bits || !this.on || c.state !== "running" || this.voices > 20) return;
    const now = c.currentTime;
    if (o.gap && now - (this.last.get(name) ?? -9) < o.gap) return;
    this.last.set(name, now);
    let gain = o.gain ?? 1;
    let pan = 0;
    let dull = 18000;
    if (o.at) {
      const { d, side } = this.from(o.at);
      gain *= 1 / (1 + d * 0.11);
      if (gain < 0.02) return;
      pan = side;
      dull = Math.max(1400, 18000 - d * 420);
    }
    const s = c.createBufferSource();
    s.buffer = this.bits;
    s.playbackRate.value = (o.rate ?? 1) * (0.95 + Math.random() * 0.1);
    const g = c.createGain();
    g.gain.value = gain;
    let end: AudioNode = s;
    if (dull < 15000) {
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = dull;
      end.connect(f);
      end = f;
    }
    end.connect(g);
    if (pan && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p).connect(this.bus!);
    } else g.connect(this.bus!);
    const [at, long] = SPRITE[name];
    s.start(0, at + 0.03, long);
    this.voices++;
    s.onended = () => {
      this.voices--;
    };
  }

  private any(base: string, n: number, o?: Parameters<Sounds["play"]>[1]) {
    this.play(`${base}${Math.floor(Math.random() * n)}` as One, o);
  }

  private from(p: Vec) {
    const e = this.ear;
    const x = p.x - e.x;
    const z = p.z - e.z;
    const d = Math.hypot(x, p.y - e.y, z);
    const right = x * Math.cos(e.yaw) - z * Math.sin(e.yaw);
    return { d, side: Math.max(-0.85, Math.min(0.85, right / (Math.abs(right) + 5))) };
  }

  on_(e: GameEvent) {
    switch (e.do) {
      case "kick":
        this.any("kick", 2, { gain: 0.5 + e.hard * 0.3 });
        break;
      case "land":
        this.any("land", 2, { gain: Math.min(1, e.hard / 11), gap: 0.12 });
        break;
      case "bump":
        this.play("land1", { gain: Math.min(0.8, e.hard / 14), rate: 1.3, gap: 0.15 });
        break;
      case "couple":
        this.any("clank", 2);
        this.play("kick1", { gain: 0.5, rate: 0.7 });
        break;
      case "snag":
        this.play("clank1", { rate: 0.8 });
        break;
      case "steam":
        this.any("hiss", 3, { at: e.p, gain: 0.7, gap: 0.16 });
        break;
      case "out":
        this.any("hiss", 3, { at: e.p, gain: 1, rate: 0.85, gap: 0.12 });
        break;
      case "catch":
      case "back":
        this.play("whoomp", { at: e.p, gain: e.do === "back" ? 0.6 : 0.3, rate: 1.5, gap: 0.5 });
        break;
      case "spit":
        this.play("hiss1", { at: e.p, rate: 0.6, gap: 0.2 });
        break;
      case "wave":
        this.play("whoomp", { at: e.p, gain: 1.3 });
        break;
      case "yow":
        this.any("yow", 3);
        this.play("hiss0", { rate: 1.3 });
        break;
      case "thrash":
        this.play("kick0", { rate: 0.7 });
        break;
      case "fell":
        this.play("whee1", { rate: 0.6, gain: 0.5 });
        break;
      case "again":
        this.play("bounce0");
        break;
      case "grab":
        if (e.folk.def.kind === "cat") this.any("meow", 3);
        else if (e.folk.def.kind === "spark") this.any("chirp", 2);
        else this.play("flap0", { gain: 0.9 });
        break;
      case "toss":
        this.play("whee0", { gain: 0.4, rate: 1.4 });
        this.play("flap0");
        break;
      case "tumble":
        this.play("land0", { at: e.folk.p });
        this.any("yow", 3, { at: e.folk.p, rate: 0.85 });
        break;
      case "caught":
        this.play("bounce0", { gain: 1.2 });
        this.play("cheer0", { gain: 0.9 });
        break;
      case "safe":
        this.play("flap0", { gain: 0.8, rate: 0.8 });
        this.play("bell", { gain: 0.45, rate: 1.1 });
        if (e.folk.def.kind === "cat") this.play("purr", { gain: 0.9 });
        break;
      case "cross":
        this.play("yow1", { rate: 0.7, gain: 0.8 });
        break;
      case "found":
        this.any("chirp", 2, { at: e.folk.p, gain: 0.7 });
        break;
      case "bounce":
        this.play("bounce0", { gain: 1.1, rate: 0.9 });
        break;
      case "door":
        this.any("door", 2, { at: e.p });
        break;
      case "backdraft":
        this.play("whoomp", { gain: 1.6, rate: 0.8 });
        this.play("bang1", { gain: 0.7, rate: 0.6 });
        break;
      case "smash":
        this.any("glass", 3, { at: e.p });
        break;
      case "wheel":
        this.play("clank0");
        this.play("squeak0", { rate: 0.8 });
        break;
      case "drench":
        this.play("drench", { at: e.p, gain: 1.8 });
        break;
      case "groan":
        this.any("groan", 2, { at: e.p, gain: 1.6 });
        break;
      case "crash":
        this.play("crash", { at: e.p, gain: 1.9 });
        break;
      case "bang":
        this.any("bang", 2, { at: e.p, gain: 1.7 });
        this.any("whee", 2, { at: e.p, gain: 0.6 });
        break;
      case "foam":
      case "bread":
        this.play("clank0", { rate: 1.3 });
        break;
      case "content":
        this.play("cheer0", { gain: 0.6, rate: 1.1 });
        break;
      case "sneeze":
        this.play("chirp1", { rate: 1.2 });
        this.play("whoomp", { gain: 0.4, rate: 1.9 });
        break;
      case "cold":
        this.any("chirp", 2, { rate: 0.6 });
        break;
      case "glimpse":
        this.any("chirp", 2, { gain: 0.8 });
        break;
      case "say":
        if (e.who === "Station") this.any("radio", 2, { gain: 0.7 });
        break;
      case "won":
        this.play("cheer1", { gain: 1.1 });
        this.play("bell", { gain: 0.7 });
        break;
      case "lost":
        this.play("crash", { gain: 1.1 });
        break;
      default:
        break;
    }
  }

  /** Once a frame: loops that follow what is going on. */
  update(g: Game, dt: number, quiet = false) {
    const e = this.ear;
    e.x = g.p.x;
    e.y = g.p.y;
    e.z = g.p.z;
    e.yaw = g.look.yaw;
    const k = quiet ? 0.35 : 1;
    this.loop("jet", g.jet * (g.mode === "off" ? 0 : 0.75) * k, {
      low: g.mode === "fly" ? 5200 : 14000,
    });
    // The loudest fire near you, and how much there is in all.
    let near = 0;
    let side = 0;
    for (const s of g.fire.spots) {
      if (s.flame <= 0) continue;
      const q = this.from(s.p);
      const w = s.flame / (1 + q.d * q.d * 0.05);
      near += w;
      side += w * q.side;
    }
    const pan = near > 0 ? side / near : 0;
    this.loop("fire", Math.min(1, near * 0.22) * k, { pan });
    this.loop("roar", Math.min(0.85, Math.max(0, near - 2.5) * 0.07) * k, { pan: pan * 0.5 });
    const air = AIR[g.place.id] ?? { night: 0.7, wind: 0.2 };
    for (const n of ["night", "street", "sea", "train", "wind", "rain"] as const) {
      const gust = n === "wind" ? Math.min(0.6, Math.hypot(g.gust.x, g.gust.z) * 0.07) : 0;
      const want = (air[n] ?? 0) + gust;
      if (want > 0 || this.loops.has(n)) this.loop(n, want * k);
    }
    const heli = g.tanks.find((t) => t.def.tour);
    if (heli) {
      const q = this.from(heli.p);
      this.loop("heli", (1.1 / (1 + q.d * 0.09)) * k, { pan: q.side });
    }
    const piano = g.folk.find((f) => f.def.wants === "piano" && !f.content && !f.out);
    if (piano || this.loops.has("waltz")) {
      const q = piano ? this.from(piano.p) : { d: 99, side: 0 };
      this.loop("waltz", piano ? (0.95 / (1 + q.d * 0.09)) * k : 0, {
        pan: q.side,
        low: Math.max(900, 9000 - q.d * 320),
      });
    }
    // Boots.
    const speed = Math.hypot(g.v.x, g.v.z);
    if (g.grounded && speed > 1 && !quiet) {
      this.stride += dt * speed;
      if (this.stride > 1.45) {
        this.stride = 0;
        this.any("step", 3, { gain: 0.55 });
      }
    }
    if (g.shells.some((s) => !s.gone && s.spot.flame > 0)) this.play("fuse", { gap: 1.2 });
  }

  quietLoops() {
    for (const [, l] of this.loops)
      if (this.ctx) l.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
  }

  dispose() {
    this.gone = true;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
