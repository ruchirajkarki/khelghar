/**
 * The cave's sound. Every effect is a real recording, cut and balanced by
 * apps/web/scripts/art/echolight/sounds.py, with several takes of each. This
 * places them round the bat: panned towards where they arrive from, dulled by
 * every corner they turned, and rung through a cave as big as the one you're in.
 * Your own voice comes back off whatever it hits: hard from stone, wavering
 * from water, and not at all from moss.
 */
import {
  type Cave,
  clearance,
  type Event,
  FAR,
  type Game,
  poolAt,
  SOUND_SPEED,
  type Sound,
  sample,
  TUNING,
  travelled,
} from "@khelghar/echolight";
import { SPRITE } from "./sprite";

type Effect = keyof typeof SPRITE;

interface Options {
  /** Where it is, relative to the bat. */
  x?: number;
  y?: number;
  /** How far it came round the corners, if that's known. */
  path?: number;
  gain?: number;
  rate?: number;
  /** How much of it goes to the cave's echo. */
  wet?: number;
  delay?: number;
  /** 0 can be dropped when it's busy, 2 always plays and hushes the ambience. */
  rank?: 0 | 1 | 2;
}

/** Sounds at once. Beyond this the least important gives way. */
const VOICES = 18;
/** Copies of one effect at once. */
const SAME = 3;
const AMBIENCE = 0.34;

interface Voice {
  name: Effect;
  rank: number;
  until: number;
  stop: () => void;
}

export class CaveSounds {
  private ac: AudioContext | null = null;
  private master!: GainNode;
  private small!: ConvolverNode;
  private large!: ConvolverNode;
  /** The ambience runs through here, so it can step back. */
  private bed!: GainNode;
  private effects: AudioBuffer | null = null;
  private colony: AudioBuffer | null = null;
  private voices: Voice[] = [];
  private last = new Map<Effect, number>();
  private on = true;
  private gone = false;
  /** How big the space round the bat is, 0 a crack, 1 a hall. */
  private size = 0.4;
  private breaths = 3;
  private flutter = 0;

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
    // The last word on loudness: nothing gets past it to clip.
    const limit = ac.createDynamicsCompressor();
    limit.threshold.value = -9;
    limit.knee.value = 8;
    limit.ratio.value = 12;
    limit.attack.value = 0.002;
    limit.release.value = 0.16;
    limit.connect(ac.destination);
    this.master = ac.createGain();
    this.master.gain.value = this.on ? 0.9 : 0;
    this.master.connect(limit);
    this.bed = ac.createGain();
    this.bed.connect(this.master);
    this.small = this.space(0.9, 5.2, 0.009, 0.85);
    this.large = this.space(2.9, 2.2, 0.024, 0.95);
    const load = async (file: string) => {
      const r = await fetch(`/audio/echolight/${file}.mp3`);
      if (!r.ok) throw new Error(`${file}: ${r.status}`);
      return ac.decodeAudioData(await r.arrayBuffer());
    };
    // A sound that won't load just stays silent.
    load("effects").then(
      (b) => {
        this.effects = b;
      },
      () => {},
    );
    load("colony").then(
      (b) => {
        this.colony = b;
      },
      () => {},
    );
    load("cave").then(
      (b) => {
        if (this.gone) return;
        const s = ac.createBufferSource();
        s.buffer = b;
        s.loop = true;
        const g = ac.createGain();
        g.gain.value = AMBIENCE;
        s.connect(g).connect(this.bed);
        s.start();
      },
      () => {},
    );
  }

  /** Stone walls: a few early slaps, then a tail that loses its top end. */
  private space(seconds: number, fade: number, first: number, level: number): ConvolverNode {
    const ac = this.ac as AudioContext;
    const n = Math.floor(ac.sampleRate * seconds);
    const b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let low = 0;
      for (let i = 0; i < n; i++) {
        const t = i / ac.sampleRate;
        const open = 0.75 * Math.exp(-t * (fade + 0.4)) + 0.05;
        low += (Math.random() * 2 - 1 - low) * open;
        d[i] = low * Math.exp(-t * fade) * Math.min(1, t / (first * 1.4)) * 0.5;
      }
      for (let k = 0; k < 7; k++) {
        const at = Math.floor(
          (first * (1 + k * 0.9) + Math.random() * first * 0.6) * ac.sampleRate,
        );
        if (at < n) d[at] += (k % 2 ? -1 : 1) * 0.55 * 0.78 ** k;
      }
    }
    const node = ac.createConvolver();
    node.buffer = b;
    const back = ac.createGain();
    back.gain.value = level;
    node.connect(back).connect(this.master);
    return node;
  }

  /** The ambience steps back a moment for something that matters. */
  private hush(depth: number, seconds: number) {
    if (!this.ac) return;
    const { gain } = this.bed;
    const t = this.ac.currentTime;
    gain.cancelScheduledValues(t);
    gain.setTargetAtTime(depth, t, 0.03);
    gain.setTargetAtTime(1, t + seconds, 0.35);
  }

  play(name: Effect, o: Options = {}) {
    const { ac, effects } = this;
    if (!ac || !effects || !this.on || ac.state !== "running") return;
    const { x = 0, y = 0, gain = 1, rate = 1, wet = 0.4, delay = 0, rank = 1 } = o;
    const straight = Math.hypot(x, y);
    const path = Math.max(straight, o.path ?? straight);
    const level = (gain * 0.9) / (1 + (path / 7.5) ** 1.7);
    if (level < 0.012) return;

    const now = ac.currentTime;
    this.voices = this.voices.filter((v) => v.until > now);
    const same = this.voices.filter((v) => v.name === name);
    if (same.length >= SAME) same[0].stop();
    if (this.voices.length >= VOICES) {
      const least = this.voices.reduce((a, b) => (b.rank < a.rank ? b : a));
      if (least.rank > rank) return;
      least.stop();
    }

    // Never the same take twice running, nor quite the same pitch or level.
    const takes = SPRITE[name] as [number, number][];
    let k = Math.floor(Math.random() * takes.length);
    if (k === this.last.get(name)) k = (k + 1) % takes.length;
    this.last.set(name, k);
    const [start, length] = takes[k];
    const s = ac.createBufferSource();
    s.buffer = effects;
    const speed = rate * (0.965 + Math.random() * 0.07);
    s.playbackRate.value = speed;
    const loud = level * (0.86 + Math.random() * 0.24);

    let out: AudioNode = s;
    // Air takes a little off the top; every corner takes a lot.
    const bent = path / Math.max(1, straight + 0.5);
    const clear = 15000 / (1 + path / 11) / Math.max(1, bent) ** 1.9;
    if (clear < 11500) {
      const f = ac.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = Math.max(650, clear);
      out = out.connect(f);
    }
    if (ac.createStereoPanner && straight > 0.3) {
      const p = ac.createStereoPanner();
      p.pan.value = Math.max(-0.9, Math.min(0.9, x / 8.5));
      out = out.connect(p);
    }
    const dry = ac.createGain();
    // Far off, you hear more of the cave than of the thing.
    dry.gain.value = loud * (1 - Math.min(0.45, path / 40));
    out.connect(dry).connect(this.master);
    const send = loud * wet * (0.65 + path / 10);
    const a = ac.createGain();
    a.gain.value = send * (1 - this.size);
    const b = ac.createGain();
    b.gain.value = send * this.size;
    out.connect(a).connect(this.small);
    out.connect(b).connect(this.large);
    s.start(now + delay, start, length);
    const voice: Voice = {
      name,
      rank,
      until: now + delay + length / speed,
      stop: () => {
        dry.gain.setTargetAtTime(0, ac.currentTime, 0.015);
        s.stop(ac.currentTime + 0.08);
        voice.until = 0;
      },
    };
    this.voices.push(voice);
    s.onended = () => {
      dry.disconnect();
      a.disconnect();
      b.disconnect();
    };
    if (rank === 2 && level > 0.12) this.hush(0.42, delay + Math.min(1.1, length));
  }

  /** Something the rules made a sound with: it arrives by the way it really came. */
  private from(game: Game, name: Effect, s: Sound, o: Options = {}) {
    const { bat } = game;
    let x = s.x - bat.x;
    let y = s.y - bat.y;
    const path = travelled(s.spread, bat.x, bat.y);
    const straight = Math.hypot(x, y);
    if (path < FAR && path > straight * 1.25) {
      // Round a corner, it seems to come from the corner.
      const e = 0.9;
      const at = (dx: number, dy: number) =>
        Math.min(60, travelled(s.spread, bat.x + dx, bat.y + dy));
      const gx = at(e, 0) - at(-e, 0);
      const gy = at(0, e) - at(0, -e);
      const l = Math.hypot(gx, gy);
      if (l > 0.05) {
        x = (-gx / l) * straight;
        y = (-gy / l) * straight;
      }
    }
    // Past its reach it's a rumour: far, and dull.
    this.play(name, { ...o, x, y, path: path < FAR ? path : straight * 1.9 + 6 });
  }

  /** Your voice coming back from the walls around you, and how big that says the cave is. */
  private answers(cave: Cave, game: Game, kind: "chirp" | "call") {
    const { bat } = game;
    const reach = TUNING.reach[kind];
    let space = 0;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 + 0.3;
      let d = 0.5;
      let x = bat.x;
      let y = bat.y;
      let wet = false;
      while (d < 17) {
        x = bat.x + Math.cos(a) * d;
        y = bat.y + Math.sin(a) * d;
        wet = poolAt(cave, x, y) >= 0;
        if (wet || clearance(cave, x, y) < 0.1) break;
        d += 0.35;
      }
      space += Math.min(9, d) / 8;
      if (d >= reach || sample(cave, cave.moss, x, y) > 0.4) continue;
      const gain = (kind === "call" ? 0.75 : 0.55) * (1 - d / reach) ** 1.2;
      this.play(wet ? "echo_water" : "echo_stone", {
        x: x - bat.x,
        y: y - bat.y,
        path: d * 0.5,
        gain,
        delay: 0.05 + (2 * d) / SOUND_SPEED,
        wet: 0.55,
        rate: kind === "call" ? 0.74 : 1,
        rank: 0,
      });
    }
    this.size = Math.min(0.95, Math.max(0.08, (space - 1.6) / 4.2));
  }

  hear(events: Event[], game: Game) {
    const { bat, cave } = game;
    for (const e of events) {
      const rel = (p: { x: number; y: number }) => rel_(p, bat);
      if (e.type === "sound") {
        const { sound: s } = e;
        const { kind } = s;
        if (kind === "chirp" || kind === "call") {
          this.play(kind, { wet: kind === "call" ? 0.75 : 0.35, rank: kind === "call" ? 2 : 1 });
          this.answers(cave, game, kind);
        } else if (kind === "pup") {
          const riding = game.pups.some(
            (p) => p.state !== "lost" && Math.hypot(p.x - s.x, p.y - s.y) < 1,
          );
          this.from(game, riding ? "pup_afraid" : "pup", s, { wet: 0.6, rank: 2 });
        } else if (kind === "drip") this.from(game, "drip", s, { wet: 0.9, rank: 0 });
        else if (kind === "crystal")
          this.from(game, "crystal", s, { wet: 0.7, rate: [1, 0.94, 1.06, 0.89][s.id % 4] });
        else if (kind === "stone") this.from(game, "stone", s, { wet: 0.9, rank: 2 });
        else if (kind === "splash") {
          const eel = game.hunters.some(
            (h) => h.kind === "eel" && h.mood === "strike" && Math.hypot(h.x - s.x, h.y - s.y) < 3,
          );
          this.from(game, eel ? "plunge" : "splash", s, { wet: 0.6, rank: eel ? 2 : 1 });
        } else if (kind === "bump") this.play("bump", { ...rel(s), wet: 0.3 });
        else if (kind === "step") {
          this.from(game, "step", s, { wet: 0.55, rank: 1 });
          if (Math.random() < 0.12) this.from(game, "hunt_stalker", s, { gain: 0.8 });
        } else if (kind === "bubbles") this.from(game, "bubbles", s, { rank: 2 });
        else if (kind === "hiss") this.from(game, "hiss", s, { wet: 0.5, rank: 2 });
      } else if (e.type === "stirred") {
        const name =
          e.hunter.kind === "snag"
            ? "wake_snag"
            : e.hunter.kind === "eel"
              ? "wake_eel"
              : "wake_stalker";
        this.play(name, { ...rel(e.hunter), wet: 0.8, rank: 2 });
      } else if (e.type === "strike" && e.hunter.kind !== "eel")
        this.play("snap", { ...rel(e.hunter), rank: 2 });
      else if (e.type === "eat") this.play("eat", { wet: 0.2 });
      else if (e.type === "pupFound") this.play("pup_found", { wet: 0.4, rank: 2 });
      else if (e.type === "perch") this.play("perch", { wet: 0.3 });
      else if (e.type === "stoneLoose") this.play("crack", { ...rel(e), rank: 2 });
      else if (e.type === "breathless") this.play("breath_out", { wet: 0.2 });
      else if (e.type === "caught") this.play("caught", { wet: 0.8, rank: 2 });
      else if (e.type === "home") {
        this.play("home", { wet: 0.5, rank: 2 });
        this.crowd(0.35, 0, 1);
      }
    }
    if (game.breaths > this.breaths) this.play("breath_back", { wet: 0.1, delay: 0.12, rank: 0 });
    this.breaths = game.breaths;
    // A moth on its way to you can be heard coming.
    if (game.time > this.flutter || this.flutter > game.time + 1) {
      this.flutter = game.time + 0.24;
      for (const m of game.moths) {
        if (m.eaten || game.time > m.drawnUntil) continue;
        const at = rel_(m, bat);
        if (Math.hypot(at.x, at.y) < 6) this.play("moth", { ...at, wet: 0.2, rank: 0 });
      }
    }
  }

  /** One beat of your wings. */
  beat(effort: number) {
    this.play("wing", {
      gain: 0.45 + effort * 0.55,
      rate: 0.92 + effort * 0.16,
      wet: 0.12,
      rank: 0,
    });
  }

  /** A button. */
  tap() {
    this.play("tap", { wet: 0.05 });
  }

  /** The colony's own voices, as they always were. */
  private crowd(gain: number, delay: number, rate: number) {
    const { ac, colony } = this;
    if (!ac || !colony || !this.on) return;
    const s = ac.createBufferSource();
    s.buffer = colony;
    s.playbackRate.value = rate;
    const g = ac.createGain();
    g.gain.value = gain;
    s.connect(g).connect(this.master);
    g.connect(this.large);
    s.start(ac.currentTime + delay);
    s.onended = () => g.disconnect();
  }

  /** The colony streaming past, at the very end. */
  exodus() {
    for (const [delay, rate] of [
      [0, 1],
      [2.5, 0.92],
      [5, 1.06],
    ]) {
      this.crowd(0.55, delay, rate);
    }
    for (let k = 0; k < 46; k++) {
      this.play("wing", {
        x: (Math.random() - 0.5) * 9,
        gain: 0.5 + Math.random() * 0.5,
        rate: 0.85 + Math.random() * 0.4,
        delay: 0.3 + k * 0.15 + Math.random() * 0.1,
        rank: 0,
      });
    }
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

const rel_ = (p: { x: number; y: number }, bat: { x: number; y: number }) => ({
  x: p.x - bat.x,
  y: p.y - bat.y,
});
