/**
 * One chapter being played: the town, Juno, whoever she is up against, and the
 * list of beats that make the story. No drawing, no clock but its own ticks.
 */
import type { Cat, Duel, Ride, Runner } from "./actors";
import type { Motion, Pose } from "./build";
import { Hero, type HeroEvent, type Input } from "./hero";
import type { Spot } from "./path";
import { makeTown, type Town } from "./town";
import { BODY, HUGE, NORMAL, type Size, STEP, TINY } from "./tuning";
import { F, type Shape, type World } from "./world";

/** A place on the way, for the simulated players and for the arrows on screen. */
export interface Way {
  x: number;
  z: number;
  /** Only needed where height matters. */
  y?: number;
  /** Be this size by now. */
  size?: Size;
  /** Jump to get here; "far" holds the button and floats. */
  jump?: boolean | "far";
  /** Change to `size` this far into the leg, at a run: 0 at its start, 1 at its end. */
  at?: number;
  /** How near is near enough. */
  near?: number;
  /** How far off in height still counts. */
  tall?: number;
  /** Passing through is enough: no need to stand there. */
  touch?: boolean;
  /** Set off only when this holds. */
  when?: (g: Game) => boolean;
  /** Skip straight past if this already holds. */
  skip?: (g: Game) => boolean;
}

export interface Goal extends Spot {
  r: number;
  /** How far above and below still counts. */
  tall?: number;
}

export interface Save extends Spot {
  size: Size;
  face?: number;
}

export interface Beat {
  id: string;
  /** What to do, in a few words. */
  say: string;
  goal?: Goal | ((g: Game) => Goal | null);
  need?: Size;
  save?: Save;
  /** Where it happens, if not in the town itself. */
  space?: Space;
  route?: Way[] | ((g: Game) => Way[]);
  begin?(g: Game): void;
  /** Every tick; true when the beat is done. */
  tick?(g: Game): boolean;
  /** After a fall, put the beat's own things back. */
  again?(g: Game): void;
  end?(g: Game): void;
  /** A moment to look at something before she moves. */
  cut?: Cut;
}

export interface Cut {
  /** Where to look, from where, and for how long. */
  at: [number, number, number];
  from: [number, number, number];
  time: number;
  who?: string;
  text?: string;
}

export type Light = "morning" | "noon" | "windy" | "dusk" | "night" | "dawn";

export interface Chapter {
  id: string;
  number: number;
  title: string;
  /** One line for the map. */
  about: string;
  light: Light;
  start: Save;
  allowed: [boolean, boolean, boolean];
  beats: Beat[];
  /** Seconds for gold and silver. */
  gold: number;
  silver: number;
  /** Buttons that are out in this chapter: places in the town's list. */
  areas: string[];
  setup?(g: Game): void;
}

export interface GameEvent {
  type: string;
  x?: number;
  y?: number;
  z?: number;
  [more: string]: unknown;
}

/** A model that comes and goes with the story. */
export interface Thing {
  m: string;
  x: number;
  y: number;
  z: number;
  t: number;
  s: number;
  shape?: Shape[];
  c?: number;
  /** Drawn at this size at first, growing or shrinking to `s`. */
  from?: number;
}

export type Space = "town" | "model" | "duck";

export class Game {
  readonly town: Town;
  readonly world: World;
  readonly hero = new Hero();
  readonly motions: Motion[];
  poses: Pose[];
  time = 0;
  /** Time that counts: not while a scene plays. */
  clock = 0;
  beat = 0;
  falls = 0;
  readonly found = new Set<number>();
  events: GameEvent[] = [];
  things = new Map<string, Thing>();
  ride: Ride | null = null;
  runner: Runner | null = null;
  duel: Duel | null = null;
  cat: Cat | null = null;
  save: Save;
  /** Seconds left of being put back. */
  out = 0;
  outWhy = "";
  cut: Cut | null = null;
  cutLeft = 0;
  space: Space = "town";
  done = false;
  puffs = 4;
  private adrift = 0;
  /** Free numbers for the beats. */
  readonly n: Record<string, number> = {};

  constructor(
    readonly chapter: Chapter,
    town?: Town,
  ) {
    this.town = town ?? makeTown();
    this.world = {
      ...this.town.world,
      movers: [],
      waters: [...this.town.world.waters],
      winds: [...this.town.world.winds],
    };
    this.motions = this.town.build.motions;
    this.poses = this.motions.map(() => ({ x: 0, y: 0, z: 0, turn: 0, roll: 0 }));
    for (const m of this.motions) this.world.movers.push(m.shape);
    this.turnMotions(0);
    this.save = chapter.start;
    this.hero.allowed = [...chapter.allowed];
    this.put(chapter.start);
    chapter.setup?.(this);
    this.enter();
  }

  readonly say = (type: string, more: Record<string, unknown> = {}) => {
    this.events.push({ type, ...more });
  };

  /** Pick a chapter up again partway: everything before that beat has happened, at once. */
  skipTo(beat: number, time = 0, falls = 0) {
    const to = Math.min(beat, this.chapter.beats.length - 1);
    for (let i = 0; i < to; i++) {
      if (i > 0) this.chapter.beats[i].begin?.(this);
      this.ride = null;
      this.runner = null;
      this.duel = null;
      this.chapter.beats[i].end?.(this);
      if (this.chapter.beats[i].save) this.save = this.chapter.beats[i].save as Save;
    }
    this.space =
      to > 0 && this.chapter.beats[to].space ? (this.chapter.beats[to].space as Space) : "town";
    this.beat = to;
    this.cut = null;
    this.cutLeft = 0;
    this.clock = time;
    this.falls = falls;
    if (this.chapter.beats[to].save) this.save = this.chapter.beats[to].save as Save;
    this.put(this.save);
    this.enter();
    this.events = [];
  }

  get now(): Beat {
    return this.chapter.beats[Math.min(this.beat, this.chapter.beats.length - 1)];
  }

  put(s: Save) {
    this.hero.place(s.x, s.y, s.z, s.size);
    if (s.face !== undefined) this.hero.face = s.face;
  }

  add(id: string, m: string, x: number, y: number, z: number, more: Partial<Thing> = {}): Thing {
    this.drop(id);
    const t: Thing = { m, x, y, z, t: 0, s: 1, ...more };
    this.things.set(id, t);
    if (t.shape) this.world.movers.push(...t.shape);
    return t;
  }
  drop(id: string) {
    const t = this.things.get(id);
    if (!t) return;
    for (const s of t.shape ?? []) {
      const i = this.world.movers.indexOf(s);
      if (i >= 0) this.world.movers.splice(i, 1);
    }
    this.things.delete(id);
  }
  /** Open or shut every fixed shape with a tag. */
  open(tag: string, off = true) {
    for (const s of this.town.build.shapes) if (s.tag === tag) s.off = off;
  }

  show(cut: Cut) {
    this.cut = cut;
    this.cutLeft = cut.time;
    this.say("cut", { cut });
  }

  private enter() {
    const b = this.now;
    if (b.save) this.save = b.save;
    b.begin?.(this);
    if (b.cut) this.show(b.cut);
    this.say("beat", { id: b.id, text: b.say });
  }

  private next() {
    this.now.end?.(this);
    if (this.beat + 1 >= this.chapter.beats.length) {
      this.done = true;
      this.say("done");
      return;
    }
    this.beat++;
    this.enter();
  }

  /** Something funny happened; back to the last safe place. */
  fail(why: string) {
    if (this.out > 0) return;
    this.falls++;
    this.out = 1.25;
    this.outWhy = why;
    this.hero.mode = "held";
    this.ride = null;
    this.say("fail", { why, x: this.hero.x, y: this.hero.y, z: this.hero.z });
  }

  mount(ride: Ride) {
    this.ride = ride;
    this.hero.mode = "ride";
    this.hero.vx = this.hero.vy = this.hero.vz = 0;
    this.hero.on = null;
  }

  private turnMotions(dt: number) {
    for (let i = 0; i < this.motions.length; i++) {
      const { shape, path } = this.motions[i];
      const p = this.poses[i];
      const { x, y, z, turn } = p;
      path(this.time, p);
      const tall = shape.y1 - shape.y0;
      shape.x = p.x;
      shape.z = p.z;
      shape.y0 = p.y;
      shape.y1 = shape.y2 = p.y + tall;
      shape.cos = Math.cos(p.turn);
      shape.sin = Math.sin(p.turn);
      if (dt > 0) {
        shape.vx = (p.x - x) / dt;
        shape.vy = (p.y - y) / dt;
        shape.vz = (p.z - z) / dt;
        shape.spin = (p.turn - turn) / dt;
      }
    }
  }

  goal(): Goal | null {
    const g = this.now.goal;
    return typeof g === "function" ? g(this) : (g ?? null);
  }
  route(): Way[] {
    const r = this.now.route;
    return typeof r === "function" ? r(this) : (r ?? []);
  }

  step(input: Input) {
    if (this.done) return;
    this.events = [];
    this.time += STEP;
    this.turnMotions(STEP);
    const h = this.hero;
    h.events.length = 0;
    if (this.cutLeft > 0) {
      this.cutLeft -= STEP;
      if (this.cutLeft <= 0) this.cut = null;
      // The world goes on, but she stands still.
      h.step({ mx: 0, mz: 0, jump: false, size: 0, hand: false }, this.world);
      this.pass();
      return;
    }
    this.clock += STEP;
    if (this.out > 0) {
      this.out -= STEP;
      if (this.out <= 0) {
        this.put(this.save);
        this.puffs = 4;
        this.cat?.home_();
        this.now.again?.(this);
        this.say("back");
      }
      return;
    }
    // The open sea is no place for a beetle: a wave brings her back.
    this.adrift =
      h.size === TINY && h.water?.tag === "sea"
        ? this.adrift + STEP
        : Math.max(0, this.adrift - STEP * 0.4);
    if (this.adrift > 2.2) {
      this.adrift = 0;
      this.fail("sea");
      return;
    }
    if (this.ride) this.riding(input);
    h.step(input, this.world);
    this.pass();
    this.bowled();
    this.pickUp();
    if (this.runner) this.runner.step(h, this.say);
    if (this.duel) {
      const { duel } = this;
      duel.y = Math.max(duel.spec.y, this.world.ground(duel.x, duel.z));
      if (this.duel.step(h, this.say)) {
        this.puffs--;
        if (this.puffs <= 0) this.fail("puffed");
      }
    }
    if (this.cat && this.out <= 0 && this.cat.step(h, this.say)) this.fail("cat");
    if (this.out > 0) return;
    const b = this.now;
    if (b.tick?.(this)) {
      this.next();
      return;
    }
    const g = this.goal();
    if (g && !this.ride && h.mode !== "held") {
      const near = Math.hypot(h.x - g.x, h.z - g.z) < g.r + h.r;
      const tall = g.tall ?? Math.max(0.6, g.r);
      if (near && Math.abs(h.y - g.y) < tall && (b.need === undefined || b.need === h.size))
        this.next();
    }
  }

  private riding(input: Input) {
    const r = this.ride;
    const h = this.hero;
    if (!r) return;
    r.step(input, this.say);
    h.x = r.x;
    h.y = r.y + r.spec.seat;
    h.z = r.z;
    h.face = Math.atan2(r.dx, r.dz);
    h.vx = r.dx * r.spec.speed * r.pace;
    h.vz = r.dz * r.spec.speed * r.pace;
    if (r.sunk) this.fail("spill");
    else if (r.done) {
      this.ride = null;
      h.mode = "air";
      h.vy = BODY[h.size].jump * 0.5;
      this.say("rideover");
    }
  }

  private pass() {
    for (const e of this.hero.events as HeroEvent[]) {
      const { x, z } = this.hero;
      this.events.push({ x, y: this.hero.y, z, ...e } as GameEvent);
    }
  }

  /** Rolling pins and the like send her flying, gently. */
  private bowled() {
    const h = this.hero;
    if (h.size === HUGE || h.mode === "tumble" || h.mode === "held" || h.mode === "ride") return;
    const b = BODY[h.size];
    for (const m of this.motions) {
      if (!m.knocks) continue;
      const s = m.shape;
      if (h.y > s.y1 - 0.004 || h.y + b.h < s.y0) continue;
      const dx = h.x - s.x;
      const dz = h.z - s.z;
      const px = dx * s.cos - dz * s.sin;
      const pz = dx * s.sin + dz * s.cos;
      if (Math.abs(px) > s.hx + h.r * 1.1 || Math.abs(pz) > s.hz + h.r * 1.1) continue;
      const v = Math.hypot(s.vx, s.vz);
      if (v * Math.sign(s.vz * dz + s.vx * dx) < 0.12) continue;
      h.knock(s.vx * 1.4, b.jump * 0.55, s.vz * 1.4);
      this.say("bowled", { x: h.x, y: h.y, z: h.z });
      return;
    }
  }

  private pickUp() {
    const h = this.hero;
    if (this.space === "model") return;
    const list = this.town.build.buttons;
    for (let i = 0; i < list.length; i++) {
      if (this.found.has(i)) continue;
      const q = list[i];
      if (h.size > q.max) continue;
      const reach = Math.max(0.12, h.r + 0.25);
      if (Math.abs(h.x - q.x) > reach || Math.abs(h.z - q.z) > reach) continue;
      if (h.y > q.y + 0.4 || h.y + h.h < q.y - 0.15) continue;
      this.found.add(i);
      this.say("button", { i, x: q.x, y: q.y, z: q.z });
    }
  }
}

/** Shapes that a slam or a growth spurt sends flying. */
export const isLoose = (s: Shape) => !!(s.flags & F.LOOSE);
export { HUGE, NORMAL, TINY };
