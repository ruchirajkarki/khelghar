/**
 * One flight through one cave. Fixed steps, no clock and no randomness of its
 * own, so the pilot in the tests plays exactly what the player plays.
 */
import {
  type Cave,
  clearance,
  clearLine,
  type HunterKind,
  normalAt,
  type Point,
  poolAt,
} from "./cave";
import { follow, type Route, routesTo } from "./route";
import { FAR, SOUND_SPEED, type Spread, spread, travelled } from "./sound";

export const DT = 1 / 60;

export const TUNING = {
  bat: { radius: 0.4, speed: 6, turn: 5.5, glide: 1.9 },
  reach: {
    chirp: 6.5,
    call: 17,
    pup: 5,
    crystal: 10,
    stone: 13,
    splash: 7,
    drip: 6,
    bump: 2,
    step: 2.2,
    bubbles: 3,
    hiss: 2.6,
  },
  chirpEvery: 0.45,
  breaths: 3,
  /** Seconds to get one breath back. */
  breathEvery: 8,
  /** Pups stay quiet this long after they hear you. */
  calmFor: 8,
  /** After that, one of them peeps this often. */
  peepEvery: 4,
  crystalRest: 3.5,
  mothSpeed: 3,
  mothStay: 6,
  /** A drip in a hunter's ears hides other sounds for this long. */
  dripCover: 1.1,
  snag: { touch: 0.95, reach: 5, windUp: 0.6, strike: 0.16, rest: 1.1, width: 0.8 },
  stalker: { touch: 1, speed: 4.4, walk: 2.4, react: 0.5, search: 2.6, feel: 2.6, stride: 0.34 },
  eel: { touch: 0.95, speed: 7.5, windUp: 0.6, leap: 0.9, height: 4.2, cruise: 1.2 },
  blackout: 1.8,
} as const;

export type SoundKind = keyof typeof TUNING.reach;
/** Sounds a hunter goes after. It knows its own feet, and it's used to drips. */
const TEMPTING: ReadonlySet<SoundKind> = new Set<SoundKind>([
  "chirp",
  "call",
  "pup",
  "crystal",
  "stone",
  "splash",
  "bump",
]);

export interface Sound {
  id: number;
  kind: SoundKind;
  x: number;
  y: number;
  t: number;
  spread: Spread;
  /** Things it has already touched. */
  heard: Set<string>;
}

export type PupState = "lost" | "riding" | "safe";
export interface Pup {
  home: Point;
  x: number;
  y: number;
  state: PupState;
  foundAt: number;
  answerAt: number;
}

export interface Moth {
  home: Point;
  x: number;
  y: number;
  eaten: boolean;
  /** Fluttering towards a voice until then. */
  drawnUntil: number;
}

export type HunterMood = "asleep" | "stirred" | "windUp" | "strike" | "hunt" | "search" | "return";
export interface Hunter {
  kind: HunterKind;
  home: Point;
  pool: number;
  x: number;
  y: number;
  /** Which way it faces: away from the rock for a snag, along for others. */
  dir: Point;
  mood: HunterMood;
  /** When it got into this mood. */
  since: number;
  target: Point;
  /** Where an eel's leap began. */
  from: number;
  route: Route | null;
  stepAt: number;
  coveredUntil: number;
}

export interface Stone {
  x: number;
  y: number;
  state: "hanging" | "falling" | "down";
  v: number;
}

export type Event =
  | { type: "sound"; sound: Sound }
  | { type: "touched"; what: "crystal" | "water"; x: number; y: number; after: number }
  | { type: "stirred"; hunter: Hunter }
  | { type: "windUp"; hunter: Hunter }
  | { type: "strike"; hunter: Hunter }
  | { type: "giveUp"; hunter: Hunter }
  | { type: "covered"; hunter: Hunter }
  | { type: "eat"; x: number; y: number }
  | { type: "pupFound"; pup: Pup }
  | { type: "perch"; x: number; y: number; saved: number }
  | { type: "stoneLoose"; x: number; y: number }
  | { type: "breathless" }
  | { type: "caught"; by: HunterKind }
  | { type: "back" }
  | { type: "needPups"; left: number }
  | { type: "home" };

export interface Input {
  /** Where to fly, length 0 to 1. */
  x: number;
  y: number;
}

export interface Result {
  seconds: number;
  chirps: number;
  calls: number;
  caught: number;
  moths: number;
  allMoths: number;
  pups: number;
  marks: { fed: boolean; unseen: boolean; soft: boolean };
}

export class Game {
  time = 0;
  status: "flying" | "caught" | "home" = "flying";
  bat = { x: 0, y: 0, vx: 0, vy: 0, facing: 1 };
  breaths: number = TUNING.breaths;
  private breathing = 0;
  chirps = 0;
  calls = 0;
  caught = 0;
  /** Times something hunting heard a sound and came looking. */
  heard = 0;
  pups: Pup[];
  moths: Moth[];
  hunters: Hunter[];
  stones: Stone[];
  sounds: Sound[] = [];
  /** Seconds until a riding pup gets frightened. */
  calm: number = TUNING.calmFor;
  perch: Point;
  private crystals: number[];
  private drips: number[];
  private trail: Point[] = [];
  private nextId = 1;
  private chirpAt = -9;
  private bumpAt = -9;
  private splashAt = -9;
  private wakeAt = 0;
  private toldAt = -99;
  private events: Event[] = [];

  constructor(readonly cave: Cave) {
    this.perch = { ...cave.start };
    this.bat.x = cave.start.x;
    this.bat.y = cave.start.y;
    this.pups = cave.pups.map((home) => ({
      home,
      ...home,
      state: "lost",
      foundAt: 0,
      answerAt: 0,
    }));
    this.moths = cave.moths.map((home) => ({ home, ...home, eaten: false, drawnUntil: 0 }));
    this.stones = cave.stones.map((s) => ({ x: s.x, y: s.y, state: "hanging", v: 0 }));
    this.hunters = [];
    this.sleepHunters();
    this.crystals = cave.crystals.map(() => -99);
    this.drips = cave.drips.map((d) => d.offset + 1);
  }

  private sleepHunters() {
    this.hunters = this.cave.hunters.map((h) => ({
      kind: h.kind,
      home: { x: h.x, y: h.y },
      pool: h.pool,
      x: h.x,
      y: h.y,
      dir: h.kind === "snag" ? normalAt(this.cave, h.x, h.y) : { x: 1, y: 0 },
      mood: "asleep",
      since: this.time,
      target: { x: h.x, y: h.y },
      from: h.x,
      route: null,
      stepAt: 0,
      coveredUntil: -9,
    }));
  }

  get riding() {
    return this.pups.filter((p) => p.state === "riding");
  }
  get found() {
    return this.pups.filter((p) => p.state !== "lost").length;
  }

  result(): Result {
    const moths = this.moths.filter((m) => m.eaten).length;
    return {
      seconds: Math.round(this.time),
      chirps: this.chirps,
      calls: this.calls,
      caught: this.caught,
      moths,
      allMoths: this.moths.length,
      pups: this.pups.length,
      marks: {
        fed: moths === this.moths.length,
        unseen: this.caught === 0,
        soft: this.calls <= this.cave.par,
      },
    };
  }

  /** Use your voice. Out of breath, a loud call comes out as a chirp. */
  voice(kind: "chirp" | "call"): boolean {
    if (this.status !== "flying" || this.time - this.chirpAt < TUNING.chirpEvery) return false;
    let k = kind;
    if (k === "call" && this.breaths < 1) {
      this.events.push({ type: "breathless" });
      k = "chirp";
    }
    this.chirpAt = this.time;
    if (k === "call") {
      this.breaths--;
      this.calls++;
    } else this.chirps++;
    this.calm = TUNING.calmFor;
    this.make(k, this.bat.x, this.bat.y);
    return true;
  }

  private make(kind: SoundKind, x: number, y: number) {
    const sound: Sound = {
      id: this.nextId++,
      kind,
      x,
      y,
      t: this.time,
      spread: spread(this.cave, { x, y }, TUNING.reach[kind]),
      heard: new Set(),
    };
    this.sounds.push(sound);
    this.events.push({ type: "sound", sound });
    return sound;
  }

  /** Move time on by one DT. Returns what happened since the last step. */
  step(input: Input): Event[] {
    this.time += DT;
    if (this.status === "caught") {
      if (this.time >= this.wakeAt) this.wake();
    } else if (this.status === "flying") {
      this.fly(input);
      this.meet();
    }
    if (this.status !== "home") {
      this.nature();
      this.listen();
      for (const h of this.hunters) this.hunt(h);
      this.flutter();
      this.fall();
    }
    const { events } = this;
    this.events = [];
    return events;
  }

  private fly(input: Input) {
    const { bat, cave } = this;
    const T = TUNING.bat;
    const push = Math.hypot(input.x, input.y);
    const cap = push > 1 ? 1 / push : 1;
    const rate = 1 - Math.exp(-(push > 0.05 ? T.turn : T.glide) * DT);
    bat.vx += (input.x * cap * T.speed - bat.vx) * rate;
    bat.vy += (input.y * cap * T.speed - bat.vy) * rate;
    if (Math.abs(bat.vx) > 0.5) bat.facing = Math.sign(bat.vx);
    bat.x += bat.vx * DT;
    bat.y += bat.vy * DT;
    for (let i = 0; i < 3; i++) {
      const gap = clearance(cave, bat.x, bat.y) - T.radius;
      if (gap >= 0) break;
      const n = normalAt(cave, bat.x, bat.y);
      bat.x -= n.x * gap;
      bat.y -= n.y * gap;
      const into = bat.vx * n.x + bat.vy * n.y;
      if (into < 0) {
        if (into < -2.6 && this.time - this.bumpAt > 0.5) {
          this.bumpAt = this.time;
          this.make("bump", bat.x - n.x * T.radius, bat.y - n.y * T.radius);
        }
        bat.vx -= n.x * into * 1.25;
        bat.vy -= n.y * into * 1.25;
      }
    }
    const pool = cave.pools[poolAt(cave, bat.x, bat.y - T.radius)];
    if (pool) {
      bat.y = pool.y + T.radius;
      if (bat.vy < -1.5 && this.time - this.splashAt > 0.8) {
        this.splashAt = this.time;
        this.make("splash", bat.x, pool.y + 0.1);
      }
      bat.vy = Math.max(0.6, -bat.vy * 0.2);
    }
    const last = this.trail[0];
    if (!last || Math.hypot(last.x - bat.x, last.y - bat.y) > 0.2) {
      this.trail.unshift({ x: bat.x, y: bat.y });
      if (this.trail.length > 60) this.trail.pop();
    }
    let place = 0;
    for (const p of this.pups) {
      if (p.state === "lost") continue;
      place++;
      const at = this.trail[Math.min(this.trail.length - 1, place * 4)] ?? bat;
      const k = 1 - Math.exp(-9 * DT);
      p.x += (at.x - p.x) * k;
      p.y += (at.y - p.y) * k;
    }
    if (this.breaths < TUNING.breaths) {
      this.breathing += DT / TUNING.breathEvery;
      if (this.breathing >= 1) {
        this.breathing = 0;
        this.breaths++;
      }
    }
    if (this.found) {
      this.calm -= DT;
      if (this.calm <= 0) {
        this.calm = TUNING.peepEvery;
        const all = this.pups.filter((p) => p.state !== "lost");
        const p = all[Math.floor(this.time) % all.length];
        this.make("pup", p.x, p.y);
      }
    }
  }

  /** What the bat has reached. */
  private meet() {
    const { bat } = this;
    const near = (p: Point, r: number) => Math.hypot(p.x - bat.x, p.y - bat.y) < r;
    for (const m of this.moths) {
      if (m.eaten || !near(m, 0.95)) continue;
      m.eaten = true;
      this.breaths = Math.min(TUNING.breaths, this.breaths + 1);
      this.events.push({ type: "eat", x: m.x, y: m.y });
    }
    for (const p of this.pups) {
      if (p.state !== "lost" || !near(p, 1.15)) continue;
      p.state = "riding";
      p.foundAt = this.time;
      this.calm = TUNING.calmFor;
      this.events.push({ type: "pupFound", pup: p });
    }
    for (const at of [this.cave.start, ...this.cave.perches]) {
      if (!near(at, 1.2)) continue;
      const { riding } = this;
      if (this.perch.x === at.x && this.perch.y === at.y && !riding.length) continue;
      for (const p of riding) p.state = "safe";
      this.perch = { x: at.x, y: at.y };
      this.events.push({ type: "perch", ...this.perch, saved: riding.length });
    }
    if (near(this.cave.exit, 2.3)) {
      const left = this.pups.length - this.found;
      if (!left) {
        this.status = "home";
        this.events.push({ type: "home" });
      } else if (this.time - this.toldAt > 12) {
        if (this.time > 6) this.events.push({ type: "needPups", left });
        this.toldAt = this.time;
      }
    }
    for (const s of this.stones) {
      if (s.state === "hanging" && near(s, 1.05)) {
        s.state = "falling";
        this.events.push({ type: "stoneLoose", x: s.x, y: s.y });
      }
    }
  }

  private caughtBy(h: Hunter) {
    if (this.status !== "flying") return;
    this.status = "caught";
    this.caught++;
    this.wakeAt = this.time + TUNING.blackout;
    this.events.push({ type: "caught", by: h.kind });
  }

  /** Back on the last perch. The newest pup you hadn't brought to one is back where it was. */
  private wake() {
    this.status = "flying";
    Object.assign(this.bat, { x: this.perch.x, y: this.perch.y, vx: 0, vy: 0 });
    this.trail = [];
    this.calm = TUNING.calmFor;
    this.breaths = TUNING.breaths;
    const newest = this.riding.sort((a, b) => b.foundAt - a.foundAt)[0];
    if (newest) newest.state = "lost";
    for (const p of this.pups) {
      if (p.state === "riding") p.state = "safe";
      const to = p.state === "lost" ? p.home : this.perch;
      p.x = to.x;
      p.y = to.y;
    }
    this.sounds = [];
    this.sleepHunters();
    this.stones.forEach((s, i) => {
      Object.assign(s, { ...this.cave.stones[i], state: "hanging", v: 0 });
    });
    this.events.push({ type: "back" });
  }

  private nature() {
    this.cave.drips.forEach((d, i) => {
      if (this.time < this.drips[i]) return;
      this.drips[i] += d.every;
      this.make("drip", d.x, d.floor + 0.3);
    });
  }

  /** Where each sound has got to, and who it touches. */
  private listen() {
    const { cave } = this;
    for (const s of [...this.sounds]) {
      const gone = (this.time - s.t) * SOUND_SPEED;
      if (gone > s.spread.reach + 1) continue;
      const touches = (key: string, at: Point) => {
        if (s.heard.has(key)) return false;
        const d = travelled(s.spread, at.x, at.y);
        if (d >= FAR || d > gone) return false;
        s.heard.add(key);
        return true;
      };
      const yours = s.kind === "chirp" || s.kind === "call";
      if (yours || s.kind === "crystal" || s.kind === "stone") {
        cave.crystals.forEach((c, i) => {
          if (this.time - this.crystals[i] < TUNING.crystalRest || !touches(`c${i}`, c)) return;
          this.crystals[i] = this.time;
          this.make("crystal", c.x, c.y);
        });
      }
      if (yours) {
        this.moths.forEach((m, i) => {
          if (!m.eaten && touches(`m${i}`, m)) m.drawnUntil = this.time + TUNING.mothStay;
        });
        this.pups.forEach((p, i) => {
          if (p.state !== "lost" || this.time < p.answerAt || !touches(`p${i}`, p)) return;
          p.answerAt = this.time + 1.6;
          this.make("pup", p.x, p.y);
        });
      }
      this.hunters.forEach((h, i) => {
        if (s.kind === "drip" && touches(`h${i}`, h)) {
          h.coveredUntil = this.time + TUNING.dripCover;
        } else if (TEMPTING.has(s.kind) && touches(`h${i}`, h)) {
          if (this.time < h.coveredUntil) this.events.push({ type: "covered", hunter: h });
          else this.stir(h, s);
        }
      });
    }
    this.sounds = this.sounds.filter((s) => (this.time - s.t) * SOUND_SPEED < s.spread.reach + 14);
  }

  private set(h: Hunter, mood: HunterMood) {
    h.mood = mood;
    h.since = this.time;
  }

  private stir(h: Hunter, s: Point) {
    // Mid-strike it is past listening.
    if (h.mood === "windUp" || h.mood === "strike") return;
    h.target = { x: s.x, y: s.y };
    if (h.mood === "asleep") this.heard++;
    if (h.kind === "snag") {
      const d = Math.hypot(s.x - h.x, s.y - h.y);
      const close = d < TUNING.snag.reach && clearLine(this.cave, h, s, 0.05);
      this.events.push({ type: close ? "windUp" : "stirred", hunter: h });
      this.set(h, close ? "windUp" : "stirred");
      if (close) this.make("hiss", h.x + h.dir.x * 0.3, h.y + h.dir.y * 0.3);
      return;
    }
    if (h.mood === "asleep" || h.mood === "return")
      this.events.push({ type: "stirred", hunter: h });
    if (h.kind === "stalker") h.route = routesTo(this.cave, s, 0.5);
    if (h.mood !== "hunt") this.set(h, h.mood === "search" ? "hunt" : "stirred");
  }

  private touching(h: Hunter, r: number) {
    return Math.hypot(h.x - this.bat.x, h.y - this.bat.y) < r;
  }

  private hunt(h: Hunter) {
    const age = this.time - h.since;
    if (h.kind === "snag") this.snag(h, age);
    else if (h.kind === "stalker") this.stalk(h, age);
    else this.swim(h, age);
  }

  private snag(h: Hunter, age: number) {
    const T = TUNING.snag;
    if (h.mood === "asleep" || h.mood === "stirred") {
      if (this.touching(h, T.touch)) {
        h.target = { x: this.bat.x, y: this.bat.y };
        this.events.push({ type: "strike", hunter: h });
        this.set(h, "strike");
        this.caughtBy(h);
      } else if (h.mood === "stirred" && age > 3) this.set(h, "asleep");
    } else if (h.mood === "windUp" && age > T.windUp) {
      this.set(h, "strike");
      this.events.push({ type: "strike", hunter: h });
    } else if (h.mood === "strike") {
      const out = age < T.strike ? age / T.strike : Math.max(0, 1 - (age - T.strike) / T.rest);
      h.x = h.home.x + (h.target.x - h.home.x) * out;
      h.y = h.home.y + (h.target.y - h.home.y) * out;
      if (age < T.strike + 0.12 && this.touching(h, T.width)) this.caughtBy(h);
      if (age > T.strike + T.rest) {
        Object.assign(h, h.home);
        this.set(h, "stirred");
      }
    }
  }

  private stalk(h: Hunter, age: number) {
    const T = TUNING.stalker;
    if (this.touching(h, T.touch)) {
      this.events.push({ type: "strike", hunter: h });
      this.caughtBy(h);
      return;
    }
    const { bat } = this;
    const go = (speed: number): boolean => {
      const d = Math.hypot(h.target.x - h.x, h.target.y - h.y);
      if (d < 0.5) return true;
      const straight = d < 2.5 && clearLine(this.cave, h, h.target, 0.3);
      const to = straight ? h.target : h.route && follow(this.cave, h.route, h, 3);
      if (!to) return true;
      const l = Math.hypot(to.x - h.x, to.y - h.y);
      if (l < 0.05) return true;
      h.dir = { x: (to.x - h.x) / l, y: (to.y - h.y) / l };
      h.x += h.dir.x * Math.min(l, speed * DT);
      h.y += h.dir.y * Math.min(l, speed * DT);
      if (this.time > h.stepAt) {
        h.stepAt = this.time + T.stride * (T.speed / speed) ** 0.6;
        this.make("step", h.x, h.y);
      }
      return false;
    };
    // Close by, it feels wingbeats. Hang still and it can't.
    const feels =
      (h.mood === "hunt" || h.mood === "search") &&
      this.status === "flying" &&
      Math.hypot(bat.vx, bat.vy) > 2 &&
      this.touching(h, T.feel) &&
      clearLine(this.cave, h, bat, 0.2);
    if (feels) {
      h.target = { x: bat.x, y: bat.y };
      h.route = null;
      if (h.mood === "search") this.set(h, "hunt");
    }
    if (h.mood === "stirred" && age > T.react) this.set(h, "hunt");
    else if (h.mood === "hunt" && (go(T.speed) || age > 14)) this.set(h, "search");
    else if (h.mood === "search" && age > T.search) {
      h.target = h.home;
      h.route = routesTo(this.cave, h.home, 0.5);
      this.events.push({ type: "giveUp", hunter: h });
      this.set(h, "return");
    } else if (h.mood === "return" && go(T.walk)) this.set(h, "asleep");
  }

  private swim(h: Hunter, age: number) {
    const T = TUNING.eel;
    const pool = this.cave.pools[h.pool];
    const deep = pool.y - 1.1;
    const side = (x: number) => Math.max(pool.left + 1.6, Math.min(pool.right - 1.6, x));
    const swimTo = (x: number, speed: number) => {
      const d = x - h.x;
      if (Math.abs(d) < 0.15) return true;
      h.dir = { x: Math.sign(d), y: 0 };
      h.x += Math.sign(d) * Math.min(Math.abs(d), speed * DT);
      return false;
    };
    if (h.mood === "asleep") {
      // It drifts up and down its pool, never out of it.
      const mid = (pool.left + pool.right) / 2;
      const half = Math.max(0, (pool.right - pool.left) / 2 - 1.6);
      swimTo(side(mid + Math.sin(this.time * 0.35) * half), T.cruise);
    } else if (h.mood === "stirred" && age > 0.25) this.set(h, "hunt");
    else if (h.mood === "hunt") {
      if (swimTo(side(h.target.x), T.speed)) {
        const up = h.target.y - pool.y;
        const near = Math.abs(h.target.x - h.x) < 2.2 && up < T.height + 0.8;
        if (near) {
          h.from = h.x;
          this.set(h, "windUp");
          this.events.push({ type: "windUp", hunter: h });
          this.make("bubbles", h.x, pool.y + 0.2);
        } else this.set(h, "search");
      }
    } else if (h.mood === "windUp" && age > T.windUp) {
      this.set(h, "strike");
      this.events.push({ type: "strike", hunter: h });
      this.make("splash", h.x, pool.y + 0.2).heard.add(`h${this.hunters.indexOf(h)}`);
    } else if (h.mood === "strike") {
      // Up towards the voice, over in an arc, and back into its own water.
      const k = Math.min(1, age / T.leap);
      const top = Math.min(T.height, Math.max(1.5, h.target.y - pool.y));
      const rise = Math.sin(k * Math.PI);
      const lean = h.target.x - h.from;
      const past = side(h.target.x + Math.sign(lean || h.dir.x) * 1.4);
      const land = Math.abs(past - h.from) > 0.8 ? past : h.from - Math.sign(lean || 1) * 1.6;
      h.x = h.from + (land - h.from) * k + (h.target.x - (h.from + land) / 2) * rise;
      h.y = deep + (top + 1.1) * rise;
      if (h.y > pool.y - 0.4 && this.touching(h, T.touch)) this.caughtBy(h);
      if (age > T.leap) {
        h.x = side(h.x);
        h.y = deep;
        this.set(h, "search");
      }
    } else if (h.mood === "search" && age > 2) {
      this.events.push({ type: "giveUp", hunter: h });
      this.set(h, "asleep");
    }
  }

  private flutter() {
    this.moths.forEach((m, i) => {
      if (m.eaten) return;
      const drawn = this.time < m.drawnUntil && this.status === "flying";
      const to = drawn ? this.bat : m.home;
      const dx = to.x - m.x;
      const dy = to.y - m.y;
      const d = Math.hypot(dx, dy);
      const sway = this.time * 5 + i * 2.1;
      const pull = d > 0.3 ? Math.min(1, d) / d : 0;
      const vx = dx * pull * TUNING.mothSpeed + Math.cos(sway) * 1.1;
      const vy = dy * pull * TUNING.mothSpeed + Math.sin(sway * 1.3) * 1.1;
      const x = m.x + vx * DT;
      const y = m.y + vy * DT;
      if (clearance(this.cave, x, y) > 0.3) {
        m.x = x;
        m.y = y;
      } else {
        const n = normalAt(this.cave, m.x, m.y);
        m.x += (n.x - n.y * 0.6) * DT * 2;
        m.y += (n.y + n.x * 0.6) * DT * 2;
      }
    });
  }

  private fall() {
    this.stones.forEach((s, i) => {
      if (s.state !== "falling") return;
      s.v += 16 * DT;
      s.y -= s.v * DT;
      const { floor, wet } = this.cave.stones[i];
      if (s.y > floor + 0.3) return;
      s.y = floor + (wet ? -3 : 0.3);
      s.state = "down";
      this.make("stone", s.x, floor + 0.4);
    });
  }
}
