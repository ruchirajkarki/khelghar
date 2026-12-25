/**
 * Everything you hear: recordings of real metal, wood, springs and a piano,
 * cut and mixed by scripts/art/scrapheart/sounds.py. What a thing is made of
 * decides how it sounds, its weight how low. The music is a band of scrap
 * played on the same recordings, busier the closer the fight.
 */
import {
  clamp,
  type Fight,
  type FightEvent,
  type FoeId,
  PIECES,
  type PieceId,
  type PlaceId,
} from "@khelghar/scrapheart";
import { BITS } from "./bits";

const BASE = "/audio/scrapheart/";
type Bit = keyof typeof BITS;
type Loop = "wind" | "sea" | "fire" | "mill" | "train" | "low" | "hum";

const AIR: Record<PlaceId, Partial<Record<Loop, number>>> = {
  heap: { wind: 0.5 },
  crusher: { wind: 0.35, mill: 0.12 },
  belts: { mill: 0.6 },
  train: { train: 0.7, wind: 0.2 },
  beach: { sea: 0.75, wind: 0.2 },
  foundry: { fire: 0.75, low: 0.3 },
  court: { low: 0.75, wind: 0.15 },
};
const CUTS: Record<string, Bit[]> = {
  sheet: ["sheet0", "sheet1", "sheet2", "sheet3", "sheet4"],
  iron: ["iron0", "iron1", "iron2", "iron3", "iron4"],
  hollow: ["hollow0", "hollow1", "hollow2"],
  wood: ["wood0", "wood1", "wood2", "wood3"],
  rubber: ["rubber0", "rubber1"],
  spring: ["spring0", "spring1", "spring2"],
  glass: ["glass0", "glass1"],
  bell: ["bell0", "bell1"],
  piano: ["wood0", "wood2"],
  clamp: ["clamp0", "clamp1", "clamp2", "clamp3"],
  tear: ["tear0", "tear1", "tear2"],
  land: ["land0", "land1", "land2", "land3"],
  step: ["step0", "step1", "step2", "step3"],
  whoosh: ["whoosh0", "whoosh1", "whoosh2"],
  roar: ["roar0", "roar1", "roar2"],
};
/** Piano recordings and the notes they were played at. */
const KEYS: [Bit, number][] = [
  ["pianoC2", 36],
  ["pianoC3", 48],
  ["pianoC4", 60],
  ["pianoC5", 72],
  ["pianoG5", 79],
];

/** Sixteen steps a bar. Digits are how hard, dots are rests. */
interface Beat {
  bpm: number;
  low: string;
  mid: string;
  high: string;
  extra: string;
  bits: [Bit, Bit, Bit, Bit];
}
const BEATS: Record<FoeId, Beat> = {
  rattle: {
    bpm: 96,
    low: "7.....5.7.......",
    mid: "....6.......6..3",
    high: "3.2.3.2.3.2.3.22",
    extra: "..........4.....",
    bits: ["step1", "clamp1", "tick", "spring0"],
  },
  clatter: {
    bpm: 118,
    low: "7...7...7...7...",
    mid: "....6..3....6...",
    high: "4.434.434.434.43",
    extra: "......4.......4.",
    bits: ["step2", "sheet3", "land2", "spring0"],
  },
  bullbar: {
    bpm: 104,
    low: "7..7....7.7.....",
    mid: "....7.......7...",
    high: "2.3.2.3.2.3.2.3.",
    extra: "..............5.",
    bits: ["stomp", "sheet1", "clamp1", "iron4"],
  },
  pop: {
    bpm: 132,
    low: "7..5..7...7..5..",
    mid: "....5.......5.3.",
    high: "3535353535353535",
    extra: "..4.....4.....4.",
    bits: ["step0", "clamp3", "tick", "pop"],
  },
  maestro: {
    bpm: 100,
    low: "7.....7.5.......",
    mid: "....5.......5...",
    high: "2.2.3.2.2.2.3.2.",
    extra: "................",
    bits: ["step3", "wood1", "tick", "wood3"],
  },
  magpie: {
    bpm: 92,
    low: "7.......6..6....",
    mid: "....6.......6...",
    high: "..3...3...3...33",
    extra: "........5.......",
    bits: ["stomp", "hollow1", "land3", "iron4"],
  },
  cinder: {
    bpm: 124,
    low: "7...7..67...7...",
    mid: "....7.......7..4",
    high: "4.4.4.4.4.4.4.44",
    extra: "..5...5...5...5.",
    bits: ["step2", "iron1", "clamp2", "hollow0"],
  },
  king: {
    bpm: 84,
    low: "7.......7.5.....",
    mid: "....7.......7...",
    high: "..3...3...3...3.",
    extra: "7...............",
    bits: ["stomp", "iron0", "clamp1", "bell0"],
  },
};

export class Sounds {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private wet: GainNode | null = null;
  private music: GainNode | null = null;
  private bits: AudioBuffer | null = null;
  private loops = new Map<Loop, GainNode>();
  private on = true;
  private paused = false;
  private gone = false;
  private at: PlaceId = "heap";
  private last = new Map<string, number>();
  private playing = 0;
  private step = 0;
  private due = 0;
  private foe: FoeId | null = null;
  private heat = 0;
  private beatDue = 0;

  /** Browsers only allow sound after a touch or a key. */
  wake() {
    if (this.gone) return;
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch {
        return;
      }
      const ac = this.ctx;
      this.out = ac.createGain();
      this.out.gain.value = this.on ? 0.9 : 0;
      const tame = ac.createDynamicsCompressor();
      tame.threshold.value = -12;
      tame.ratio.value = 5;
      tame.attack.value = 0.003;
      tame.release.value = 0.16;
      this.out.connect(tame).connect(ac.destination);
      this.music = ac.createGain();
      this.music.gain.value = 0.32;
      this.music.connect(this.out);
      // A yard's worth of echo, from noise that dies away.
      const room = ac.createConvolver();
      const n = Math.floor(ac.sampleRate * 1.1);
      const ir = ac.createBuffer(2, n, ac.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        let low = 0;
        for (let i = 0; i < n; i++) {
          low += (Math.random() * 2 - 1 - low) * (0.5 - 0.4 * (i / n));
          d[i] = low * Math.exp((-5.5 * i) / n) * (i < 900 ? i / 900 : 1);
        }
      }
      room.buffer = ir;
      this.wet = ac.createGain();
      this.wet.gain.value = 0.35;
      this.wet.connect(room).connect(this.out);
      void this.load(ac);
    }
    if (this.ctx.state === "suspended" && !this.paused) void this.ctx.resume().catch(() => {});
  }

  private async load(ac: AudioContext) {
    const read = async (name: string) => {
      const r = await fetch(`${BASE}${name}.mp3`);
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return ac.decodeAudioData(await r.arrayBuffer());
    };
    try {
      this.bits = await read("bits");
      for (const name of ["hum", ...(Object.keys(AIR[this.at]) as Loop[])] as Loop[])
        await this.loop(name, read);
      this.place(this.at);
      for (const name of ["wind", "fire", "mill", "train", "sea", "low"] as Loop[])
        await this.loop(name, read);
      this.place(this.at);
    } catch (e) {
      // The game works without sound.
      if (!this.gone) console.warn("Scrapheart sound failed", e);
    }
  }

  private async loop(name: Loop, read: (n: string) => Promise<AudioBuffer>) {
    if (this.loops.has(name)) return;
    const buffer = await read(name);
    const ac = this.ctx;
    if (this.gone || !this.out || !ac) return;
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

  place(id: PlaceId) {
    this.at = id;
    if (!this.ctx) return;
    for (const [name, g] of this.loops)
      if (name !== "hum") g.gain.setTargetAtTime(AIR[id][name] ?? 0, this.ctx.currentTime, 0.8);
  }

  setOn(on: boolean) {
    this.on = on;
    if (this.ctx && this.out)
      this.out.gain.setTargetAtTime(on ? 0.9 : 0, this.ctx.currentTime, 0.05);
  }

  pause(paused: boolean) {
    this.paused = paused;
    if (this.ctx) void (paused ? this.ctx.suspend() : this.ctx.resume()).catch(() => {});
  }

  /** The pause sheet is open: quiet, but still there. */
  duck(on: boolean) {
    if (this.ctx && this.out && this.on)
      this.out.gain.setTargetAtTime(on ? 0.25 : 0.9, this.ctx.currentTime, 0.1);
  }

  private bit(
    name: Bit,
    gain: number,
    o: {
      rate?: number;
      pan?: number;
      wet?: number;
      at?: number;
      to?: AudioNode;
      hold?: number;
    } = {},
  ) {
    const ac = this.ctx;
    if (!ac || !this.bits || !this.out || !this.on || this.paused || gain < 0.01) return;
    // Enough at once: quiet ones make way.
    if (this.playing > 26 || (this.playing > 16 && gain < 0.3)) return;
    const [start, len] = BITS[name];
    const src = ac.createBufferSource();
    src.buffer = this.bits;
    const rate = o.rate ?? 1;
    src.playbackRate.value = rate;
    const g = ac.createGain();
    const t = o.at ?? ac.currentTime;
    const dur = Math.min(len, o.hold ?? len);
    g.gain.setValueAtTime(gain, t);
    g.gain.setValueAtTime(gain, t + Math.max(0, dur / rate - 0.05));
    g.gain.linearRampToValueAtTime(0, t + dur / rate);
    const pan = ac.createStereoPanner();
    pan.pan.value = o.pan ?? 0;
    src
      .connect(g)
      .connect(pan)
      .connect(o.to ?? this.out);
    if (o.wet && this.wet) {
      const w = ac.createGain();
      w.gain.value = o.wet;
      pan.connect(w).connect(this.wet);
    }
    this.playing++;
    src.onended = () => {
      this.playing--;
      pan.disconnect();
    };
    src.start(t, start, dur + 0.02);
  }

  private any(kind: string): Bit {
    const list = CUTS[kind];
    const was = this.last.get(kind) ?? -1;
    let i = Math.floor(Math.random() * list.length);
    if (i === was) i = (i + 1) % list.length;
    this.last.set(kind, i);
    return list[i];
  }

  /** At most one of a kind in so many seconds. */
  private wait(kind: string, seconds: number) {
    const now = this.ctx?.currentTime ?? 0;
    const key = `t${kind}`;
    if (now - (this.last.get(key) ?? -9) < seconds) return true;
    this.last.set(key, now);
    return false;
  }

  /** What a piece says when it's struck: its material, and lower the heavier it is. */
  private struck(id: PieceId | null | undefined, k: number, pan: number, near: number) {
    const p = id ? PIECES[id] : null;
    const kind = p?.sound ?? "sheet";
    const rate =
      clamp(1.22 - Math.log2(1 + (p?.mass ?? 6)) * 0.085, 0.5, 1.2) * (0.94 + Math.random() * 0.12);
    this.bit(this.any(kind), clamp(0.34 + k * 0.36, 0.2, 1) * near, {
      rate,
      pan,
      wet: 0.25 + k * 0.2,
    });
    if (kind === "piano" && !this.wait("jangle", 0.08)) {
      for (let i = 0; i < 3; i++)
        this.note(40 + Math.floor(Math.random() * 40), 0.22 * near, pan, i * 0.02);
    }
  }

  private note(n: number, gain: number, pan = 0, later = 0) {
    let best = KEYS[0];
    for (const k of KEYS) if (Math.abs(k[1] - n) < Math.abs(best[1] - n)) best = k;
    this.bit(best[0], gain, {
      rate: 2 ** ((n - best[1]) / 12),
      pan,
      wet: 0.3,
      at: (this.ctx?.currentTime ?? 0) + later,
      hold: 1.4,
    });
  }

  event(e: FightEvent, pan: number, near: number) {
    if (!this.ctx) return;
    const mine = e.who === 0;
    const v = 0.93 + Math.random() * 0.14;
    switch (e.type) {
      case "hit":
      case "block":
        this.struck(e.piece, e.k, pan, near);
        if (e.other) this.struck(e.other, e.k * 0.6, pan, near * 0.6);
        this.heat = Math.min(1, this.heat + 0.12);
        break;
      case "tear":
        this.bit(this.any("tear"), 0.62 * near, { rate: v, pan, wet: 0.4 });
        if (e.piece && PIECES[e.piece].sound === "wood")
          this.bit("crack", 0.6 * near, { rate: v, pan, wet: 0.3 });
        break;
      case "shatter":
        this.bit("shatter", 0.6 * near, { rate: v, pan, wet: 0.4 });
        break;
      case "clamp":
      case "catch":
        this.bit(this.any("clamp"), (mine ? 0.62 : 0.36) * near, {
          rate: clamp(1.25 - e.k * 0.3, 0.6, 1.25),
          pan,
          wet: 0.12,
        });
        if (mine && e.k > 1.2) this.bit("step1", 0.6, { rate: 0.7 });
        break;
      case "land":
        if (!this.wait("land", 0.05))
          this.bit(this.any("land"), clamp(e.k * 0.5, 0.06, 0.6) * near, {
            rate: clamp(1.2 - e.k * 0.3, 0.5, 1.3) * v,
            pan,
            wet: 0.25,
          });
        break;
      case "step":
        if (e.k > 1.3)
          this.bit("stomp", clamp(e.k * 0.32, 0.2, 0.8) * near, { rate: 0.9 * v, pan, wet: 0.4 });
        else
          this.bit(this.any("step"), clamp(0.12 + e.k * 0.3, 0.1, 0.5) * near, {
            rate: clamp(1.35 - e.k * 0.5, 0.6, 1.35) * v,
            pan,
          });
        break;
      case "swing":
        this.bit(
          e.k > 1.3 ? "whoosh2" : this.any("whoosh"),
          clamp(0.3 + e.k * 0.3, 0.2, 0.8) * near,
          { rate: clamp(1.4 - e.k * 0.35, 0.6, 1.4), pan },
        );
        break;
      case "throw":
        this.bit("throw", 0.8 * near, { rate: v, pan });
        break;
      case "dash":
        this.bit("dash", 0.6 * near, { rate: e.k > 1 ? 0.7 : v, pan });
        break;
      case "pulse":
        this.bit("pulse", 0.8 * near, { rate: 1.1 - e.k * 0.12, pan, wet: 0.3 });
        break;
      case "parry":
        this.bit("parry", 1, { pan, wet: 0.7 });
        break;
      case "surge":
        this.bit("surge", 1, { wet: 0.6 });
        this.bit("glad", 0.6, { at: this.ctx.currentTime + 0.9 });
        break;
      case "bare":
        this.bit(this.any("tear"), 0.7 * near, { rate: 0.8, pan, wet: 0.5 });
        if (mine) this.bit("alone", 0.7);
        break;
      case "heart":
        if (!this.wait(`hurt${e.who}`, 0.18))
          this.bit("hurt", (mine ? 0.65 : 0.4) * near, { rate: mine ? 1 : 0.7, pan });
        break;
      case "stun":
      case "down":
        this.bit("spring2", 0.4 * near, { rate: 0.8, pan, wet: 0.2 });
        if (e.type === "down") this.bit("wall", 0.6 * near, { rate: 1.1, pan, wet: 0.4 });
        break;
      case "bump":
        this.bit("wall", 1 * near, { pan, wet: 0.6 });
        break;
      case "ring":
        this.bit("stomp", clamp(0.5 + e.k * 0.3, 0.4, 1) * near, {
          rate: 1.05 - e.k * 0.15,
          pan,
          wet: 0.5,
        });
        break;
      case "press":
        this.bit("press", 1 * near, { pan, wet: 0.6 });
        break;
      case "shot":
        this.bit("pop", 0.7 * near, { rate: v, pan });
        break;
      case "pop":
        this.bit(this.any("land"), 0.3 * near, { rate: 1.4, pan });
        break;
      case "roar":
        this.bit(this.any("roar"), clamp(0.45 + e.k * 0.25, 0.3, 0.95) * near, {
          rate: clamp(1.3 - e.k * 0.35, 0.5, 1.3),
          pan,
          wet: 0.5,
        });
        break;
      case "phase":
        this.bit(e.k > 1 ? "roar1" : "ding", e.k > 1 ? 1 : 0.6, {
          rate: e.k > 1 ? 0.55 : 1.2,
          pan,
          wet: 0.5,
        });
        break;
      case "note":
        if (e.n !== undefined) this.note(e.n, 0.6 * near, pan, Math.random() * 0.012);
        break;
      case "warn":
        for (let i = 0; i < 3; i++)
          this.bit("ding", 0.75 * near, {
            pan,
            wet: 0.4,
            rate: 0.85,
            at: this.ctx.currentTime + i * 0.3,
          });
        break;
      case "signal":
        this.bit("horn", 0.9, { wet: 0.5 });
        break;
      case "pour":
        this.bit("steam", 1, { rate: 0.6, wet: 0.4 });
        this.bit("stomp", 0.5, { rate: 0.7, wet: 0.5 });
        break;
      case "tide":
        this.bit("splash", 1, { rate: 0.55, wet: 0.5 });
        break;
      case "splash":
        this.bit("wall", 0.6, { pan });
        this.bit("dash", 0.8, { rate: 0.6, pan });
        break;
      case "crane":
        this.bit("iron4", 0.8 * near, { rate: 0.7, pan, wet: 0.5 });
        break;
      case "steal":
        this.bit(this.any("tear"), 0.7, { pan, wet: 0.3 });
        this.bit("hurt", 0.5, { rate: 1.15 });
        break;
      case "friend":
        this.bit(this.any("clamp"), 0.8, { rate: 0.7, wet: 0.3 });
        if (e.n !== undefined && e.n >= 0)
          this.bit("glad", 0.45, {
            rate: 2 ** (([0, 2, 4, 7, 9, 12, 14, 16, 19, 21][e.n % 10] - 7) / 12),
            wet: 0.4,
          });
        break;
      case "keepsake":
        this.bit("found", 0.9, { wet: 0.5 });
        break;
      case "won":
        this.bit("press", 0.8 * near, { pan, wet: 0.6 });
        this.bit("warm", 0.9, { at: this.ctx.currentTime + 0.7, wet: 0.5 });
        break;
      case "lost":
        this.bit("out", 1, { wet: 0.5 });
        break;
    }
  }

  tick() {
    this.bit("tick", 0.6);
  }

  /** Once a frame: the magnet's hum, the heart when it's bare, and the band. */
  frame(g: Fight) {
    const ac = this.ctx;
    if (!ac || !this.bits || this.paused) return;
    const now = ac.currentTime;
    const hum = this.loops.get("hum");
    const pull = g.you.pulling || g.you.surge > 0;
    hum?.gain.setTargetAtTime(pull ? 0.85 : g.foe.pulling ? 0.25 : 0, now, pull ? 0.04 : 0.09);
    const share = g.you.heart / g.you.heartMax;
    if (!g.over && (share < 0.4 || g.you.parts.length === 0) && now > this.beatDue) {
      this.bit("beat", 0.9);
      this.bit("tick", 0.12, { rate: 0.5 });
      this.beatDue = now + 0.5 + share * 0.5;
    }
    this.heat = Math.max(0, this.heat - 0.0025);
    this.band(g, now);
  }

  private band(g: Fight, now: number) {
    if (this.foe !== g.spec.foe) {
      this.foe = g.spec.foe;
      this.step = 0;
      this.due = now + 0.2;
    }
    if (g.over || !this.music) {
      this.due = now + 0.4;
      return;
    }
    const b = BEATS[g.spec.foe];
    const len = 60 / b.bpm / 4;
    if (this.due < now - 0.3) this.due = now;
    while (this.due < now + 0.12) {
      const i = this.step % 16;
      const bar = Math.floor(this.step / 16);
      const hit = (row: string, bit: Bit, gain: number, rate = 1) => {
        const n = +row[i];
        if (n) this.bit(bit, (n / 7) * gain, { at: this.due, rate, to: this.music!, wet: 0.12 });
      };
      const thin = g.you.parts.length === 0;
      hit(b.low, b.bits[0], 1, b.bits[0] === "stomp" ? 0.9 : 0.75);
      if (!thin) hit(b.mid, b.bits[1], 0.7);
      if (!thin && (this.heat > 0.12 || bar % 4 > 1))
        hit(b.high, b.bits[2], 0.75, 1.1 + (i % 4 === 0 ? 0.1 : 0));
      if (this.heat > 0.3 || bar % 4 === 3) hit(b.extra, b.bits[3], 0.6);
      this.step++;
      this.due += len * (i % 2 ? 0.94 : 1.06);
    }
  }

  dispose() {
    this.gone = true;
    if (this.ctx) void this.ctx.close().catch(() => {});
    this.ctx = null;
  }
}
