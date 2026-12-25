/**
 * Everything you hear. Sea, brook, gulls, splashes and wood are recordings;
 * steps, straw, shells and wind are built from tiny knocks
 * (scripts/art/wobblekin-sounds.py). Voices come from each body (voice.ts).
 */
import { makeCall, VOICE_RATE, type VoiceBody } from "./voice";

const BASE = "/audio/wobblekin/";
/** Where each short sound sits in bits.wav: start and length. Printed by the script. */
const BITS = {
  grass0: [0.05, 0.264],
  sand0: [0.3639, 0.36],
  stone0: [0.7739, 0.12],
  grass1: [0.9439, 0.264],
  sand1: [1.2579, 0.36],
  stone1: [1.6678, 0.12],
  grass2: [1.8378, 0.264],
  sand2: [2.1518, 0.36],
  stone2: [2.5618, 0.12],
  grass3: [2.7317, 0.264],
  sand3: [3.0457, 0.36],
  stone3: [3.4557, 0.12],
  wood0: [3.6257, 0.1009],
  wood1: [3.7765, 0.1137],
  wood2: [3.9402, 0.24],
  wood3: [4.2302, 0.0567],
  water0: [4.3369, 0.92],
  water1: [5.3069, 0.95],
  water2: [6.3069, 0.75],
  water3: [7.1069, 0.9],
  crack0: [8.0569, 0.62],
  crack1: [8.7268, 0.62],
  straw: [9.3968, 0.75],
  gull0: [10.1968, 1.4],
  gull1: [11.6468, 1.45],
  gull2: [13.1468, 2.2],
} as const;

export type Footing = "grass" | "sand" | "stone" | "wood" | "water";
type Loop = "tide" | "brook" | "wind";
const LOOPS: readonly Loop[] = ["tide", "brook", "wind"];
/** How loud each place's air is. */
const AIR: Record<string, Partial<Record<Loop, number>>> = {
  reed: { tide: 0.12, brook: 0.32 },
  ridge: { tide: 0.12, wind: 0.42 },
  cliff: { tide: 0.34, wind: 0.12 },
  wood: { tide: 0.1, wind: 0.08 },
  dune: { tide: 0.18, wind: 0.14 },
};

export class Sounds {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private bits: AudioBuffer | null = null;
  private loops = new Map<Loop, GainNode>();
  private look = "meadow";
  private on = true;
  private paused = false;
  private gone = false;
  private lastStep = 0;
  private playing = 0;
  private calls = new Map<string, AudioBuffer>();
  private gullTimer: ReturnType<typeof setTimeout> | null = null;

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
      soft.threshold.value = -14;
      this.out.connect(soft).connect(this.ctx.destination);
      void this.load(this.ctx);
    }
    if (this.ctx.state === "suspended" && !this.paused) void this.ctx.resume().catch(() => {});
  }

  private async load(ac: AudioContext) {
    const read = async (name: string) => {
      const r = await fetch(BASE + name);
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return ac.decodeAudioData(await r.arrayBuffer());
    };
    try {
      this.bits = await read("bits.wav");
      for (const name of LOOPS) {
        const buffer = await read(`${name}.mp3`);
        if (this.gone || !this.out) return;
        const source = ac.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        // Skip the silence an MP3 can start and end with.
        source.loopStart = 0.06;
        source.loopEnd = buffer.duration - 0.06;
        const gain = ac.createGain();
        gain.gain.value = 0;
        source.connect(gain).connect(this.out);
        source.start(0, 0.06);
        this.loops.set(name, gain);
      }
      this.place(this.look);
      this.gulls();
    } catch (e) {
      // The game works without sound.
      if (!this.gone) console.warn("Wobblekin sound failed", e);
    }
  }

  private gulls() {
    this.gullTimer = setTimeout(
      () => {
        if (this.gone) return;
        if (!this.paused && this.look !== "burrow") {
          const which = (["gull0", "gull1", "gull2"] as const)[Math.floor(Math.random() * 3)];
          this.bit(which, 0.035 + Math.random() * 0.04, 0.88 + Math.random() * 0.2, 2600);
        }
        this.gulls();
      },
      9000 + Math.random() * 22000,
    );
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
    if (this.gullTimer) clearTimeout(this.gullTimer);
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

  /** The air of a place. */
  place(look: string) {
    this.look = look;
    if (!this.ctx) return;
    const air = AIR[look] ?? { tide: 0.22 };
    for (const [name, gain] of this.loops)
      gain.gain.setTargetAtTime(air[name] ?? 0, this.ctx.currentTime, 0.8);
  }

  private play(
    buffer: AudioBuffer,
    gain: number,
    rate: number,
    from = 0,
    long?: number,
    dull?: number,
  ) {
    const { ctx, out } = this;
    if (!ctx || !out || !this.on || ctx.state !== "running" || this.playing > 18) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    if (dull) {
      const f = ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = dull;
      source.connect(f).connect(g).connect(out);
    } else source.connect(g).connect(out);
    this.playing++;
    source.onended = () => {
      this.playing--;
      g.disconnect();
    };
    source.start(0, from, long);
  }

  private bit(name: keyof typeof BITS, gain: number, rate = 1, dull?: number) {
    if (!this.bits) return;
    const [at, long] = BITS[name];
    this.play(this.bits, gain, rate, at, long, dull);
  }

  /** A foot lands. Big feet sound lower. */
  step(on: Footing, hard: number, foot: number) {
    const now = performance.now();
    // A crowd of feet is a patter, not a wall.
    if (now - this.lastStep < 28) return;
    this.lastStep = now;
    const i = Math.floor(Math.random() * 4);
    const rate = (1.45 - foot * 3.6) * (0.92 + Math.random() * 0.16);
    const loud = { grass: 0.4, sand: 0.42, stone: 0.38, wood: 0.5, water: 0.3 }[on];
    this.bit(`${on}${i}` as keyof typeof BITS, loud * (0.25 + 0.75 * hard), rate);
  }

  call(b: VoiceBody, loud: number, mood: "call" | "cheer" | "sigh" = "call") {
    const { ctx } = this;
    if (!ctx || !this.on) return;
    const key = `${b.seed}:${b.mass.toFixed(2)}:${mood}`;
    let buffer = this.calls.get(key);
    if (!buffer) {
      const data = makeCall(b, mood);
      buffer = ctx.createBuffer(1, data.length, VOICE_RATE);
      buffer.copyToChannel(data, 0);
      if (this.calls.size > 60) this.calls.clear();
      this.calls.set(key, buffer);
    }
    this.play(buffer, 0.42 * loud, 0.96 + Math.random() * 0.08);
  }

  cheer(b: VoiceBody) {
    this.call(b, 1, "cheer");
  }
  sigh(b: VoiceBody) {
    this.call(b, 0.5, "sigh");
  }
  crack() {
    this.bit(Math.random() < 0.5 ? "crack0" : "crack1", 0.6, 0.9 + Math.random() * 0.2);
  }
  rustle() {
    this.bit("straw", 0.6, 0.95 + Math.random() * 0.1);
  }
  coo() {
    this.bit("straw", 0.7, 0.85);
  }
  /** Knuckles on the start log. */
  ready() {
    if (!this.ctx) return;
    this.bit("wood2", 0.6, 0.8);
    setTimeout(() => this.bit("wood2", 0.6, 0.8), 550);
    setTimeout(() => this.bit("wood1", 0.8, 1.15), 1500);
  }
  home() {
    this.bit("wood0", 0.7, 1.1);
  }
}
