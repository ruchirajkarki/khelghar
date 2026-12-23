/**
 * The cave's sound: real recordings (apps/web/scripts/art/echolight-sounds.py),
 * placed around the bat and rung through a cave made of noise. Your own voice
 * comes back off whatever it hits: crisp from stone, wet from water, and not at
 * all from moss.
 */
import {
  type Cave,
  clearance,
  type Event,
  type Game,
  poolAt,
  SOUND_SPEED,
  sample,
  TUNING,
} from "@khelghar/echolight";

const NAMES = [
  "call",
  "chirp",
  "pup1",
  "pup2",
  "drip1",
  "drip2",
  "drip3",
  "cave",
  "colony",
  "wings",
  "stone",
  "loose",
  "bump",
  "step1",
  "step2",
  "step3",
  "crystal",
  "growl",
  "breath",
  "snap",
  "eat",
  "bubbles",
  "splash",
] as const;
type Name = (typeof NAMES)[number];

interface Options {
  /** Where it is, relative to the bat. */
  x?: number;
  y?: number;
  gain?: number;
  rate?: number;
  /** How much of it goes to the cave's reverb. */
  wet?: number;
  delay?: number;
  /** Cut everything above this. */
  dull?: number;
}

export class CaveSounds {
  private ac: AudioContext | null = null;
  private master!: GainNode;
  private hall!: ConvolverNode;
  private buffers = new Map<Name, AudioBuffer>();
  private wings: GainNode | null = null;
  private on = true;
  private turn = 0;
  private gone = false;

  /** Start up. Browsers only allow it from a tap, click or key. */
  unlock() {
    if (this.gone) return;
    if (this.ac) {
      if (this.ac.state === "suspended") void this.ac.resume();
      return;
    }
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ac = new AC();
    this.ac = ac;
    const squash = ac.createDynamicsCompressor();
    squash.threshold.value = -12;
    squash.ratio.value = 5;
    squash.connect(ac.destination);
    this.master = ac.createGain();
    this.master.gain.value = this.on ? 0.9 : 0;
    this.master.connect(squash);
    this.hall = ac.createConvolver();
    this.hall.buffer = this.makeHall(ac);
    const back = ac.createGain();
    back.gain.value = 0.9;
    this.hall.connect(back).connect(this.master);
    void Promise.all(
      NAMES.map(async (n) => {
        try {
          const r = await fetch(`/audio/echolight/${n}.mp3`);
          if (!r.ok) return;
          this.buffers.set(n, await ac.decodeAudioData(await r.arrayBuffer()));
        } catch {
          // A sound that won't load just stays silent.
        }
      }),
    ).then(() => {
      if (this.gone) return;
      this.loop("cave", 0.34);
      this.wings = this.loop("wings", 0);
    });
  }

  /** Stone walls: a few early slaps, then a long tail that loses its top end. */
  private makeHall(ac: AudioContext) {
    const n = Math.floor(ac.sampleRate * 2.8);
    const b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / ac.sampleRate;
        const open = 0.75 * Math.exp(-t * 2.6) + 0.05;
        low += (Math.random() * 2 - 1 - low) * open;
        d[i] = low * Math.exp(-t * 2.3) * Math.min(1, t / 0.02) * 0.5;
      }
      for (let k = 0; k < 7; k++) {
        const at = Math.floor((0.017 + k * 0.021 + Math.random() * 0.012) * ac.sampleRate);
        d[at] += (k % 2 ? -1 : 1) * 0.55 * 0.78 ** k;
      }
    }
    return b;
  }

  private loop(name: Name, gain: number): GainNode | null {
    const buffer = this.buffers.get(name);
    if (!this.ac || !buffer) return null;
    const s = this.ac.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    const g = this.ac.createGain();
    g.gain.value = gain;
    s.connect(g).connect(this.master);
    s.start();
    return g;
  }

  play(name: Name, o: Options = {}) {
    const { ac } = this;
    const buffer = this.buffers.get(name);
    if (!ac || !buffer || !this.on || ac.state !== "running") return;
    const { x = 0, y = 0, gain = 1, rate = 1, wet = 0.4, delay = 0, dull } = o;
    const far = Math.hypot(x, y);
    const level = gain / (1 + (far / 7) ** 1.6);
    if (level < 0.012) return;
    const at = ac.currentTime + delay;
    const s = ac.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = rate;
    let out: AudioNode = s;
    const soft = Math.min(dull ?? 20000, 14000 / (1 + far / 9));
    if (soft < 12000) {
      const f = ac.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = soft;
      out = out.connect(f);
    }
    if (ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.value = Math.max(-0.85, Math.min(0.85, x / 11));
      out = out.connect(p);
    }
    const dry = ac.createGain();
    dry.gain.value = level;
    out.connect(dry).connect(this.master);
    const send = ac.createGain();
    // The further off, the more of it is cave.
    send.gain.value = level * wet * (0.7 + far / 9);
    out.connect(send).connect(this.hall);
    s.start(at);
    s.onended = () => {
      dry.disconnect();
      send.disconnect();
    };
  }

  /** Your voice coming back from the walls around you. */
  private answers(cave: Cave, game: Game, kind: "chirp" | "call") {
    const { bat } = game;
    const reach = TUNING.reach[kind];
    const name = kind;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.3;
      let d = 0.5;
      let x = bat.x;
      let y = bat.y;
      let wet = false;
      while (d < reach) {
        x = bat.x + Math.cos(a) * d;
        y = bat.y + Math.sin(a) * d;
        wet = poolAt(cave, x, y) >= 0;
        if (wet || clearance(cave, x, y) < 0.1) break;
        d += 0.35;
      }
      if (d >= reach) continue;
      const moss = sample(cave, cave.moss, x, y);
      if (moss > 0.4) continue;
      const gain = (kind === "call" ? 0.3 : 0.2) * (1 - d / reach) ** 1.3;
      const at = { x: x - bat.x, y: y - bat.y, delay: 0.05 + (2 * d) / SOUND_SPEED, wet: 0.7 };
      if (wet) {
        this.play(name, { ...at, gain, rate: 0.97, dull: 2400 });
        this.play(name, {
          ...at,
          gain: gain * 0.7,
          rate: 1.025,
          dull: 2400,
          delay: at.delay + 0.03,
        });
      } else this.play(name, { ...at, gain, rate: 1.04 });
    }
  }

  hear(events: Event[], game: Game) {
    const { bat, cave } = game;
    const pick = (n: number) => {
      this.turn = (this.turn + 1) % 997;
      return this.turn % n;
    };
    for (const e of events) {
      const rel = (p: { x: number; y: number }) => ({ x: p.x - bat.x, y: p.y - bat.y });
      if (e.type === "sound") {
        const { sound: s } = e;
        const at = rel(s);
        const wobble = 0.95 + (pick(7) / 7) * 0.1;
        if (s.kind === "chirp" || s.kind === "call") {
          this.play(s.kind, {
            gain: s.kind === "call" ? 0.8 : 0.5,
            wet: s.kind === "call" ? 0.8 : 0.35,
            rate: wobble,
          });
          this.answers(cave, game, s.kind);
        } else if (s.kind === "pup")
          this.play(pick(2) ? "pup1" : "pup2", { ...at, gain: 0.55, rate: wobble, wet: 0.7 });
        else if (s.kind === "drip")
          this.play((["drip1", "drip2", "drip3"] as const)[pick(3)], {
            ...at,
            gain: 0.6,
            rate: wobble,
            wet: 0.9,
          });
        else if (s.kind === "crystal")
          this.play("crystal", {
            ...at,
            gain: 0.55,
            rate: [1, 0.84, 1.12, 0.75][s.id % 4],
            wet: 0.8,
          });
        else if (s.kind === "stone") this.play("stone", { ...at, gain: 1, wet: 1 });
        else if (s.kind === "splash") this.play("splash", { ...at, gain: 0.7, wet: 0.6 });
        else if (s.kind === "bump") this.play("bump", { gain: 0.5, rate: wobble });
        else if (s.kind === "step")
          this.play((["step1", "step2", "step3"] as const)[pick(3)], {
            ...at,
            gain: 0.75,
            rate: wobble,
            wet: 0.8,
          });
        else if (s.kind === "bubbles") this.play("bubbles", { ...at, gain: 0.9 });
        else if (s.kind === "hiss") this.play("breath", { ...at, gain: 1, wet: 0.6 });
      } else if (e.type === "stirred")
        this.play("growl", {
          ...rel(e.hunter),
          gain: 0.8,
          rate: e.hunter.kind === "eel" ? 0.8 : 1,
          wet: 1,
        });
      else if (e.type === "strike" && e.hunter.kind !== "eel")
        this.play("snap", { ...rel(e.hunter), gain: 1 });
      else if (e.type === "eat") this.play("eat", { gain: 0.6, wet: 0.2 });
      else if (e.type === "pupFound") {
        this.play("pup1", { gain: 0.5, rate: 1.1 });
        this.play("pup2", { gain: 0.5, rate: 1.22, delay: 0.17 });
      } else if (e.type === "perch") this.play("wings", { gain: 0.3 });
      else if (e.type === "stoneLoose") this.play("loose", { ...rel(e), gain: 0.8 });
      else if (e.type === "breathless") this.play("chirp", { gain: 0.15, rate: 0.7, dull: 900 });
      else if (e.type === "caught") this.play("snap", { gain: 1, rate: 0.7, wet: 1 });
      else if (e.type === "home") this.play("colony", { gain: 0.35, wet: 0.5 });
    }
    if (this.wings && this.ac) {
      const v = game.status === "flying" ? 0.05 + Math.hypot(bat.vx, bat.vy) * 0.022 : 0;
      this.wings.gain.setTargetAtTime(v, this.ac.currentTime, 0.12);
    }
  }

  /** The colony streaming past, at the very end. */
  exodus() {
    for (const [delay, rate] of [
      [0, 1],
      [2.5, 0.92],
      [5, 1.06],
    ]) {
      this.play("colony", { gain: 0.55, delay, rate });
      this.play("wings", { gain: 0.9, delay: delay + 0.4, rate: rate * 0.9 });
    }
  }

  /** Back to the title: only the cave itself. */
  still() {
    if (this.wings && this.ac) this.wings.gain.setTargetAtTime(0, this.ac.currentTime, 0.1);
  }

  setOn(on: boolean) {
    this.on = on;
    if (this.ac) this.master.gain.setTargetAtTime(on ? 0.9 : 0, this.ac.currentTime, 0.05);
  }
  pause() {
    if (this.ac?.state === "running") void this.ac.suspend();
  }
  resume() {
    if (this.ac?.state === "suspended") void this.ac.resume();
  }
  dispose() {
    this.gone = true;
    void this.ac?.close();
    this.ac = null;
  }
}
