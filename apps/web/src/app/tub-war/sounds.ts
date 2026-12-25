/**
 * Everything you hear: recordings cut into short takes (sprite.ts), placed
 * left and right of you and dulled by distance, over the air of each place.
 */
import type { Battle, Happening, PlaceId } from "@khelghar/tub-war";
import { SPRITE } from "./sprite";

const BASE = "/audio/tub-war/";
type Take = keyof typeof SPRITE;
type Loop =
  | "lapping"
  | "tap"
  | "drain"
  | "rain"
  | "garden"
  | "night"
  | "fountain"
  | "waves"
  | "gale"
  | "tick";
const AIR: Record<PlaceId, Partial<Record<Loop, number>>> = {
  bath: { lapping: 0.6 },
  sink: { lapping: 0.5 },
  pool: { lapping: 0.45, garden: 0.9 },
  barrel: { rain: 0.9, lapping: 0.3 },
  fountain: { fountain: 0.75, night: 0.8 },
  sea: { waves: 1, lapping: 0.25 },
};

export class Sounds {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private bits: AudioBuffer | null = null;
  private readonly loops = new Map<Loop, { gain: GainNode; source: AudioBufferSourceNode }>();
  private readonly loading = new Set<Loop>();
  private place: PlaceId = "bath";
  private want: Partial<Record<Loop, number>> = {};
  private on = true;
  private paused = false;
  private gone = false;
  private playing = 0;
  private readonly last = new Map<Take, number>();
  /** Where the listener stands: the camera's spot and how it's turned. */
  private ear = { x: 0, z: 12, c: 1, s: 0 };
  private swept = 0;

  /** Browsers only allow sound after a touch or a key. */
  wake() {
    if (this.gone) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      this.out = this.ctx.createGain();
      this.out.gain.value = this.on ? 1 : 0;
      const soft = this.ctx.createDynamicsCompressor();
      soft.threshold.value = -12;
      soft.ratio.value = 5;
      this.out.connect(soft).connect(this.ctx.destination);
      void this.load(this.ctx);
    }
    if (this.ctx.state === "suspended" && !this.paused) void this.ctx.resume().catch(() => {});
  }

  private async read(ac: AudioContext, name: string) {
    const r = await fetch(`${BASE}${name}.mp3`);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return ac.decodeAudioData(await r.arrayBuffer());
  }

  private async load(ac: AudioContext) {
    try {
      this.bits = await this.read(ac, "effects");
      this.air(this.place);
    } catch (e) {
      // The game works without sound.
      if (!this.gone) console.warn("Tin Tide sound failed", e);
    }
  }

  private async start(name: Loop) {
    const { ctx } = this;
    if (!ctx || this.loading.has(name) || this.loops.has(name)) return;
    this.loading.add(name);
    try {
      const buffer = await this.read(ctx, name);
      if (this.gone || !this.out) return;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = 0.1;
      source.loopEnd = Math.max(1, buffer.duration - 0.1);
      const gain = ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(this.out);
      source.start(0, 0.1 + Math.random() * 2);
      this.loops.set(name, { gain, source });
      gain.gain.setTargetAtTime(this.want[name] ?? 0, ctx.currentTime, 0.6);
    } catch {
      /* quieter, but still playable */
    } finally {
      this.loading.delete(name);
    }
  }

  private set(name: Loop, level: number) {
    if (Math.abs((this.want[name] ?? 0) - level) < 0.02) return;
    this.want[name] = level;
    const l = this.loops.get(name);
    if (l && this.ctx) l.gain.gain.setTargetAtTime(level, this.ctx.currentTime, 0.25);
    else if (level > 0) void this.start(name);
  }

  air(place: PlaceId) {
    this.place = place;
    const air = AIR[place];
    for (const name of new Set<Loop>([
      ...(Object.keys(this.want) as Loop[]),
      ...(Object.keys(air) as Loop[]),
    ])) {
      this.want[name] = -1;
      this.set(name, air[name] ?? 0);
    }
  }

  setOn(on: boolean) {
    this.on = on;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05);
  }

  pause(paused: boolean) {
    this.paused = paused;
    if (!this.ctx) return;
    void (paused ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  dispose() {
    this.gone = true;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  /** Play a take. `at` places it on the water; without it, it's the game speaking. */
  play(name: Take, gain = 1, rate = 1, at?: { x: number; z: number }, gap = 0.04) {
    const { ctx, out, bits } = this;
    if (!ctx || !out || !bits || !this.on || ctx.state !== "running") return;
    const now = ctx.currentTime;
    if (this.playing > 20 || now - (this.last.get(name) ?? -1) < gap) return;
    this.last.set(name, now);
    const takes = SPRITE[name] as readonly (readonly [number, number])[];
    if (!takes.length) return;
    const [from, long] = takes[Math.floor(Math.random() * takes.length)];
    const source = ctx.createBufferSource();
    source.buffer = bits;
    source.playbackRate.value = rate * (0.94 + Math.random() * 0.12);
    const g = ctx.createGain();
    let end: AudioNode = g;
    let loud = gain;
    if (at) {
      const dx = at.x - this.ear.x;
      const dz = at.z - this.ear.z;
      const d = Math.hypot(dx, dz);
      loud *= Math.min(1, 12 / (5 + d));
      const pan = ctx.createStereoPanner();
      pan.pan.value = Math.max(
        -0.8,
        Math.min(0.8, ((dx * this.ear.c - dz * this.ear.s) / (d + 3)) * 1.1),
      );
      g.connect(pan);
      end = pan;
      if (d > 14) {
        const dull = ctx.createBiquadFilter();
        dull.type = "lowpass";
        dull.frequency.value = Math.max(1200, 9000 - (d - 14) * 420);
        pan.connect(dull);
        end = dull;
      }
    }
    g.gain.value = loud;
    source.connect(g);
    end.connect(out);
    this.playing++;
    source.onended = () => {
      this.playing--;
      end.disconnect();
    };
    source.start(0, from, long);
  }

  hear(events: Happening[]) {
    for (const e of events) {
      const { size } = e;
      switch (e.kind) {
        case "shot":
          if (e.note === "cork") this.play("pop", 0.9, 1, e, 0.06);
          else if (e.note === "pea") this.play("pea", 0.6, 1, e);
          else if (e.note === "torpedo") this.play("bubbles", 0.8, 1.2, e);
          break;
        case "fuse":
          if (e.note === "bomb") this.play("fizz", 1, 1, e);
          else if (e.note === "paddler" || e.note === "plunger")
            this.play("wind", 1, e.note === "plunger" ? 0.8 : 1.1, e);
          else this.play("fuse", 0.9, 1, e, 0.4);
          break;
        case "hit":
          if (size > 0.2)
            this.play(
              e.note === "raft" || e.note === "galleon"
                ? "wood"
                : e.note === "whale"
                  ? "crash"
                  : "tin",
              0.5 + size * 0.5,
              1,
              e,
            );
          break;
        case "clang":
          this.play(
            e.note === "ice" ? "ice" : e.note === "duck" ? "duck" : "tin",
            0.4,
            1.2,
            e,
            0.1,
          );
          break;
        case "plop":
          this.play(size > 0.4 ? "plop" : "small", 0.3 + size * 0.7, 1.1 - size * 0.2, e, 0.07);
          break;
        case "sink":
          this.play("glug", 1, 1, e);
          this.play("bells", 0.35, 0.8, e, 1);
          break;
        case "ram":
          this.play(e.note === "ice" ? "ice" : "crash", 0.5 + size * 0.6, 1, e, 0.12);
          break;
        case "bump":
          this.play(
            (e.note ?? "").includes("duck")
              ? "duck"
              : (e.note ?? "").includes("ice")
                ? "ice"
                : "wood",
            0.25 + size,
            0.9,
            e,
            0.25,
          );
          break;
        case "boom":
          this.play("boom", e.note === "torpedo" ? 0.6 : 1, e.note === "torpedo" ? 1.25 : 1, e);
          break;
        case "spawn":
          this.play("big", 0.55, 1.1, e, 0.2);
          break;
        case "slam":
          this.play("big", 1, 1.1 - size * 0.2, e);
          this.play("slap", 0.8, 0.8, e);
          break;
        case "thrash":
          this.play("splash", 1, 0.9, e);
          break;
        case "slap":
          this.play("slap", 0.3 + size * 0.5, 1.15 - size * 0.35, e);
          break;
        case "flick":
          this.play("splash", 0.35 + size * 0.45, 1, e, 0.12);
          break;
        case "home":
          this.play(e.note === "escaped" ? "toot" : "duck", 0.8, 1.2, e);
          break;
        case "plug":
          this.play("creak", 1, 1, e);
          this.play("glug", 1, 0.7, e);
          break;
        case "dog":
          if (e.note === "lap") this.play("lap", 1, 1, e);
          else if (e.note === "shake") this.play("shake", 1, 1, e);
          else this.play(Math.random() < 0.4 ? "bark" : "pant", 0.8, 0.9, e);
          break;
        case "whale":
          if (e.note === "rise" || e.note === "stun") this.play("groan", 1, 1, e);
          else if (e.note === "gape") this.play("creak", 1, 0.8, e);
          else if (e.note === "slam") this.play("wind", 1, 0.6, e);
          else if (e.note === "spout") this.play("big", 0.7, 1.2, e);
          else if (e.note === "gulp" || e.note === "spit") this.play("glug", 1, 0.7, e);
          else if (e.note === "dead") {
            this.play("groan", 1, 0.7, e);
            this.play("creak", 1, 0.6, e);
          }
          break;
        case "trick":
          this.play("bell", 0.7, 1.4);
          break;
        case "won":
          this.play("bells", 1, 1);
          this.play("toot", 0.8, 1);
          break;
        case "lost":
          this.play("glug", 0.8, 0.75);
          break;
      }
    }
  }

  /** Every frame: the water under your hand, taps, drains and clockwork. */
  frame(b: Battle, camera: { x: number; z: number; turn: number }) {
    this.ear.x = camera.x;
    this.ear.z = camera.z;
    this.ear.c = Math.cos(camera.turn);
    this.ear.s = Math.sin(camera.turn);
    const f = b.def.forces;
    if (f?.tap) this.set("tap", b.tapOn > 0.1 ? 0.8 : 0);
    if (f?.drain) this.set("drain", b.drainOn > 0.02 ? 0.35 + 0.65 * b.drainOn : 0);
    if (f?.gale) this.set("gale", b.galeOn > 0.1 ? 0.8 : 0);
    const busy = b.ships.some((s) => s.side === "pirate" && !s.gone && !s.body.sunk);
    this.set("tick", busy && b.state === "on" ? 0.6 : 0);
    const h = b.hand;
    const v = Math.hypot(h.vx, h.vz);
    if (h.down && v > 3 && b.time - this.swept > 0.42) {
      this.swept = b.time;
      this.play("sweep", 0.35 + v * 0.05, 0.85 + v * 0.03, h);
    } else if (b.time < this.swept) this.swept = 0;
  }

  click() {
    this.play("wood", 0.35, 1.5);
  }
}
