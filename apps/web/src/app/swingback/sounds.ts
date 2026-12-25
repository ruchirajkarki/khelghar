/**
 * What the forest sounds like: all recordings (scripts/art/swingback/sounds.py).
 * Hands, leaves and wood close by; the giant under everything; the family far
 * ahead, a little nearer each time.
 */
import type { Game, GameEvent, Hold } from "@khelghar/swingback";
import { SPRITE } from "./sprite";

type Name = keyof typeof SPRITE;
const BASE = "/audio/swingback/";
const MOST = 14;

export class Sounds {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private wet: ConvolverNode | null = null;
  private wetGain: GainNode | null = null;
  private airGain: GainNode | null = null;
  private sheet: AudioBuffer | null = null;
  private air: { name: string; node: AudioBufferSourceNode; gain: GainNode } | null = null;
  private rush: { gain: GainNode; tone: BiquadFilterNode } | null = null;
  private slide: GainNode | null = null;
  private on = true;
  private stopped = false;
  private gone = false;
  private where = "tail";
  private quiet = false;
  private playing = 0;
  private last: Partial<Record<Name, number>> = {};
  private stride = 0;
  private flapAt = 0;
  private rakeAt = -9;
  private far = 1;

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
      this.out.gain.value = this.on ? 0.95 : 0;
      const limit = c.createDynamicsCompressor();
      limit.threshold.value = -12;
      limit.ratio.value = 6;
      this.out.connect(limit).connect(c.destination);
      this.airGain = c.createGain();
      this.airGain.connect(this.out);
      this.wet = c.createConvolver();
      this.wet.buffer = this.room(c, 2.2);
      this.wetGain = c.createGain();
      this.wetGain.gain.value = 0.2;
      this.wet.connect(this.wetGain).connect(this.out);
      void this.load(c);
    }
    if (this.ctx.state === "suspended" && !this.stopped) void this.ctx.resume().catch(() => {});
  }

  /** The echo of a wooded hollow (or, in the ears, a cave): soft noise dying away. */
  private room(c: AudioContext, seconds: number): AudioBuffer {
    const n = Math.floor(seconds * c.sampleRate);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / n;
        low += (Math.random() * 2 - 1 - low) * (0.5 * (1 - t) + 0.06);
        d[i] = low * (1 - t) ** 3.2 * Math.min(1, i / 900);
      }
    }
    return b;
  }

  private async read(c: AudioContext, name: string) {
    const r = await fetch(`${BASE}${name}.mp3`);
    if (!r.ok) throw new Error(`${name}: ${r.status}`);
    return c.decodeAudioData(await r.arrayBuffer());
  }

  private loop(
    c: AudioContext,
    buffer: AudioBuffer,
    to: AudioNode,
  ): [AudioBufferSourceNode, GainNode] {
    const s = c.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    // Skip the silence an MP3 can start and end with.
    s.loopStart = 0.06;
    s.loopEnd = buffer.duration - 0.06;
    const g = c.createGain();
    g.gain.value = 0;
    s.connect(g).connect(to);
    s.start(0, 0.06);
    return [s, g];
  }

  private async load(c: AudioContext) {
    try {
      this.sheet = await this.read(c, "effects");
      this.place(this.where, this.quiet);
      const [rush, slide] = await Promise.all([this.read(c, "rush"), this.read(c, "slide")]);
      if (this.gone || !this.out) return;
      const tone = c.createBiquadFilter();
      tone.type = "lowpass";
      tone.frequency.value = 500;
      tone.connect(this.out);
      this.rush = { gain: this.loop(c, rush, tone)[1], tone };
      this.slide = this.loop(c, slide, this.out)[1];
    } catch (e) {
      // The game works without sound.
      if (!this.gone) console.warn("Swingback sound failed", e);
    }
  }

  /** The air of a place, faded over from the last one. */
  place(name: string, quiet = false) {
    this.where = name;
    this.quiet = quiet;
    const c = this.ctx;
    if (!c || !this.airGain) return;
    if (this.wetGain)
      this.wetGain.gain.value = name === "ears" ? 0.6 : name === "ribs" ? 0.34 : 0.2;
    const level = quiet ? 0.5 : 0.8;
    if (this.air?.name === name) {
      this.air.gain.gain.setTargetAtTime(level, c.currentTime, 0.6);
      return;
    }
    void this.read(c, name).then(
      (b) => {
        if (this.gone || this.where !== name || !this.airGain || this.air?.name === name) return;
        const was = this.air;
        if (was) {
          was.gain.gain.setTargetAtTime(0, c.currentTime, 0.7);
          was.node.stop(c.currentTime + 4);
        }
        const [node, gain] = this.loop(c, b, this.airGain);
        gain.gain.setTargetAtTime(level, c.currentTime, 0.9);
        this.air = { name, node, gain };
      },
      () => {},
    );
  }

  setOn(on: boolean) {
    this.on = on;
    if (this.ctx && this.out)
      this.out.gain.setTargetAtTime(on ? 0.95 : 0, this.ctx.currentTime, 0.05);
  }
  pause(p: boolean) {
    this.stopped = p;
    if (!this.ctx) return;
    void (p ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }
  dispose() {
    this.gone = true;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  private play(
    name: Name,
    gain = 1,
    o: {
      rate?: number;
      pan?: number;
      dull?: number;
      wet?: number;
      after?: number;
      duck?: number;
    } = {},
  ) {
    const { ctx: c, out, sheet } = this;
    if (!c || !out || !sheet || !this.on || c.state !== "running" || this.playing >= MOST) return;
    const takes = SPRITE[name];
    // Never the same take twice running.
    let k = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && k === this.last[name]) k = (k + 1) % takes.length;
    this.last[name] = k;
    const [at, long] = takes[k];
    const s = c.createBufferSource();
    s.buffer = sheet;
    s.playbackRate.value = (o.rate ?? 1) * (0.95 + Math.random() * 0.1);
    const g = c.createGain();
    g.gain.value = gain * (0.9 + Math.random() * 0.15);
    let end: AudioNode = s;
    if (o.dull) {
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = o.dull;
      end = end.connect(f);
    }
    end = end.connect(g);
    if (o.pan) {
      const p = c.createStereoPanner();
      p.pan.value = Math.max(-0.8, Math.min(0.8, o.pan));
      end = end.connect(p);
    }
    end.connect(out);
    if (this.wet && o.wet !== 0) {
      const w = c.createGain();
      w.gain.value = o.wet ?? 0.5;
      end.connect(w).connect(this.wet);
    }
    this.playing++;
    s.onended = () => {
      this.playing--;
      end.disconnect();
    };
    const when = c.currentTime + (o.after ?? 0);
    s.start(when, at, long);
    if (o.duck && this.airGain) {
      // The air makes room for what matters.
      const a = this.airGain.gain;
      a.setTargetAtTime(1 - o.duck, when, 0.05);
      a.setTargetAtTime(1, when + long * 0.7, 0.5);
    }
  }

  private grab(h: Hold, speed: number, pan: number) {
    const g = 0.55 + Math.min(0.45, speed / 34);
    const kind: Name =
      h.kind === "liana"
        ? "grab_vine"
        : h.kind === "bone" || h.kind === "claw"
          ? "grab_bone"
          : h.kind === "fur" || h.kind === "bird"
            ? "grab_fur"
            : "grab_wood";
    this.play(kind, g, { pan });
    if (h.kind === "bird") this.play("bill", 0.7, { pan, after: 0.12 });
    else if (h.kind !== "bone" && speed > 8)
      this.play("creak", 0.75, {
        after: 0.07,
        rate: h.kind === "springy" ? 1.3 : h.kind === "dead" ? 0.8 : 1,
      });
  }

  event(e: GameEvent, g: Game) {
    const to = (x: number, z: number) => ((x - g.p.x) * g.right.x + (z - g.p.z) * g.right.z) / 9;
    switch (e.type) {
      case "grab":
        this.grab(
          e.hold,
          e.speed,
          to((e.hold.a.x + e.hold.b.x) / 2, (e.hold.a.z + e.hold.b.z) / 2),
        );
        break;
      case "release":
        this.play(e.thrown ? "thrown" : "let_go", e.sweet || e.thrown ? 1 : 0.7);
        break;
      case "leap":
        this.play("let_go", 0.9);
        break;
      case "step":
        this.play("step", 0.62 + e.heave * 0.34, { wet: 0.7, duck: 0.35 });
        break;
      case "answer":
        this.play("you", 0.85, { wet: 1, duck: 0.3 });
        break;
      case "call":
        // Fainter the farther there is to go.
        this.play("family", 0.75 - 0.35 * this.far, {
          wet: 1.4,
          dull: 6500 - 4200 * this.far,
          duck: 0.45,
        });
        break;
      case "down":
        this.play(
          e.into === "sea" || e.into === "pool"
            ? "land_water"
            : e.into === "mud"
              ? "land_mud"
              : e.into === "fluff"
                ? "land_fluff"
                : "land_moss",
          1,
        );
        break;
      case "toss":
        this.play("toss", 0.95);
        break;
      case "wall":
        this.play("grab_fur", 0.8);
        break;
      case "slide":
        this.play("land_moss", 0.4, { rate: 1.3 });
        break;
      case "leaf":
        this.play("leaf", 1);
        break;
      case "fruit":
        this.play("fig", e.kind === "fig" ? 0.75 : 1, { wet: 0.2 });
        if (e.kind === "sun") this.play("little", 0.55, { after: 0.12, wet: 1 });
        if (e.kind === "leaf") this.play("let_go", 0.8);
        break;
      case "snap":
        this.play("snap", 1);
        break;
      case "splash":
        this.play("splash", 0.9);
        break;
      case "loop":
        this.play("thrown", 0.6, { rate: 1.2 });
        break;
      case "moment":
        if (e.what === "bolt") this.play("thunder", 1, { wet: 0.8, duck: 0.3 });
        else if (e.what === "storm") this.play("thunder", 0.5, { rate: 0.8, wet: 1 });
        else if (["steps", "sea", "lie-down", "wake", "eye", "lean"].includes(e.what))
          this.play("moan", e.what === "eye" ? 1 : 0.7, { wet: 1, duck: 0.5 });
        else if (e.what === "scratch" || e.what === "shake") this.play("shudder", 1, { wet: 0.8 });
        else if (e.what === "birds" || e.what === "flock" || e.what === "bird")
          for (let i = 0; i < 4; i++) this.play("wing", 0.6, { after: i * 0.21 });
        else if (e.what === "family") this.play("little", 0.8, { wet: 0.8 });
        break;
      case "done":
        this.play("you", 1, { wet: 1, after: 0.2 });
        this.play("family", 0.7 - 0.3 * this.far, {
          wet: 1.3,
          after: 1.1,
          dull: 6500 - 4200 * this.far,
        });
        break;
    }
  }

  frame(g: Game) {
    const { ctx: c, rush } = this;
    if (!c || !rush) return;
    const speed = Math.hypot(g.v.x, g.v.y, g.v.z);
    const k =
      g.mode === "down" || g.mode === "done" ? 0 : Math.max(0, Math.min(1, (speed - 5) / 13));
    const t = c.currentTime;
    rush.gain.gain.setTargetAtTime(
      k * k * 0.75 + Math.min(0.35, Math.hypot(g.wind.x, g.wind.z) * 0.05),
      t,
      0.08,
    );
    rush.tone.frequency.setTargetAtTime(420 + k * 4200, t, 0.08);
    this.slide?.gain.setTargetAtTime(g.mode === "slide" ? 0.75 : 0, t, 0.05);
    if (g.mode === "wall" && g.time > this.stride) {
      this.stride = g.time + 0.155;
      this.play("foot", 0.9, { wet: 0.3 });
    }
    if (g.hold?.kind === "bird" && g.time > this.flapAt) {
      this.flapAt = g.time + 0.66;
      this.play("wing", 1, { wet: 0.3 });
    }
    for (const h of g.course.holds) {
      if (h.kind !== "claw" || Math.abs(h.s - g.s) > 55 || !h.every) continue;
      const turn = Math.floor(g.time / h.every);
      if ((g.time % h.every) / h.every > 0.18 && this.rakeAt !== turn) {
        this.rakeAt = turn;
        this.play("rake", 0.9, { wet: 0.7 });
      }
    }
  }

  /** How much of the giant still lies ahead, 1 to 0. */
  distance(k: number) {
    this.far = k;
  }
  homecoming() {
    for (let i = 0; i < 3; i++) this.play("family", 0.9, { wet: 0.7, after: i * 3.1, duck: 0.4 });
    this.play("little", 0.8, { after: 1.4 });
    this.play("you", 0.9, { after: 2.4 });
    this.play("little", 0.7, { after: 5.2 });
    this.play("moan", 0.7, { after: 4, wet: 1 });
  }
  tap() {
    this.play("tap", 1, { wet: 0 });
  }
}
