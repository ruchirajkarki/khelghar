/**
 * Everything you hear, all of it recordings (scripts/art/loopwright/sounds.py).
 * Wheels, wind and voices follow the ride: how fast, how steep, how light.
 */
import type { Failure, PlaceId, Thrill } from "@khelghar/loopwright";
import { CUTS } from "./sound-table";

const BASE = "/audio/loopwright/";
type Cut = keyof typeof CUTS;
type Loop = "roar" | "clack" | "wind" | "chain";
const LOOPS: Loop[] = ["roar", "clack", "wind", "chain"];
/** The air of each place: a recording, and how loud. */
const AIR: Record<PlaceId, [file: string, gain: number]> = {
  seaside: ["harbour", 0.5],
  factory: ["factory", 0.55],
  canyon: ["desert", 0.5],
  storm: ["storm", 0.6],
  clouds: ["highwind", 0.45],
  launchpad: ["generator", 0.4],
  homecoming: ["night", 0.5],
};

const some = (name: string) =>
  (Object.keys(CUTS) as Cut[]).filter((k) => k.replace(/\d+$/, "") === name);
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export class Sounds {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private bed: GainNode | null = null;
  private sheet: AudioBuffer | null = null;
  private loops = new Map<
    Loop,
    { gain: GainNode; source: AudioBufferSourceNode; tone: BiquadFilterNode }
  >();
  private air: { source: AudioBufferSourceNode; gain: GainNode; id: PlaceId } | null = null;
  private airs = new Map<string, Promise<AudioBuffer>>();
  private want: PlaceId | "" = "";
  private on = true;
  private held = false;
  private gone = false;
  private playing = 0;
  private lastOf = new Map<string, number>();
  private lastPick = new Map<string, number>();
  private chainFor = 0;
  private voiceAt = 0;
  private groups = new Map<string, Cut[]>();

  /** Browsers only allow sound after a touch or a key. */
  wake() {
    if (this.gone) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      const c = this.ctx;
      this.out = c.createGain();
      this.out.gain.value = this.on ? 1 : 0;
      const soft = c.createDynamicsCompressor();
      soft.threshold.value = -12;
      soft.ratio.value = 5;
      this.out.connect(soft).connect(c.destination);
      this.bed = c.createGain();
      this.bed.connect(this.out);
      void this.load(c);
    }
    if (this.ctx.state === "suspended" && !this.held) void this.ctx.resume().catch(() => {});
  }

  private async read(name: string): Promise<AudioBuffer> {
    const r = await fetch(`${BASE}${name}.mp3`);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    if (!this.ctx) throw new Error("closed");
    return this.ctx.decodeAudioData(await r.arrayBuffer());
  }

  private async load(c: AudioContext) {
    try {
      this.sheet = await this.read("effects");
      const all = await Promise.all(LOOPS.map((l) => this.read(l)));
      if (this.gone || !this.bed) return;
      LOOPS.forEach((name, i) => {
        const source = c.createBufferSource();
        source.buffer = all[i];
        source.loop = true;
        // Skip the silence an MP3 can start and end with.
        source.loopStart = 0.06;
        source.loopEnd = all[i].duration - 0.06;
        const tone = c.createBiquadFilter();
        tone.type = "lowpass";
        tone.frequency.value = 6000;
        const gain = c.createGain();
        gain.gain.value = 0;
        source
          .connect(tone)
          .connect(gain)
          .connect(this.bed as GainNode);
        source.start(0, 0.06 + Math.random());
        this.loops.set(name, { gain, source, tone });
      });
    } catch (e) {
      // The game works without sound.
      if (!this.gone) console.warn("Half a Coaster plays without sound", e);
    }
  }

  setOn(on: boolean) {
    this.on = on;
    if (this.ctx && this.out) this.out.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.05);
  }

  pause(held: boolean) {
    this.held = held;
    if (!this.ctx) return;
    void (held ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  /** Wheels stop; the place goes on. */
  quiet() {
    if (!this.ctx) return;
    for (const l of this.loops.values()) l.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
  }

  /** The air of a place, fetched when it is first needed. */
  place(id: PlaceId) {
    this.want = id;
    const c = this.ctx;
    if (!c || this.air?.id === id) return;
    const [file, level] = AIR[id];
    let p = this.airs.get(file);
    if (!p) {
      p = this.read(file);
      this.airs.set(file, p);
      p.catch(() => this.airs.delete(file));
    }
    p.then((buffer) => {
      if (this.gone || this.want !== id || !this.bed) return;
      const old = this.air;
      if (old) {
        old.gain.gain.setTargetAtTime(0, c.currentTime, 0.5);
        old.source.stop(c.currentTime + 3);
      }
      const source = c.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = 0.06;
      source.loopEnd = buffer.duration - 0.06;
      const gain = c.createGain();
      gain.gain.value = 0;
      gain.gain.setTargetAtTime(level, c.currentTime, 0.8);
      source.connect(gain).connect(this.bed);
      source.start(0, 0.06);
      this.air = { source, gain, id };
    }).catch(() => {});
  }

  dispose() {
    this.gone = true;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  // --- Single sounds -------------------------------------------------------------------

  private cut(
    name: Cut,
    gain: number,
    rate = 1,
    opt: { dull?: number; pan?: number; wait?: number } = {},
  ) {
    const { ctx, out, sheet } = this;
    if (!ctx || !out || !sheet || !this.on || ctx.state !== "running" || this.playing > 22) return;
    const [at, long] = CUTS[name];
    const source = ctx.createBufferSource();
    source.buffer = sheet;
    source.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    let node: AudioNode = source;
    if (opt.dull) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = opt.dull;
      node = node.connect(f);
    }
    if (opt.pan && ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(opt.pan, -1, 1);
      node = node.connect(p);
    }
    node.connect(g).connect(out);
    this.playing++;
    source.onended = () => {
      this.playing--;
      g.disconnect();
    };
    source.start(ctx.currentTime + (opt.wait ?? 0), at, long);
  }

  /** One of several takes, never the same twice running, and never too often. */
  private one(
    group: string,
    gain: number,
    rate = 1,
    gap = 0.05,
    opt: { dull?: number; pan?: number; wait?: number } = {},
  ) {
    const now = performance.now() / 1000;
    if (now - (this.lastOf.get(group) ?? -9) < gap) return;
    this.lastOf.set(group, now);
    let list = this.groups.get(group);
    if (!list) {
      list = some(group);
      this.groups.set(group, list);
    }
    if (!list.length) return;
    let k = Math.floor(Math.random() * list.length);
    if (list.length > 1 && k === this.lastPick.get(group)) k = (k + 1) % list.length;
    this.lastPick.set(group, k);
    this.cut(list[k], gain * (0.9 + Math.random() * 0.2), rate * (0.95 + Math.random() * 0.1), opt);
  }

  /** Bring the bed down under something important. */
  private duck(to: number, back: number) {
    const { ctx, bed } = this;
    if (!ctx || !bed) return;
    bed.gain.cancelScheduledValues(ctx.currentTime);
    bed.gain.setTargetAtTime(to, ctx.currentTime, 0.04);
    bed.gain.setTargetAtTime(1, ctx.currentTime + back, 0.35);
  }

  private set(name: Loop, gain: number, rate: number, tone: number) {
    const l = this.loops.get(name);
    if (!l || !this.ctx) return;
    const t = this.ctx.currentTime;
    l.gain.gain.setTargetAtTime(gain, t, 0.07);
    l.source.playbackRate.setTargetAtTime(rate, t, 0.08);
    l.tone.frequency.setTargetAtTime(tone, t, 0.08);
  }

  /** Every frame of a ride. */
  ride(
    v: number,
    g: number,
    fall: number,
    air: boolean,
    near: number,
    height: number,
    riders: number,
    falling: boolean,
  ) {
    const k = clamp(v / 32, 0, 1.4);
    const press = clamp(0.55 + g * 0.18, 0.3, 1.3);
    // The roar comes from the rails: none in the air, and harder when pressed down.
    this.set(
      "roar",
      air || falling ? 0 : 0.62 * k ** 1.25 * press,
      0.62 + k * 0.55,
      900 + 5200 * k,
    );
    this.set(
      "clack",
      air || falling ? 0 : 0.34 * clamp(v / 14, 0, 1) * (1 - k * 0.45),
      0.55 + k * 0.95,
      5200,
    );
    // Things close by throw the wind back at you.
    const wall = clamp(1 - (Math.min(near, height) - 2) / 5, 0, 1);
    this.set(
      "wind",
      0.5 * k ** 1.7 * (1 + wall * 0.7),
      0.8 + k * 0.4,
      1400 + 5200 * k + 2400 * wall,
    );
    this.chainFor = Math.max(0, this.chainFor - 1);
    this.set("chain", this.chainFor > 0 ? 0.6 : 0, 0.92, 9000);
    // Someone always yells on the way down.
    const now = performance.now() / 1000;
    if (riders && fall < -0.45 && v > 15 && now > this.voiceAt) {
      this.voiceAt = now + 1.7 + Math.random() * 1.8;
      this.one("scream", 0.16 + 0.05 * riders, 1, 1.2);
    }
  }

  /** Rails going down ahead. */
  lay() {
    this.one("clank", 0.17, 1.05, 0.085, { pan: (Math.random() - 0.5) * 0.5, dull: 7000 });
    if (Math.random() < 0.1) this.one("wrench", 0.07, 1, 1.3);
  }

  chain() {
    this.chainFor = 14;
  }

  thrill(what: Thrill, size: number, riders: number) {
    const loud = clamp(0.2 + riders * 0.05, 0.2, 0.5) * clamp(size, 0.7, 1.4);
    switch (what) {
      case "near":
      case "through":
        this.one("whoosh", 0.65, 1.1, 0.2, { pan: Math.random() < 0.5 ? -0.7 : 0.7 });
        this.one("gasp", loud * 0.8, 1, 2);
        break;
      case "hoop":
        this.one("bell", 0.32, 1.1, 0.3);
        break;
      case "low":
        this.one("splash", 0.25, 1.2, 1);
        this.one("whoop", loud * 0.8, 1, 2);
        break;
      case "drop":
        this.one("scream", loud * 1.1, 1, 1);
        break;
      default:
        this.one("whoop", loud, 1, 0.9);
        if (riders > 2) this.one("scream", loud * 0.6, 1, 2.4, { wait: 0.2 });
    }
  }

  hat() {
    this.one("whoosh", 0.2, 1.6, 0.4);
  }
  snag() {
    this.duck(0.45, 0.5);
    this.one("crash", 0.6, 1, 0.1);
    this.one("clank", 0.5, 0.7, 0);
  }
  gate() {
    this.duck(0.6, 0.4);
    this.one("fire", 0.7, 1.15, 0.2);
    this.one("press", 0.35, 1.2, 0.2);
  }
  board() {
    this.one("whoop", 0.4, 1, 0.1);
    this.one("clank", 0.35, 0.8, 0);
  }
  leap(riders: number) {
    this.duck(0.55, 1.2);
    this.one("gasp", 0.25 + riders * 0.05, 1, 0.5);
    this.one("whoosh", 0.4, 0.75, 0.1);
  }
  land() {
    this.one("crash", 0.5, 0.8, 0.1);
    this.one("press", 0.45, 0.8, 0.1);
    this.one("whoop", 0.4, 1, 0.3, { wait: 0.25 });
  }
  fail(why: Failure, riders: number) {
    this.duck(0.25, 1.1);
    if (why === "rollback") {
      this.one("press", 0.5, 0.7, 0.1);
      this.one("gasp", 0.4, 1, 0.1);
    } else {
      this.one("scream", 0.3 + riders * 0.05, 0.95, 0.1);
      this.one("whoosh", 0.5, 0.7, 0.1);
    }
  }
  restart() {
    this.one("press", 0.4, 1.3, 0.1);
  }
  done() {
    this.quiet();
    this.one("bell", 0.5, 0.9, 0.1);
    this.one("cheer", 0.55, 1, 0.1, { wait: 0.35 });
  }
  thunder(wait: number) {
    this.one("thunder", 0.75 - wait * 0.12, 1, 1, { wait, dull: 6000 - wait * 2000 });
  }
  firework(far: number) {
    this.one("boom", clamp(70 / Math.max(40, far), 0.12, 0.7), 1, 0.12, {
      wait: far / 340,
      dull: 5200,
    });
  }
  rocket() {
    this.duck(0.5, 3);
    this.one("rocket", 0.85, 1, 5);
  }
  whistle() {
    this.one("whistle", 0.4, 1, 9);
  }
}
