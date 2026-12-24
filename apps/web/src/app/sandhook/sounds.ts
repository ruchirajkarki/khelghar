/**
 * What you hear: real recordings, cut by scripts/art/sandhook/sounds.py, placed
 * round you by distance and side. Things you must hear hush the wind a little.
 */
import type { BeastId, Ride, RideEvent } from "@khelghar/sandhook";
import { SPRITE } from "./sprite";

type Effect = keyof typeof SPRITE;
type Loop = "wind" | "storm" | "slide" | "camp";
export type Scene = "none" | "desert" | "night" | "storm" | "camp" | "ending";

interface Options {
  gain?: number;
  rate?: number;
  /** -1 left, 1 right. */
  pan?: number;
  /** Metres away. */
  far?: number;
  delay?: number;
  /** Important: always plays, and the wind steps back. */
  main?: boolean;
}

const VOICES = 20;
const SAME = 3;
const BEDS: Record<Scene, Partial<Record<Loop, number>>> = {
  none: {},
  desert: { wind: 0.55 },
  night: { wind: 0.32 },
  storm: { storm: 0.75, wind: 0.3 },
  camp: { camp: 0.85, wind: 0.22 },
  ending: { wind: 0.6 },
};

export class Sounds {
  private ac: AudioContext | null = null;
  private master!: GainNode;
  private bed!: GainNode;
  private effects: AudioBuffer | null = null;
  private loops = new Map<Loop, GainNode>();
  private slideRate: AudioBufferSourceNode | null = null;
  private slideTone: BiquadFilterNode | null = null;
  private playing: { name: Effect; until: number; stop: () => void }[] = [];
  private took = new Map<Effect, number>();
  private on = true;
  private gone = false;
  private held = false;
  private now: Scene = "none";
  private creakIn = 0;
  private stepIn = 0;
  private grindIn = 0;
  private breathIn = 3;
  private sailIn = 0;
  private wasTight = 0;

  /** Browsers only allow sound after a tap, click or key. */
  unlock() {
    if (this.gone) return;
    if (this.ac) {
      if (this.ac.state === "suspended" && !this.held) void this.ac.resume();
      return;
    }
    // Nobody has touched the page yet: it would only be refused, with a warning.
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return;
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    this.ac = ac;
    const limit = ac.createDynamicsCompressor();
    limit.threshold.value = -8;
    limit.knee.value = 8;
    limit.ratio.value = 14;
    limit.attack.value = 0.002;
    limit.release.value = 0.15;
    limit.connect(ac.destination);
    this.master = ac.createGain();
    this.master.gain.value = this.on ? 0.9 : 0;
    this.master.connect(limit);
    this.bed = ac.createGain();
    this.bed.connect(this.master);
    const get = async (file: string) => {
      const r = await fetch(`/audio/sandhook/${file}.mp3`);
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      return ac.decodeAudioData(await r.arrayBuffer());
    };
    // A sound that won't load just stays silent.
    get("effects").then(
      (b) => {
        this.effects = b;
      },
      () => {},
    );
    for (const name of ["wind", "slide", "storm", "camp"] as const) {
      get(name).then(
        (b) => this.start(name, b),
        () => {},
      );
    }
  }

  private start(name: Loop, buffer: AudioBuffer) {
    const { ac } = this;
    if (!ac || this.gone) return;
    const src = ac.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    const g = ac.createGain();
    g.gain.value = 0;
    if (name === "slide") {
      const f = ac.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = 1500;
      src.connect(f).connect(g).connect(this.master);
      this.slideTone = f;
      this.slideRate = src;
    } else src.connect(g).connect(this.bed);
    src.start(0, Math.random() * buffer.duration);
    this.loops.set(name, g);
    this.scene(this.now);
  }

  scene(s: Scene) {
    this.now = s;
    const t = this.ac?.currentTime ?? 0;
    for (const [name, g] of this.loops)
      if (name !== "slide") g.gain.setTargetAtTime(BEDS[s][name] ?? 0, t, 0.8);
    this.loops.get("slide")?.gain.setTargetAtTime(0, t, 0.1);
  }

  mute(on: boolean) {
    this.on = on;
    if (this.ac) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ac.currentTime, 0.05);
  }

  pause(on: boolean) {
    this.held = on;
    if (!this.ac) return;
    if (on) void this.ac.suspend();
    else void this.ac.resume();
  }

  play(name: Effect, o: Options = {}) {
    const { ac, effects } = this;
    if (!ac || !effects || !this.on || ac.state !== "running") return;
    const far = o.far ?? 0;
    const near = 1 / (1 + (far / 22) ** 1.5);
    const gain = (o.gain ?? 1) * near;
    if (gain < 0.02) return;
    const t = ac.currentTime + (o.delay ?? 0);
    this.playing = this.playing.filter((p) => p.until > ac.currentTime);
    const same = this.playing.filter((p) => p.name === name);
    if (same.length >= SAME) same[0].stop();
    if (this.playing.length >= VOICES) {
      if (!o.main) return;
      this.playing.shift()?.stop();
    }
    const takes = SPRITE[name];
    // Never the same take twice running.
    let i = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && i === this.took.get(name)) i = (i + 1) % takes.length;
    this.took.set(name, i);
    const [at, length] = takes[i];
    const rate = (o.rate ?? 1) * (0.96 + Math.random() * 0.08);
    const src = ac.createBufferSource();
    src.buffer = effects;
    src.playbackRate.value = rate;
    const g = ac.createGain();
    g.gain.value = gain;
    let out: AudioNode = src;
    if (far > 14) {
      // Air and sand take the top off things far away.
      const f = ac.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = Math.max(700, 14000 / (1 + far / 14));
      out = out.connect(f);
    }
    out = out.connect(g);
    if (o.pan && ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.value = Math.max(-0.85, Math.min(0.85, o.pan));
      out = out.connect(p);
    }
    out.connect(this.master);
    src.start(t, at, length);
    this.playing.push({ name, until: t + length / rate, stop: () => src.stop() });
    if (o.main) {
      const b = this.bed.gain;
      b.cancelScheduledValues(t);
      b.setTargetAtTime(0.45, t, 0.04);
      b.setTargetAtTime(1, t + Math.min(1.4, length), 0.5);
    }
  }

  private from(ride: Ride, p: { x: number; z: number }): { pan: number; far: number } {
    const dx = p.x - ride.me.x;
    const dz = p.z - ride.me.z;
    const far = Math.hypot(dx, dz);
    const side = -dx * Math.sin(ride.facing) + dz * Math.cos(ride.facing);
    return { pan: far > 1 ? (side / far) * Math.min(1, far / 9) * 0.8 : 0, far };
  }

  react(ride: Ride, e: RideEvent) {
    const beast =
      "beast" in e && typeof e.beast === "number" ? ride.beasts[e.beast] : ride.beasts[ride.on];
    const id = beast?.shape.id as BeastId | undefined;
    const there = beast ? this.from(ride, beast.pos) : { pan: 0, far: 0 };
    const up = beast?.place ? 1.3 : 1;
    switch (e.type) {
      case "throw":
        this.play("throw");
        break;
      case "hook":
        this.play("hook", { main: true });
        if (id && ride.hooked?.kind === "beast")
          this.play(id, { ...there, gain: 0.55, delay: 0.12, rate: 1.1 * up });
        break;
      case "miss":
        this.play("throw", { gain: 0.6 });
        break;
      case "drop":
        this.play("fray", { gain: Math.min(0.8, 0.2 + e.tension / 40) });
        break;
      case "snap":
      case "cut":
        this.play("snap", { main: true });
        break;
      case "hop":
        this.play("hop", { gain: 0.5 + e.power * 0.5 });
        break;
      case "land":
        if (e.hard > 9 || e.air > 1) this.play("slam", { gain: Math.min(1, e.hard / 14) });
        else if (e.air > 0.12) this.play("land", { gain: Math.min(1, 0.3 + e.hard / 10) });
        break;
      case "crash":
        this.play("tumble", { main: true });
        break;
      case "thrown":
        this.play("throw", { rate: 0.7 });
        this.play("tumble", { delay: 0.7 });
        break;
      case "bump":
        this.play("land", { gain: Math.min(1, e.hard / 12), rate: 0.8 });
        break;
      case "warn":
        if (id) this.play(id, { ...there, gain: 0.75 });
        break;
      case "tell":
        if (id) this.play(id, { gain: 0.8, rate: 1.12, main: true });
        break;
      case "act":
        this.play(e.trick === "wash" ? "dive" : "burst", { gain: 0.6 });
        break;
      case "dive":
        this.play("dive", there);
        break;
      case "breach":
      case "splash":
        this.play("burst", { ...there, gain: beast?.place ? 0.35 : 1 });
        break;
      case "leap":
        this.play("throw", { ...there, rate: 0.55 });
        this.play("burst", { ...there, gain: 0.7, rate: 1.15 });
        break;
      case "winded":
        this.play("breath", { ...there, gain: 1.3 });
        break;
      case "vault":
        this.play("throw", { rate: 0.85 });
        break;
      case "aboard":
        this.play("land", { rate: 0.85 });
        break;
      case "grab":
        this.play("clench");
        break;
      case "clench":
        this.play("clench", { main: true });
        break;
      case "slip":
        this.play("fray");
        this.play("tumble", { gain: 0.5 });
        break;
      case "spike":
        this.play("free", { main: true });
        if (id) this.play(id, { delay: 0.25, rate: 1.2, main: true });
        break;
      case "freed":
        if (id) this.play(id, { delay: 1.4, rate: 0.85, main: true });
        break;
      case "call":
        this.play("horn", { main: true });
        this.play("burst", { delay: 0.5 });
        this.play(e.beast, { delay: 1.2 });
        break;
      case "mount":
      case "dismount":
        this.play("land");
        break;
      case "past":
        if (e.kind === "gate") this.play("wall", { main: true });
        else this.play("throw", { gain: 0.6, rate: 0.8 });
        break;
      case "hit":
        this.play(e.kind === "gap" ? "tumble" : "wreck", { main: true });
        break;
      case "flag":
        this.play("flag", { gain: 0.9 });
        this.play("sail", { gain: 0.5 });
        break;
      case "relic":
        this.play("relic", { main: true });
        break;
      case "raider":
        this.play("shout", { ...this.from(ride, e.at), gain: 1.4 });
        break;
      case "cutter":
        this.play("shout", { gain: 0.7 });
        break;
      case "capsize":
        this.play("wreck", { ...this.from(ride, e.at), gain: 1.3, main: true });
        this.play("shout", { ...this.from(ride, e.at), delay: 0.9 });
        break;
      case "mark":
        this.play("sizzle", this.from(ride, e.at));
        break;
      case "bolt":
        this.play(ride.land.spec.style === "storm" ? "thunder" : "burst", {
          ...this.from(ride, e.at),
          main: true,
        });
        if (ride.land.spec.style === "storm") this.play("glass", this.from(ride, e.at));
        break;
      case "great":
        this.play("great", { main: true });
        break;
      case "quake":
        this.play("quake", { main: true });
        break;
      case "wake":
        this.play("sleeper", { main: true });
        this.play("quake", { main: true });
        break;
      case "glory":
        this.play("throw", { rate: 0.8 });
        break;
      case "trick":
        this.play("flag", { gain: 0.45, rate: 0.75 });
        break;
    }
  }

  /** The sounds that go on: the board, the rope, breath, feet. */
  ride(ride: Ride, dt: number) {
    const { ac } = this;
    if (!ac || dt <= 0) return;
    const t = ac.currentTime;
    const { board, rope } = ride;
    const slide = this.loops.get("slide");
    const on = ride.mode === "board" && board.grounded;
    const v = Math.min(1.3, board.speed / 30);
    slide?.gain.setTargetAtTime(
      on ? 0.1 + v * 0.34 + Math.min(1, board.spray) * 0.42 : ride.mode === "mount" ? 0.3 : 0,
      t,
      on ? 0.05 : 0.09,
    );
    this.slideTone?.frequency.setTargetAtTime(700 + v * 3600 + board.spray * 3800, t, 0.06);
    this.slideRate?.playbackRate.setTargetAtTime(0.75 + v * 0.4, t, 0.1);
    // Air in your ears at speed.
    this.loops
      .get("wind")
      ?.gain.setTargetAtTime(
        (BEDS[this.now].wind ?? 0) * (0.8 + v * 0.9 + (board.grounded ? 0 : 0.35)),
        t,
        0.25,
      );

    this.creakIn -= dt;
    if (rope.held && ride.mode === "board") {
      const tight = rope.tension / 23;
      if (this.creakIn <= 0 && tight > 0.45) {
        if (rope.strain > 0.55) {
          this.play("fray", { gain: 1 });
          this.creakIn = 0.22;
        } else if (tight > 1) {
          this.play("sing", {
            gain: 0.6 + rope.strain,
            rate: 0.85 + tight * 0.22 + rope.strain * 0.3,
          });
          this.creakIn = 0.5;
        } else {
          this.play("creak", { gain: 0.5 + tight * 0.6, rate: 0.8 + tight * 0.5 });
          this.creakIn = 0.55;
        }
      }
      if (tight > 0.8 && this.wasTight < 0.2) this.play("creak", { gain: 1.1, rate: 1.2 });
      this.wasTight = tight;
    } else this.wasTight = 0;

    if (ride.mode === "back" && ride.running > 0.4) {
      this.stepIn -= dt * ride.running;
      if (this.stepIn <= 0) {
        this.play("step", { gain: 1.2, rate: 0.8 });
        this.stepIn = 0.3;
      }
    }
    if (ride.mode === "heave" && ride.held) {
      this.grindIn -= dt;
      if (this.grindIn <= 0) {
        this.play("grind", { gain: ride.soft ? 0.9 : 0.4, rate: 0.85 + ride.out * 0.4 });
        this.grindIn = 0.55;
      }
    }
    this.breathIn -= dt;
    const b = ride.beast;
    if (this.breathIn <= 0 && b && b.shown > 0.5) {
      this.play("breath", {
        ...this.from(ride, b.pos),
        gain: 1.2,
        rate: b.shape.length > 30 ? 0.8 : 1,
      });
      this.breathIn = b.mood === "winded" ? 1.9 : 3.4 + Math.random() * 2;
    }
    this.sailIn -= dt;
    if (this.sailIn <= 0) {
      const r = ride.raiders.find((x) => !x.over && !x.gone);
      if (r) this.play("sail", { ...this.from(ride, r.pos), gain: 1.5 });
      this.sailIn = 0.8 + Math.random() * 0.5;
    }
  }

  dispose() {
    this.gone = true;
    void this.ac?.close().catch(() => {});
    this.ac = null;
  }
}
