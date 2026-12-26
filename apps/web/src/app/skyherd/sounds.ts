/**
 * The sound of the valley: recordings placed round the bird, beds that rise and
 * fall with what is near, and one mix that lets the thing that matters through.
 */
import { type Game, maw, type News } from "@khelghar/skyherd";
import { BEDS, TAKES } from "./sprite";

type Take = keyof typeof TAKES;
type Bed = keyof typeof BEDS;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Beds that only some flights need wait until they are wanted. */
const EARLY: Bed[] = ["wind", "rush", "rain", "bells"];

interface Loop {
  gain: GainNode;
  pan: StereoPannerNode;
  want: number;
}

export class SkySounds {
  private ac: AudioContext | null = null;
  private out!: GainNode;
  private under!: GainNode;
  private echo!: ConvolverNode;
  private tape: AudioBuffer | null = null;
  private beds = new Map<Bed, Loop>();
  private asked = new Set<Bed>();
  private last = new Map<Take, number>();
  private when = new Map<string, number>();
  private playing = 0;
  private on = true;
  private hushed = false;
  private gone = false;

  /** Browsers only allow this from a tap, a click or a key. */
  unlock() {
    if (this.gone) return;
    if (this.ac) {
      if (this.ac.state === "suspended" && !this.hushed) void this.ac.resume();
      return;
    }
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    this.ac = ac;
    const squash = ac.createDynamicsCompressor();
    squash.threshold.value = -10;
    squash.ratio.value = 6;
    squash.attack.value = 0.004;
    squash.connect(ac.destination);
    this.out = ac.createGain();
    this.out.gain.value = this.on ? 1 : 0;
    this.out.connect(squash);
    this.under = ac.createGain();
    this.under.connect(this.out);
    this.echo = ac.createConvolver();
    this.echo.buffer = this.mountains(ac);
    const back = ac.createGain();
    back.gain.value = 0.5;
    this.echo.connect(back).connect(this.out);
    void this.fetch("effects").then((b) => {
      this.tape = b;
    });
    for (const b of EARLY) this.bed(b);
  }

  /** Valley walls: a few far slaps and a soft tail. */
  private mountains(ac: AudioContext) {
    const n = Math.floor(ac.sampleRate * 2.4);
    const b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / ac.sampleRate;
        low += (Math.random() * 2 - 1 - low) * (0.5 * Math.exp(-t * 2.2) + 0.04);
        d[i] = low * Math.exp(-t * 2.4) * Math.min(1, t * 9) * 0.5;
      }
      for (const [t, g] of [
        [0.19, 0.42],
        [0.34, 0.27],
        [0.61, 0.16],
      ]) {
        const at = Math.floor((t + c * 0.023) * ac.sampleRate);
        for (let i = 0; i < 900; i++)
          d[at + i] += (Math.random() * 2 - 1) * g * Math.exp(-i / 160) * 0.5;
      }
    }
    return b;
  }

  private async fetch(name: string): Promise<AudioBuffer | null> {
    try {
      const r = await fetch(`/audio/skyherd/${name}.mp3`);
      if (!r.ok || !this.ac) return null;
      return await this.ac.decodeAudioData(await r.arrayBuffer());
    } catch {
      // A sound that won't load stays silent.
      return null;
    }
  }

  private bed(name: Bed): Loop | null {
    const have = this.beds.get(name);
    if (have) return have;
    const ac = this.ac;
    if (!ac || this.asked.has(name)) return null;
    this.asked.add(name);
    void this.fetch(name).then((b) => {
      if (!b || this.gone) return;
      const s = ac.createBufferSource();
      s.buffer = b;
      s.loop = true;
      // Encoders pad the ends: loop inside the clean part.
      s.loopStart = 0.1;
      s.loopEnd = Math.min(b.duration, 0.1 + BEDS[name]);
      const gain = ac.createGain();
      gain.gain.value = 0;
      const pan = ac.createStereoPanner();
      s.connect(gain).connect(pan).connect(this.under);
      s.start(0, Math.random() * BEDS[name]);
      this.beds.set(name, { gain, pan, want: 0 });
    });
    return null;
  }

  setOn(on: boolean) {
    this.on = on;
    if (this.ac) this.out.gain.setTargetAtTime(on ? 1 : 0, this.ac.currentTime, 0.05);
  }

  /** While paused or hidden. */
  hush(quiet: boolean) {
    this.hushed = quiet;
    if (!this.ac) return;
    if (quiet) void this.ac.suspend();
    else void this.ac.resume();
  }

  /** One effect. `far` in metres dulls and softens; `pan` -1 to 1. */
  play(
    name: Take,
    o: {
      gain?: number;
      rate?: number;
      pan?: number;
      far?: number;
      wet?: number;
      duck?: number;
      every?: number;
      delay?: number;
    } = {},
  ) {
    const ac = this.ac;
    if (!ac || !this.tape || !this.on || this.hushed || this.playing > 20) return;
    const now = ac.currentTime;
    if (o.every && now - (this.when.get(name) ?? -9) < o.every) return;
    this.when.set(name, now);
    const takes = TAKES[name];
    let i = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && i === this.last.get(name)) i = (i + 1) % takes.length;
    this.last.set(name, i);
    const far = o.far ?? 0;
    const g = (o.gain ?? 1) / (1 + (far / 85) ** 1.4);
    if (g < 0.02) return;
    const s = ac.createBufferSource();
    s.buffer = this.tape;
    s.playbackRate.value = (o.rate ?? 1) * (0.95 + Math.random() * 0.1);
    const gain = ac.createGain();
    gain.gain.value = g;
    const pan = ac.createStereoPanner();
    pan.pan.value = clamp(o.pan ?? 0, -0.85, 0.85);
    let node: AudioNode = s;
    if (far > 40) {
      const dull = ac.createBiquadFilter();
      dull.type = "lowpass";
      dull.frequency.value = clamp(15000 - far * 42, 1100, 15000);
      node = s.connect(dull);
    }
    node.connect(gain).connect(pan).connect(this.out);
    const wet = (o.wet ?? 0.12) + clamp(far / 500, 0, 0.4);
    if (wet > 0.02) {
      const w = ac.createGain();
      w.gain.value = wet;
      gain.connect(w).connect(this.echo);
    }
    this.playing++;
    s.onended = () => {
      this.playing--;
    };
    const [at, long] = takes[i];
    s.start(now + (o.delay ?? 0), at, long);
    if (o.duck) {
      this.under.gain.cancelScheduledValues(now);
      this.under.gain.setTargetAtTime(1 - o.duck, now, 0.03);
      this.under.gain.setTargetAtTime(1, now + Math.min(1.4, long * 0.5), 0.5);
    }
  }

  beat(hard: number) {
    this.play("beat", { gain: 0.35 + hard * 0.75, rate: 1.05 - hard * 0.1 });
  }

  /** What happened, from where she flies. */
  hear(news: readonly News[], g: Game) {
    const b = g.bird;
    const place = (p: { x: number; y: number; z: number }) => {
      const dx = p.x - b.x;
      const dz = p.z - b.z;
      const far = Math.hypot(dx, p.y - b.y, dz);
      const side = dx * Math.cos(b.yaw) + dz * Math.sin(b.yaw);
      return { far, pan: (side / (far + 12)) * 0.9 };
    };
    const cloud = (id: number) => {
      const c = g.clouds.find((q) => q.id === id);
      return c ? place(c) : { far: 30, pan: 0 };
    };
    for (const n of news) {
      if (n.type === "clap") this.play("clap", { duck: 0.45, wet: 0.35 });
      else if (n.type === "touch") {
        if (n.how === "skim") this.play("splash", { gain: 0.7, every: 0.16 });
        else if (n.how === "brush") this.play("bump", { gain: 0.25, every: 0.4 });
        else this.play("bump", { gain: 1, duck: 0.3, every: 0.3 });
      } else if (n.type === "enter") this.play("enter", { gain: 1, wet: 0.25 });
      else if (n.type === "flinch") {
        const v = n.kind === "lamb" ? "lamb" : n.kind === "fleece" ? "fleece" : "grey";
        this.play(v, { ...cloud(n.cloud), gain: 0.95, every: 0.35, wet: 0.3 });
      } else if (n.type === "merge") this.play("enter", { ...cloud(n.into), rate: 0.7, wet: 0.4 });
      else if (n.type === "split") this.play("tuck", { ...cloud(n.cloud), rate: 1.3 });
      else if (n.type === "snag") this.play("grey", { ...cloud(n.cloud), gain: 0.7, every: 1.5 });
      else if (n.type === "bolt")
        this.play("bolt", { ...place(n.to), gain: 1.2, wet: 0.5, duck: 0.75 });
      else if (n.type === "rod")
        this.play("chime", { gain: 1.1, rate: 1 + n.index * 0.12, delay: 0.5, wet: 0.4 });
      else if (n.type === "fire") {
        const f = place(g.fires[n.index]);
        if (n.what === "out") this.play("hiss", { ...f, gain: 1.2 });
      } else if (n.type === "ship") {
        const s = g.ships.find((q) => q.id === n.ship);
        const at = s ? place(s) : { far: 60, pan: 0 };
        if (n.what === "aim") this.play("creak", { ...at, gain: 1.6, duck: 0.3 });
        else if (n.what === "net") this.play("net", { ...at, gain: 1.5, duck: 0.4 });
        else if (n.what === "cut") this.play("cut", { ...at, gain: 1.4, duck: 0.5 });
        else if (n.what === "stolen") this.play("grey", { ...at, gain: 1.2 });
      } else if (n.type === "wind") {
        if (n.what === "wake") this.play("far", { gain: 1.3, rate: 0.7, duck: 0.4 });
        else if (n.what === "gulp") this.play("far", { gain: 1.1, rate: 1.1 });
        else {
          this.play("far", { gain: 1.4, rate: 0.9, duck: 0.4 });
          this.play("lamb", { gain: 1, delay: 0.3, wet: 0.5 });
          this.play("fleece", { gain: 1, delay: 0.6, wet: 0.5 });
        }
      } else if (n.type === "strays") this.play("fleece", { gain: 0.6, far: 90, wet: 0.6 });
      else if (n.type === "bell") this.play("bell", { gain: 1.4, wet: 0.5, duck: 0.4 });
      else if (n.type === "goal") {
        this.play("chime", { gain: 1, wet: 0.5, duck: 0.3 });
        this.play("chime", { gain: 0.8, rate: 1.26, delay: 0.24, wet: 0.5 });
        const goal = g.plan.goals[n.index];
        if (goal.kind === "rain" && goal.snow) this.play("freeze", { gain: 1.2, delay: 0.4 });
      } else if (n.type === "won") {
        this.play("chime", { gain: 1, rate: 1.5, delay: 0.5, wet: 0.6 });
        this.play("cheer", { gain: 0.8, delay: 1.1, wet: 0.35 });
        this.play("cry", { gain: 0.8, delay: 1.9, wet: 0.6 });
      } else if (n.type === "lost") this.play("grey", { gain: 1, rate: 0.7 });
    }
  }

  /** Set the beds for this moment. `voices`: title and ending hum. */
  mix(g: Game, quiet: boolean, hum: number, dt: number) {
    const ac = this.ac;
    if (!ac || this.hushed) return;
    const b = g.bird;
    const set = (name: Bed, v: number, pan = 0) => {
      if (v <= 0.004 && !this.beds.has(name)) return;
      const l = this.bed(name);
      if (!l) return;
      l.want += (v - l.want) * Math.min(1, dt * 3);
      l.gain.gain.setTargetAtTime(l.want, ac.currentTime, 0.08);
      l.pan.pan.setTargetAtTime(clamp(pan, -0.7, 0.7), ac.currentTime, 0.1);
    };
    const near = (x: number, z: number, r: number) =>
      clamp(1 - Math.hypot(x - b.x, z - b.z) / r, 0, 1);
    const pan = (x: number, z: number) => {
      const dx = x - b.x;
      const dz = z - b.z;
      return ((dx * Math.cos(b.yaw) + dz * Math.sin(b.yaw)) / (Math.hypot(dx, dz) + 20)) * 0.8;
    };
    const fast = clamp((b.speed - 18) / 52, 0, 1);
    const k = quiet ? 0.45 : 1;
    set("wind", 0.6);
    set("rush", (0.1 + fast ** 1.5 * 0.95 + b.tuck * 0.25) * k);
    let rain = 0;
    for (const c of g.clouds)
      if (c.pour > 0 || c.snag > 0.4) rain = Math.max(rain, near(c.x, c.z, 130));
    set("rain", rain * 0.95);
    const lead = g.clouds.find((c) => c.leads);
    if (lead) set("bells", near(lead.x, lead.z, 170) * 0.55 * k, pan(lead.x, lead.z));
    let fire = 0;
    let fx = 0;
    for (const f of g.fires)
      if (f.heat > 0) {
        const v = near(f.x, f.z, 260) * f.heat;
        if (v > fire) {
          fire = v;
          fx = pan(f.x, f.z);
        }
      }
    set("fire", fire * 0.95, fx);
    const cell = Math.floor(b.z / 16) * 128 + Math.floor(b.x / 16);
    const green = g.green[cell] ?? 0;
    const low = clamp(1 - (b.clear - 10) / 70, 0, 1);
    set("stream", g.river > b.z ? near(1010, b.z, 170) * low * 0.8 : 0);
    const night = g.plan.hour === "night";
    set(night ? "night" : "birds", (night ? 0.7 : green * (0.25 + 0.6 * low)) * k);
    const h = g.hunger;
    set(
      "storm",
      h && h.mood !== "gone"
        ? near(h.x, h.z, 420) ** 1.4 * (h.mood === "sleep" ? 0.35 : 1)
        : g.dust && g.dust.z < g.dust.until
          ? clamp(1 - (b.z - g.dust.z) / 320, 0, 1) * 0.9
          : 0,
      h ? pan(h.x, h.z) : 0,
    );
    let ship = 0;
    let sx = 0;
    for (const s of g.ships)
      if (s.mood !== "gone") {
        const v = near(s.x, s.z, 300);
        if (v > ship) {
          ship = v;
          sx = pan(s.x, s.z);
        }
      }
    set("engine", ship * 0.75, sx);
    set("hum", hum * 0.8);
    if (green > 0.7 && low > 0.6 && Math.random() < dt * 0.06)
      this.play("goat", { gain: 0.7, far: 40, pan: Math.random() * 1.4 - 0.7, every: 5 });
    if (Math.random() < dt * 0.018) this.play("cry", { gain: 0.5, far: 30, wet: 0.6, every: 18 });
    void maw;
  }

  dispose() {
    this.gone = true;
    void this.ac?.close();
    this.beds.clear();
    this.tape = null;
  }
}
