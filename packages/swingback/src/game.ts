/**
 * The swinging itself. One finger: down is reaching and holding on, up is
 * letting go; where it leans is where you steer. A held gibbon is a weight on
 * an arm: gravity, the giant's steps and its own pumping do the rest.
 */
import type { Course, Hold, Slide, Wall } from "./course";
import { flowing, gaitAt, inThrow, landingAt, leanAt, weight, windAt } from "./giant";
import { DT, TUNING as T } from "./tuning";
import {
  addTo,
  clamp,
  copy,
  dist,
  dot,
  len,
  lerp,
  nearestOn,
  scale,
  smooth,
  sub,
  unit,
  type Vec,
  vec,
} from "./vec";

export interface Input {
  /** Finger down: reach, or hold on. */
  hold: boolean;
  /** Steering, -1 left to 1 right. */
  x: number;
  /** -1 for a lower hold, 1 for a higher one. */
  y: number;
}

export type Mode = "air" | "hang" | "slide" | "wall" | "down" | "toss" | "done";

export type GameEvent =
  | { type: "grab"; hold: Hold; speed: number; clean: boolean; flight: number; from: Hold | null }
  | { type: "release"; sweet: boolean; thrown: boolean; speed: number; from: Hold | null }
  | { type: "loop"; count: number }
  | { type: "step"; heave: number }
  | { type: "wall" }
  | { type: "slide"; kind: Slide["kind"] }
  | { type: "leap" }
  | { type: "leaf" }
  | { type: "down"; into: ReturnType<typeof landingAt> }
  | { type: "toss" }
  | { type: "fruit"; kind: "fig" | "sun" | "leaf"; id: number; at: Vec }
  | { type: "call"; index: number }
  | { type: "answer" }
  | { type: "moment"; what: string }
  | { type: "rest"; index: number }
  | { type: "splash" }
  | { type: "snap"; hold: Hold }
  | { type: "points"; what: string; points: number }
  | { type: "done" };

/** A bough's give, and a vine's swing. */
export interface Bend {
  /** How far the hold has moved from rest. */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface GameOptions {
  /** Start again from this rest. */
  rest?: number;
  /** Sun figs already found, by order along the course. */
  suns?: number[];
}

export class Game {
  readonly course: Course;
  mode: Mode = "hang";
  time = 0;
  /** Seconds of actual play, for the clock: stops at the end. */
  clock = 0;
  readonly p = vec();
  readonly v = vec();
  /** How far along the way, and which way it runs here. */
  s = 0;
  readonly fwd = vec(0, 0, -1);
  readonly right = vec(1, 0, 0);
  /** Down, as felt now. */
  readonly g = vec(0, -T.gravity, 0);
  readonly wind = vec();
  lean = 0;
  /** Seconds since the last footfall, and the gait now. */
  sinceStep = 9;
  gait = { from: 0, every: 0, heave: 0 };
  weight = 1;

  hold: Hold | null = null;
  /** Where the hand is on it. */
  readonly grip = vec();
  private gripV = vec();
  /** Arm, or arm and vine. */
  arm: number = T.arm;
  /** For vines: how far down from the knot the hand is. */
  private along = 0;
  held = 0;
  /** A hold sticks by itself until you've taken it over. */
  sticky = true;
  private wasDown = false;
  lastHold: Hold | null = null;
  private left: Hold | null = null;
  private leftAt = -9;
  /** What the hand is reaching for. */
  target: Hold | null = null;
  private pickAt = 0;
  air = 0;
  leaves = 1;
  leaf = 0;
  slide: Slide | null = null;
  slideAt = 0;
  slideV = 0;
  wall: Wall | null = null;
  wallFor = 0;
  private noWall = 0;
  private wallY = 0;
  /** Down, and being thrown back. */
  private timer = 0;
  private from = vec();
  private around = 0;
  private loops = 0;
  private lastFwdV = vec();
  private lastFwdAt = -9;
  readonly bends = new Map<number, Bend>();
  readonly broken = new Map<number, number>();
  readonly birds = new Map<number, number>();
  readonly eaten: Uint8Array;
  private fruitFrom = 0;
  private nextMoment = 0;
  private nextCall = 0;
  private nextRest = 1;
  private answering = true;
  private noGrab = 0;

  /** 0 to 1. */
  flow = 0;
  chain = 0;
  bestChain = 0;
  score = 0;
  falls = 0;
  figs = 0;
  suns: number[] = [];
  farthest = 0;
  /** Falls since getting any further: the forest gets kinder. */
  stuck = 0;
  private stuckAt = 0;
  events: GameEvent[] = [];

  constructor(course: Course, o: GameOptions = {}) {
    this.course = course;
    this.eaten = new Uint8Array(course.fruit.length);
    let k = 0;
    for (const f of course.fruit)
      if (f.kind === "sun") {
        if (o.suns?.includes(k)) this.eaten[f.id] = 1;
        k++;
      }
    const from = o.rest ? (course.rests[o.rest] ?? 0) : 0;
    const first =
      course.holds.find(
        (h) => h.way === "main" && h.s >= from - 0.5 && !["bird", "claw", "dead"].includes(h.kind),
      ) ?? course.holds[0];
    this.s = first.s;
    this.farthest = first.s;
    this.nextMoment = course.moments.findIndex((m) => m.s >= first.s - 1);
    if (this.nextMoment < 0) this.nextMoment = course.moments.length;
    this.nextCall = course.calls.filter((c) => c < first.s - 1).length;
    this.nextRest = course.rests.filter((c) => c <= first.s + 1).length;
    this.fruitFrom = 0;
    this.lastHold = first;
    copy(this.p, first.a);
    this.settle();
    this.gait = gaitAt(course, this.s);
    this.lean = leanAt(course, this.s, 0);
    this.attach(first, null);
    this.grab(first, true);
    this.p.x = this.grip.x;
    this.p.y = this.grip.y - T.arm;
    this.p.z = this.grip.z;
    this.arm = this.fullArm();
    copy(this.v, vec());
    this.events = [];
  }

  // --- Where things are ---------------------------------------------------------

  private settle() {
    this.s = this.course.path.find(this.p, this.s);
    this.course.path.ahead(this.fwd, this.s);
    this.course.path.right(this.right, this.s);
  }

  gone(h: Hold): boolean {
    const t = this.broken.get(h.id);
    return t !== undefined && this.time - t < 5;
  }

  /** Where a hold that moves by itself is now. */
  moving(o: Vec, h: Hold, ahead = 0): Vec {
    const path = h.carry!;
    if (h.kind === "claw") {
      const every = h.every!;
      const t = ((this.time + ahead) % every) / every;
      // Rests, rakes across, and goes back the way it came.
      const k = smooth(0.18, 0.62, t) * (1 - smooth(0.72, 1, t));
      return along(o, path, k * (path.length - 1));
    }
    const taken = this.birds.get(h.id);
    if (taken === undefined) {
      const t = this.time + ahead + h.seed;
      copy(o, path[0]);
      o.y += Math.sin(t * 2.1) * 0.35;
      return o;
    }
    const t = this.time + ahead - taken;
    const ease = t < 1 ? t * t * 0.5 : t - 0.5;
    return along(o, path, Math.min(ease, path.length - 1));
  }

  /** The nearest place on a hold for a hand at p. */
  handhold(o: Vec, h: Hold, p: Vec, ahead = 0): Vec {
    if (h.carry) return this.moving(o, h, ahead);
    if (h.kind === "liana") {
      this.vineEnd(t3, h);
      const t = nearestOn(o, h.a, t3, p);
      // Not up at the knot.
      if (t < 0.35) {
        o.x = lerp(h.a.x, t3.x, 0.35);
        o.y = lerp(h.a.y, t3.y, 0.35);
        o.z = lerp(h.a.z, t3.z, 0.35);
      }
      return o;
    }
    nearestOn(o, h.a, h.b, p);
    const b = this.bends.get(h.id);
    if (b) addTo(o, b);
    return o;
  }

  /** Where the loose end of a vine hangs. */
  vineEnd(o: Vec, h: Hold): Vec {
    const long = h.a.y - h.b.y;
    copy(o, h.a);
    const b = this.bends.get(h.id);
    addTo(o, this.g, 1 / T.gravity / Math.max(this.weight, 0.3));
    t4.x = -this.right.x * 0;
    t4.y = 0;
    t4.z = 0;
    sub(t4, o, h.a);
    if (b) addTo(t4, b, 1 / long);
    // A little sway of its own.
    const k = Math.sin(this.time * 0.9 + h.seed * 2.3) * 0.05;
    t4.x += this.fwd.x * k + this.wind.x * 0.012;
    t4.z += this.fwd.z * k;
    unit(t4);
    copy(o, h.a);
    return addTo(o, t4, long);
  }

  // --- One step -----------------------------------------------------------------

  step(input: Input) {
    this.time += DT;
    if (this.mode !== "done") this.clock += DT;
    const { course } = this;
    this.settle();
    this.feel();
    if (this.s > this.farthest) {
      this.farthest = this.s;
      if (this.s > this.stuckAt + 14) this.stuck = 0;
    }
    const pressed = input.hold && !this.wasDown;
    const let_go = !input.hold && this.wasDown;
    this.wasDown = input.hold;
    if (pressed && this.answering) {
      this.answering = false;
      this.events.push({ type: "answer" });
    }
    this.springs();

    switch (this.mode) {
      case "hang":
        this.hang(input, pressed, let_go);
        break;
      case "air":
        this.fly(input, pressed);
        break;
      case "slide":
        this.ride(input, let_go);
        break;
      case "wall":
        this.run(input, let_go);
        break;
      case "down":
        this.timer -= DT;
        if (this.timer <= 0) this.throwBack();
        break;
      case "toss":
        this.tossed();
        break;
      case "done": {
        // Down onto the last bough, where the way ends.
        const last = this.course.holds[this.course.holds.length - 1];
        this.course.path.place(t0, last.s + 8, 0, last.h + 0.9);
        const k = 1 - Math.exp(-DT * 4);
        copy(t1, this.p);
        this.p.x = lerp(this.p.x, t0.x, k);
        this.p.y = lerp(this.p.y, t0.y, k);
        this.p.z = lerp(this.p.z, t0.z, k);
        sub(this.v, this.p, t1);
        scale(this.v, 1 / DT);
        break;
      }
    }

    this.pick();
    while (
      this.nextMoment < course.moments.length &&
      course.moments[this.nextMoment].s <= this.farthest
    )
      this.events.push({ type: "moment", what: course.moments[this.nextMoment++].what });
    while (this.nextCall < course.calls.length && course.calls[this.nextCall] <= this.farthest) {
      this.events.push({ type: "call", index: this.nextCall++ });
      this.answering = true;
    }
    while (this.nextRest < course.rests.length && course.rests[this.nextRest] <= this.farthest)
      this.events.push({ type: "rest", index: this.nextRest++ });
    if (this.s >= course.end && this.mode !== "done" && this.mode !== "down") {
      this.mode = "done";
      this.hold = null;
      this.points("home", 200 + Math.round(this.flow * 300));
      this.events.push({ type: "done" });
    }
  }

  /** Weight, lean and wind. */
  private feel() {
    const gait = gaitAt(this.course, this.s);
    if (gait !== this.gait) {
      // Falls into the new stride at the next footfall.
      this.gait = gait;
      if (!gait.every) this.sinceStep = Math.max(this.sinceStep, 2);
    }
    this.sinceStep += DT;
    if (gait.every && this.sinceStep >= gait.every) {
      this.sinceStep = this.sinceStep > gait.every + 0.1 ? 0 : this.sinceStep - gait.every;
      this.events.push({ type: "step", heave: gait.heave });
    }
    this.weight = gait.every ? weight(this.sinceStep, gait.heave) : 1;
    const want = leanAt(this.course, this.s, this.time);
    this.lean += clamp(want - this.lean, -0.75 * DT, 0.75 * DT);
    const g = T.gravity * this.weight;
    const across = Math.sin(this.lean) * g;
    this.g.x = this.right.x * across;
    this.g.y = -Math.cos(this.lean) * g;
    this.g.z = this.right.z * across;
    windAt(t0, this.course, this.s, this.time);
    this.wind.x = this.right.x * t0.x + this.fwd.x * t0.z;
    this.wind.y = t0.y;
    this.wind.z = this.right.z * t0.x + this.fwd.z * t0.z;
  }

  private bend(h: Hold): Bend {
    let b = this.bends.get(h.id);
    if (!b) {
      b = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };
      this.bends.set(h.id, b);
    }
    return b;
  }

  /** Boughs spring back; vines swing on. */
  private springs() {
    for (const [id, b] of this.bends) {
      const h = this.course.holds[id];
      if (h === this.hold && h.kind === "liana") continue;
      const vine = h.kind === "liana";
      const k = vine
        ? T.gravity / Math.max(2, h.a.y - h.b.y)
        : h.kind === "springy"
          ? 75
          : h.kind === "bone"
            ? 900
            : 190;
      const c = vine ? 0.35 : h.kind === "springy" ? 4 : 8;
      b.vx += (-k * b.x - c * b.vx) * DT;
      b.vy += (-k * b.y - c * b.vy) * DT;
      b.vz += (-k * b.z - c * b.vz) * DT;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      b.z += b.vz * DT;
      if (
        h !== this.hold &&
        Math.abs(b.x) + Math.abs(b.y) + Math.abs(b.z) < 0.004 &&
        Math.abs(b.vx) + Math.abs(b.vy) + Math.abs(b.vz) < 0.01
      )
        this.bends.delete(id);
    }
  }

  // --- Holding on ----------------------------------------------------------------

  private fullArm() {
    return this.hold?.kind === "liana" ? this.along + T.arm * 0.55 : T.arm;
  }

  private attach(h: Hold, by: Vec | null) {
    this.hold = h;
    this.mode = "hang";
    this.held = 0;
    this.around = 0;
    this.loops = 0;
    this.target = null;
    this.leaf = 0;
    if (h.kind === "bird" && !this.birds.has(h.id)) this.birds.set(h.id, this.time);
    if (by) this.handhold(this.grip, h, by);
    else {
      copy(this.grip, h.a);
      if (h.kind !== "liana") scale(addTo(this.grip, h.b), 0.5);
      else copy(this.grip, h.b);
    }
  }

  /** Take hold. The swing keeps the speed you came with. */
  private grab(h: Hold, quiet = false) {
    sub(t0, this.v, this.gripV);
    const speed = len(this.v);
    this.attach(h, this.p);
    if (h.kind === "liana") {
      this.along = dist(this.grip, h.a);
      copy(this.grip, h.a);
      this.bends.delete(h.id);
    }
    this.arm = dist(this.p, this.grip);
    copy(this.gripV, ZERO);
    if (quiet) return;
    // Which way round the hold the speed goes.
    sub(t1, this.p, this.grip);
    unit(t1);
    copy(t2, this.v);
    addTo(t2, t1, -dot(t2, t1));
    let side = len(t2);
    if (side < 1.5) {
      copy(t2, this.fwd);
      addTo(t2, t1, -dot(t2, t1));
      side = len(t2) || 1;
    }
    const clean = this.air > 0.12 && speed > 7.5 && this.p.y < this.grip.y + 1;
    const keep = clean ? 0.97 : 0.86;
    scale(t2, Math.max(side, speed * keep) / side);
    copy(this.v, t2);
    const flight = this.air;
    this.events.push({ type: "grab", hold: h, speed, clean, flight, from: this.lastHold });
    if (h !== this.lastHold) this.link(h, flight, clean);
    this.lastHold = ["bird", "claw", "dead"].includes(h.kind) ? this.lastHold : h;
    this.air = 0;
  }

  private link(h: Hold, flight: number, clean: boolean) {
    this.chain++;
    this.bestChain = Math.max(this.bestChain, this.chain);
    this.flow = Math.min(1, this.flow + (clean ? 0.085 : 0.03));
    const far = this.lastHold ? Math.max(0, h.s - this.lastHold.s) : 0;
    if (this.fresh(h.s))
      this.points("catch", Math.round((6 + far + flight * 14) * (clean ? 1.5 : 1)));
  }

  /** Paid once for each stretch: falling back and doing it again earns nothing. */
  private paid = 0;
  private fresh(s: number): boolean {
    if (s <= this.paid + 0.5) return false;
    this.paid = s;
    return true;
  }

  points(what: string, base: number) {
    const n = Math.round(base * (1 + Math.min(this.chain, 20) * 0.1));
    this.score += n;
    this.events.push({ type: "points", what, points: n });
  }

  /** The way the swing is being steered. */
  private heading(o: Vec, x: number): Vec {
    const a = x * T.steer;
    copy(o, this.fwd);
    scale(o, Math.cos(a));
    return addTo(o, this.right, Math.sin(a));
  }

  private hang(input: Input, pressed: boolean, let_go: boolean) {
    const h = this.hold!;
    this.held += DT;
    if (pressed) this.sticky = false;
    if (input.hold) this.sticky = false;
    if (let_go || (!input.hold && !this.sticky)) {
      this.release(input);
      return;
    }
    // Where the hand is now.
    if (h.kind !== "liana") {
      copy(t5, this.grip);
      this.handhold(t6, h, this.p);
      if (h.carry) copy(this.grip, t6);
      else if (this.held < DT * 2) copy(this.grip, t6);
      else {
        const b = this.bends.get(h.id);
        nearestOn(t6, h.a, h.b, this.grip);
        copy(this.grip, t6);
        if (b) addTo(this.grip, b);
      }
      sub(this.gripV, this.grip, t5);
      scale(this.gripV, 1 / DT);
      if (len(this.gripV) > 24 || this.held < DT * 2) copy(this.gripV, ZERO);
    }
    if (h.kind === "bird") {
      const t = this.time - (this.birds.get(h.id) ?? this.time);
      if (t > h.carry!.length - 0.5) {
        this.release(input);
        this.birds.set(h.id, -99);
        return;
      }
    }
    if (h.kind === "dead" && this.held > 1.5) {
      this.broken.set(h.id, this.time);
      this.events.push({ type: "snap", hold: h });
      this.release(input);
      return;
    }

    addTo(this.v, this.g, DT);
    addTo(this.v, this.wind, DT * 0.5);
    this.heading(t0, input.x);
    // Out along the arm.
    sub(t1, this.p, this.grip);
    unit(t1);
    // Pump: the steered direction, as it lies on the swing.
    copy(t2, t0);
    addTo(t2, t1, -dot(t2, t1));
    unit(t2);
    // Across the swing: let it die away, so the swing turns to face where you steer.
    t3.x = t1.y * t2.z - t1.z * t2.y;
    t3.y = t1.z * t2.x - t1.x * t2.z;
    t3.z = t1.x * t2.y - t1.y * t2.x;
    const off = dot(this.v, t3) - dot(this.gripV, t3);
    addTo(this.v, t3, -off * Math.min(1, T.turn * DT));
    const along = dot(this.v, t2) - dot(this.gripV, t2);
    if (Math.abs(along) > 0.3 && len(this.v) > 0.01)
      addTo(this.v, t2, Math.abs(off) * T.turn * DT * 0.6 * Math.sign(along));
    if (!this.sticky || input.hold) {
      const vine = h.kind === "liana" ? 1 : 0;
      const want = T.pumpTo + T.flowSpeed * this.flow + vine * 1.2;
      const g = T.gravity;
      const height = this.p.y - (this.grip.y - this.arm);
      const energy = 0.5 * along * along + g * height;
      const full = 0.5 * want * want;
      if (energy < full) {
        const way = along > -0.6 && this.held < 0.4 ? 1 : along >= 0 ? 1 : -1;
        // Strongest near the bottom, where legs do the work.
        const k = clamp(0.35 - t1.y * 0.65, 0.15, 1);
        addTo(this.v, t2, way * T.pump * k * DT);
      } else if (energy > full * 1.15) scale(this.v, 1 - 0.16 * DT);
    } else {
      // Just hanging about.
      scale(this.v, 1 - 0.8 * DT);
    }
    addTo(this.p, this.v, DT);

    // The arm.
    const full = this.fullArm();
    this.arm = this.arm > full ? Math.max(full, this.arm - T.reel * DT) : full;
    sub(t1, this.p, this.grip);
    const far = unit(t1);
    copy(this.p, this.grip);
    addTo(
      this.p,
      t1,
      Math.max(far > this.arm ? this.arm : far + Math.min(this.arm - far, 9 * DT), 0.5),
    );
    const out = dot(this.v, t1) - dot(this.gripV, t1);
    if (out > 0 || far >= this.arm * 0.98) addTo(this.v, t1, -out);
    const pull = Math.max(0, (along * along) / this.arm - dot(this.g, t1) * -1);

    // The bough gives.
    if (h.kind !== "liana" && !h.carry) {
      const give = h.kind === "springy" ? 0.62 : h.kind === "bone" ? 0.1 : 0.4;
      const b = this.bend(h);
      b.vx += t1.x * pull * give * DT * 2.2;
      b.vy += t1.y * pull * give * DT * 2.2;
      b.vz += t1.z * pull * give * DT * 2.2;
    }

    // Right round.
    const spin = along / this.arm;
    this.around += spin * DT;
    if (Math.abs(this.around) > Math.PI * 2) {
      this.around -= Math.sign(this.around) * Math.PI * 2;
      this.events.push({ type: "loop", count: 1 });
      if (++this.loops <= 3) this.points("loop", 30);
      this.flow = Math.min(1, this.flow + 0.04);
    }
    const f = dot(this.v, this.fwd);
    if (f > 2 && this.v.y > -1) {
      copy(this.lastFwdV, this.v);
      this.lastFwdAt = this.time;
    }
  }

  /** Where the hand is on a vine, for drawing. */
  handOnVine(o: Vec): Vec {
    sub(o, this.p, this.grip);
    unit(o);
    scale(o, this.along);
    return addTo(o, this.grip);
  }

  private release(input: Input) {
    const h = this.hold!;
    const thrown = inThrow(this.sinceStep, this.gait.every, this.gait.heave);
    this.heading(t0, input.x);
    // A moment late still counts.
    if (dot(this.v, t0) < 2 && this.time - this.lastFwdAt < 0.16) {
      copy(this.v, this.lastFwdV);
    }
    const speed = len(this.v);
    const ahead = dot(this.v, t0);
    let sweet = false;
    if (thrown && ahead < 9.5) {
      // The back drops away under you: whatever the swing was doing, it throws you on.
      copy(this.v, t0);
      scale(this.v, 9.2);
      this.v.y = 8.4;
    } else if (ahead < 2.5) {
      // Hanging still, or swinging back: a hop.
      scale(this.v, 0.4);
      addTo(this.v, t0, Math.max(0, T.hop - ahead * 0.4));
      this.v.y = Math.max(this.v.y, T.hop);
    } else {
      const flat = Math.sqrt(this.v.x * this.v.x + this.v.z * this.v.z);
      const at = Math.atan2(this.v.y, flat);
      sweet = at > T.low - 0.12 && at < T.high + 0.12 && speed > 6;
      const best = clamp(at, T.low, T.high);
      const to = lerp(at, best, at < T.low ? 0.85 : 0.68);
      const go = Math.max(speed, T.least) + T.kick + (sweet ? T.sweet : 0) + (thrown ? 0.7 : 0);
      this.v.x *= (Math.cos(to) * go) / flat;
      this.v.z *= (Math.cos(to) * go) / flat;
      this.v.y = Math.sin(to) * go;
    }
    if (h.kind === "springy") {
      const b = this.bends.get(h.id);
      if (b) this.v.y += clamp(-b.y * 5 + 1.2, 0, 4.2);
    }
    if (h.kind === "liana") {
      const b = this.bend(h);
      this.handOnVine(t1);
      sub(t1, t1, h.a);
      const long = h.a.y - h.b.y;
      const k = long / Math.max(1, this.along);
      b.x = t1.x * k;
      b.y = 0;
      b.z = t1.z * k;
      b.vx = this.v.x * 0.5;
      b.vz = this.v.z * 0.5;
      b.vy = 0;
    }
    if (len(this.v) > T.top) scale(this.v, T.top / len(this.v));
    this.events.push({ type: "release", sweet, thrown, speed: len(this.v), from: h });
    if (sweet) this.flow = Math.min(1, this.flow + 0.015);
    this.leap(h);
  }

  private leap(h: Hold | null) {
    this.left = h;
    this.leftAt = this.time;
    this.hold = null;
    this.slide = null;
    this.wall = null;
    this.mode = "air";
    this.air = 0;
    this.sticky = false;
    this.pickAt = 0;
    this.target = null;
  }

  // --- In the air -----------------------------------------------------------------

  private fly(input: Input, pressed: boolean) {
    this.air += DT;
    this.noGrab -= DT;
    this.noWall -= DT;
    addTo(this.v, this.g, DT);
    addTo(this.v, this.wind, DT);
    addTo(this.v, this.right, input.x * T.airSteer * DT);
    // Falling water beats you down.
    for (const w of this.course.waters) {
      if (Math.abs(this.s - w.s) > w.deep) continue;
      if (Math.abs(this.course.path.across(this.p, this.s) - w.u) > w.wide / 2) continue;
      const k = flowing(this.sinceStep, this.gait.every);
      if (k > 0.3) {
        if (this.leftAt + 0.1 < this.time && !this.wet) this.events.push({ type: "splash" });
        this.wet = 0.8;
        this.v.y -= 46 * k * DT;
      }
    }
    this.wet = Math.max(0, this.wet - DT);

    if (input.hold) {
      if (pressed || this.time > this.pickAt) {
        this.target = this.choose(input);
        this.pickAt = this.time + 0.09;
      }
      const wall = this.wallAhead();
      if (wall) {
        // Toward the wall, to run along it.
        const u = this.course.path.across(this.p, this.s);
        const k = clamp((wall.u - u) * 6, -T.help, T.help);
        addTo(this.v, this.right, (k - dot(this.v, this.right) * 2) * DT);
      } else if (!this.towardSlide() && this.target) this.assist(this.target);
      if (this.catching()) return;
      this.useLeaf(input);
    } else {
      this.target = null;
      this.leaf = 0;
    }
    const flat = Math.sqrt(this.v.x * this.v.x + this.v.z * this.v.z);
    if (flat > 15) {
      const k = 1 - (flat - 15) * 0.12 * DT;
      this.v.x *= k;
      this.v.z *= k;
    }
    if (this.v.y < -19) this.v.y = -19;
    addTo(this.p, this.v, DT);
    if (this.course.roof) this.under(this.course.roof);
    if (this.touchSlide()) return;
    if (input.hold && this.touchWall()) return;
    if (this.p.y < this.course.path.lowAt(this.s)) this.fall();
  }
  private wet = 0;

  /** The cave's roof and sides turn you back softly. */
  private under(roof: number) {
    const over = this.p.y - this.course.path.lineAt(this.s) - roof;
    if (over > 0) {
      this.p.y -= over;
      this.v.y = Math.min(this.v.y, 0);
    }
    const u = this.course.path.across(this.p, this.s);
    if (Math.abs(u) < 10) return;
    const side = Math.sign(u);
    addTo(this.p, this.right, side * 10 - u);
    const out = dot(this.v, this.right) * side;
    if (out > 0) addTo(this.v, this.right, -out * side);
  }

  /** The hold a reaching hand goes for: near where the flight passes, and to the side you lean. */
  private choose(input: Input): Hold | null {
    let best: Hold | null = null;
    let bestCost = 1e9;
    const { holds } = this.course;
    const extra = this.stuck > 2 ? 2.5 : 0;
    for (let i = this.near(this.s - 7); i < holds.length; i++) {
      const h = holds[i];
      if (h.s > this.s + 30) break;
      if (this.gone(h) || (h.kind === "bird" && this.birds.get(h.id) === -99)) continue;
      if (h === this.left && this.time - this.leftAt < 0.55) continue;
      let near = 1e9;
      let when = 0;
      for (let t = 0.04; t < 1.9; t += 0.1) {
        this.ahead(t0, t);
        this.handhold(t1, h, t0, t);
        // A hand catches from below or level far better than from above.
        const above = Math.max(0, t0.y - t1.y - 0.4);
        const d = dist(t0, t1) + above * 0.8;
        if (d < near) {
          near = d;
          when = t;
        }
      }
      if (near > T.reach + 3.4 + extra) continue;
      const back = Math.max(0, this.s + 1 - h.s);
      const side = this.course.path.across(this.p, this.s);
      const lateral = (h.u - side) / 6;
      const high = (h.a.y + h.b.y) / 2 - (this.p.y + 2);
      const cost =
        Math.max(0, near - T.reach) * 1.5 +
        when * 1.4 +
        back * 0.9 +
        Math.max(0, -clamp(lateral, -1, 1) * input.x) * 2.5 -
        Math.max(0, clamp(lateral, -1, 1) * input.x) * 1.2 -
        clamp(high / 6, -1, 1) * input.y * 1.6 +
        (h === this.left ? 3 : 0);
      if (cost < bestCost) {
        bestCost = cost;
        best = h;
      }
    }
    return best;
  }

  /** The first hold at or past s. */
  near(s: number): number {
    const { holds } = this.course;
    let lo = 0;
    let hi = holds.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (holds[m].s < s) lo = m + 1;
      else hi = m;
    }
    return lo;
  }

  /** Where the flight will be in t seconds, as things are now. */
  private ahead(o: Vec, t: number): Vec {
    copy(o, this.p);
    addTo(o, this.v, t);
    addTo(o, this.g, t * t * 0.5);
    return addTo(o, this.wind, t * t * 0.5);
  }

  /** Lean the flight toward the hold, as far as arms and hope can. */
  private assist(h: Hold) {
    let near = 1e9;
    let when = 0.1;
    for (let t = 0.05; t < 1.5; t += 0.07) {
      this.ahead(t0, t);
      this.handhold(t1, h, t0, t);
      const d = dist(t0, t1);
      if (d < near) {
        near = d;
        when = t;
      }
    }
    const want = T.arm * 1.05;
    if (near < want) return;
    this.ahead(t0, when);
    this.handhold(t1, h, t0, when);
    sub(t2, t1, t0);
    const d = unit(t2);
    const k = this.stuck > 2 ? 2 : 1;
    const a = Math.min((2 * (d - want)) / (when * when + 0.02), T.help * k);
    this.v.x += t2.x * a * DT;
    this.v.z += t2.z * a * DT;
    this.v.y += clamp(t2.y * a, -T.helpUp, T.helpUp * k) * DT;
  }

  private catching(): boolean {
    if (this.air < 0.07 || this.noGrab > 0) return false;
    const { holds } = this.course;
    let best: Hold | null = null;
    let bestD = 1e9;
    const reach = T.reach + (this.stuck > 2 ? 0.6 : 0);
    for (let i = this.near(this.s - 14); i < holds.length; i++) {
      const h = holds[i];
      if (h.s > this.s + 14) break;
      if (this.gone(h) || (h.kind === "bird" && this.birds.get(h.id) === -99)) continue;
      if (h === this.left && this.time - this.leftAt < 0.5) continue;
      this.handhold(t1, h, this.p);
      const d = dist(t1, this.p);
      if (d > reach) continue;
      // Wait while it's still coming closer: a longer arm makes a better swing.
      this.ahead(t0, 0.03);
      this.handhold(t2, h, t0, 0.03);
      const closing = d - dist(t0, t2);
      if (closing > 0.03 && d > T.arm * 0.95 && h === this.target) continue;
      if (h !== this.target && this.target && this.target.s > h.s && closing > 0) continue;
      const cost = d + (h === this.target ? -2 : 0);
      if (cost < bestD) {
        bestD = cost;
        best = h;
      }
    }
    if (!best) return false;
    this.grab(best);
    return true;
  }

  private useLeaf(input: Input) {
    const falling = this.v.y < -6.5;
    if (!this.leaf && falling && this.leaves > 0 && this.air > 0.45) {
      this.ahead(t0, 0.35);
      const h = this.target;
      const soon = h ? dist(this.handhold(t1, h, t0, 0.35), t0) < T.reach : false;
      const lift = this.wind.y > 4;
      if (!soon || lift) {
        this.leaves--;
        this.leaf = T.leafTime;
        this.events.push({ type: "leaf" });
      }
    }
    if (!this.leaf) return;
    this.leaf = Math.max(0, this.leaf - DT * (this.wind.y > 4 ? 0.25 : 1));
    if (this.leaf === 0) {
      this.leaf = 0;
      return;
    }
    const lift = this.wind.y * 0.9;
    // With a hold just ahead, it all but floats.
    const close = this.target && this.target.s > this.s && this.target.s < this.s + 9;
    const fall = lift - T.leafFall * (close ? 0.35 : 1);
    this.v.y += (fall - this.v.y) * Math.min(1, 6 * DT);
    this.heading(t0, input.x);
    const go = T.leafGlide;
    this.v.x += (t0.x * go - this.v.x) * Math.min(1, 1.8 * DT);
    this.v.z += (t0.z * go - this.v.z) * Math.min(1, 1.8 * DT);
  }

  // --- Slides and walls --------------------------------------------------------------

  /** Something to slide down lies below, with no hold to reach for before its end: drift over it. */
  private towardSlide(): boolean {
    for (const sl of this.course.slides) {
      if (this.s < sl.s - 5 || this.s > sl.to - 3) continue;
      if (this.target && this.target.s > this.s && this.target.s < sl.to) continue;
      const span = sl.at[sl.at.length - 1];
      slideAlong(t0, t1, sl, clamp((this.s + 2 - sl.s) / (sl.to - sl.s), 0, 1) * span);
      const { path } = this.course;
      const off = path.across(t0, this.s + 2) - path.across(this.p, this.s);
      const k = clamp(off * 7, -T.help, T.help);
      addTo(this.v, this.right, (k - dot(this.v, this.right) * 2.2) * DT);
      // Thrown too high to come down in time: fold up and drop.
      if (this.p.y > t0.y + 3 && this.s > sl.s + 6) this.v.y -= 9 * DT;
      return true;
    }
    return false;
  }

  private touchSlide(): boolean {
    for (const sl of this.course.slides) {
      if (this.s < sl.s - 3 || this.s > sl.to + 1) continue;
      if (this.air < 0.3 && this.left === null) continue;
      let near = 1e9;
      let at = 0;
      for (let i = 0; i < sl.points.length - 1; i++) {
        const t = nearestOn(t0, sl.points[i], sl.points[i + 1], this.p);
        const d = dist(t0, this.p);
        if (d < near) {
          near = d;
          at = lerp(sl.at[i], sl.at[i + 1], t);
        }
      }
      if (near > 2.6 || at > sl.at[sl.at.length - 1] - 2 || this.v.y > 6) continue;
      this.slide = sl;
      this.slideAt = at;
      slideAlong(t0, t1, sl, at);
      this.slideV = clamp(Math.max(dot(this.v, t1), len(this.v) * 0.8), T.slideLow, T.slideTop);
      this.mode = "slide";
      this.leaf = 0;
      this.target = null;
      this.events.push({ type: "slide", kind: sl.kind });
      this.chain++;
      this.bestChain = Math.max(this.bestChain, this.chain);
      this.flow = Math.min(1, this.flow + 0.05);
      if (this.fresh(sl.s)) this.points("slide", 25);
      return true;
    }
    return false;
  }

  private ride(input: Input, let_go: boolean) {
    const sl = this.slide!;
    slideAlong(t0, t1, sl, this.slideAt);
    this.slideV += dot(this.g, t1) * DT * 0.85;
    this.slideV = clamp(this.slideV - this.slideV * 0.09 * DT, T.slideLow, T.slideTop);
    this.slideAt += this.slideV * DT;
    const last = sl.at[sl.at.length - 1];
    slideAlong(t0, t1, sl, Math.min(this.slideAt, last));
    // Land on it softly.
    t0.y += 0.75;
    const k = 1 - Math.exp(-DT * 22);
    this.p.x += (t0.x - this.p.x) * k + t1.x * this.slideV * DT * (1 - k);
    this.p.y += (t0.y - this.p.y) * k + t1.y * this.slideV * DT * (1 - k);
    this.p.z += (t0.z - this.p.z) * k + t1.z * this.slideV * DT * (1 - k);
    copy(this.v, t1);
    scale(this.v, this.slideV);
    void input;
    const end = this.slideAt >= last;
    if (let_go || end) {
      this.v.y += let_go ? 6.8 : 5;
      this.events.push({ type: "leap" });
      this.leap(null);
      this.air = 0.31 * (end ? 0 : 1);
      this.slideUsed = sl;
    }
  }
  slideUsed: Slide | null = null;

  /** A wall coming up that the reaching hand means to run along. */
  private wallAhead(): Wall | null {
    const u = this.course.path.across(this.p, this.s);
    for (const w of this.course.walls) {
      if (this.s < w.from - 9 || this.s > w.to - 5) continue;
      if (this.target && this.target.s < w.from + 2 && this.target.s > this.s) continue;
      if (Math.abs(u - w.u) < 6 && this.noWall <= 0) return w;
    }
    return null;
  }

  private touchWall(): boolean {
    if (this.noWall > 0) return false;
    const u = this.course.path.across(this.p, this.s);
    const y = this.p.y - this.course.path.yAt(this.s);
    for (const w of this.course.walls) {
      if (this.s < w.from || this.s > w.to - 3) continue;
      if (Math.abs(u - w.u) > 2.4 || y < w.low || y > w.high) continue;
      this.wall = w;
      this.wallFor = 0;
      this.mode = "wall";
      this.leaf = 0;
      this.target = null;
      this.wallY = Math.max(this.v.y * 0.45, 2.2);
      this.events.push({ type: "wall" });
      this.chain++;
      this.bestChain = Math.max(this.bestChain, this.chain);
      this.flow = Math.min(1, this.flow + 0.05);
      if (this.fresh(w.from)) this.points("wall", 25);
      return true;
    }
    return false;
  }

  private run(input: Input, let_go: boolean) {
    const w = this.wall!;
    this.wallFor += DT;
    const { path } = this.course;
    const speed = Math.max(dot(this.v, this.fwd), T.wallSpeed);
    const tired = smooth(T.wallTime * 0.55, T.wallTime * 1.3, this.wallFor);
    this.wallY += this.g.y * DT * lerp(0.22, 0.9, tired);
    this.wallY = Math.max(this.wallY, -9);
    const slope = path.slopeAt(this.s);
    const u = path.across(this.p, this.s);
    copy(this.v, this.fwd);
    scale(this.v, speed);
    this.v.y = this.wallY + slope * speed;
    addTo(this.v, this.right, (w.u - w.side * 0.55 - u) * 12);
    addTo(this.p, this.v, DT);
    const end = this.s > w.to;
    const low = this.p.y < path.yAt(this.s) + w.low - 1;
    if (let_go || end || low || !input.hold) {
      copy(this.v, this.fwd);
      scale(this.v, speed + 0.8);
      addTo(this.v, this.right, -w.side * 4.6 + input.x * 2);
      this.v.y = Math.max(0, this.wallY * 0.5) + (low ? 2 : 6.6) + slope * speed;
      this.events.push({ type: "leap" });
      this.leap(null);
      this.noWall = 0.5;
    }
  }

  // --- Falling -------------------------------------------------------------------------

  private fall() {
    this.mode = "down";
    this.timer = T.lie;
    this.falls++;
    if (this.farthest > this.stuckAt + 14) this.stuck = 0;
    this.stuck++;
    this.stuckAt = this.farthest;
    this.chain = 0;
    this.flow *= 0.4;
    this.leaf = 0;
    this.leaves = Math.max(1, this.leaves);
    this.events.push({ type: "down", into: landingAt(this.course, this.s) });
    copy(this.v, ZERO);
  }

  /** The giant's hide twitches, as a horse's does at a fly, and up you go. */
  private throwBack() {
    let to = this.lastHold!;
    // Many falls at one place: be thrown past it.
    if (this.stuck > 5) {
      const next = this.course.holds.find(
        (h) => h.s > to.s + 2 && h.way === "main" && !["bird", "claw", "dead"].includes(h.kind),
      );
      if (next) {
        to = next;
        this.stuck = 0;
      }
    }
    this.lastHold = to;
    this.mode = "toss";
    this.timer = T.toss;
    copy(this.from, this.p);
    this.events.push({ type: "toss" });
    for (const [id, t] of this.birds) if (t < 0 || this.time - t > 4) this.birds.delete(id);
  }

  private tossed() {
    this.timer -= DT;
    const h = this.lastHold!;
    if (h.kind === "liana") this.vineEnd(t0, h);
    else {
      copy(t0, h.a);
      scale(addTo(t0, h.b), 0.5);
    }
    t0.y -= T.arm;
    const t = clamp(1 - this.timer / T.toss, 0, 1);
    const up = Math.sin(t * Math.PI) * 3.4;
    copy(t1, this.p);
    this.p.x = lerp(this.from.x, t0.x, t);
    this.p.y = lerp(this.from.y, t0.y, 1 - (1 - t) * (1 - t)) + up;
    this.p.z = lerp(this.from.z, t0.z, t);
    sub(this.v, this.p, t1);
    scale(this.v, 1 / DT);
    if (t < 1) return;
    scale(this.v, 0);
    this.attach(h, null);
    if (h.kind === "liana") {
      this.vineEnd(t0, h);
      this.along = dist(t0, h.a);
      copy(this.grip, h.a);
    }
    this.arm = this.fullArm();
    this.sticky = true;
    this.air = 0;
    this.birds.clear();
    // The finger may still be down from before the fall: that counts as holding on.
    this.wasDown = false;
  }

  // --- Fruit -----------------------------------------------------------------------------

  private pick() {
    if (this.mode === "down" || this.mode === "toss") return;
    const { fruit } = this.course;
    while (this.fruitFrom < fruit.length && fruit[this.fruitFrom].s < this.s - 30) this.fruitFrom++;
    for (let i = Math.max(0, this.fruitFrom - 40); i < fruit.length; i++) {
      const f = fruit[i];
      if (f.s > this.s + 5) break;
      if (
        this.eaten[f.id] ||
        dist(f.at, this.p) > (f.kind === "fig" ? 1.9 : f.kind === "sun" ? 2.8 : 2.3)
      )
        continue;
      this.eaten[f.id] = 1;
      this.events.push({ type: "fruit", kind: f.kind, id: f.id, at: f.at });
      if (f.kind === "fig") {
        this.figs++;
        this.points("fig", 5);
      } else if (f.kind === "leaf") this.leaves = Math.min(3, this.leaves + 1);
      else {
        this.suns.push(fruit.filter((x) => x.kind === "sun" && x.id < f.id).length);
        this.points("sun", 150);
      }
    }
  }

  /** A copy to try things out on: what a player imagines before letting go. */
  fork(): Game {
    const g = Object.create(Game.prototype) as Record<string, unknown>;
    for (const [k, v] of Object.entries(this)) {
      if (k === "course" || k === "hold" || k === "gait" || typeof v !== "object" || v === null)
        g[k] = v;
      else if (v instanceof Map)
        g[k] = new Map([...v].map(([i, x]) => [i, typeof x === "object" ? { ...x } : x]));
      else if (v instanceof Uint8Array) g[k] = v.slice();
      else if (Array.isArray(v)) g[k] = [...v];
      else if ("id" in v || "points" in v || "from" in v) g[k] = v;
      else g[k] = { ...v };
    }
    const out = g as unknown as Game;
    out.events = [];
    return out;
  }
}

const ZERO = vec();
const t0 = vec();
const t1 = vec();
const t2 = vec();
const t3 = vec();
const t4 = vec();
const t5 = vec();
const t6 = vec();

function along(o: Vec, path: Vec[], k: number): Vec {
  const i = Math.min(Math.floor(k), path.length - 2);
  const t = k - i;
  const at = (j: number) => path[clamp(j, 0, path.length - 1)];
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  for (const n of ["x", "y", "z"] as const)
    o[n] =
      0.5 *
      (2 * b[n] +
        (c[n] - a[n]) * t +
        (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t +
        (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t);
  return o;
}

/** The point at a distance along a slide, and the way it runs there. */
export function slideAlong(o: Vec, dir: Vec, sl: Slide, at: number) {
  let i = 0;
  while (i < sl.at.length - 2 && sl.at[i + 1] < at) i++;
  const t = clamp((at - sl.at[i]) / (sl.at[i + 1] - sl.at[i]), 0, 1);
  const a = sl.points[i];
  const b = sl.points[i + 1];
  o.x = lerp(a.x, b.x, t);
  o.y = lerp(a.y, b.y, t);
  o.z = lerp(a.z, b.z, t);
  sub(dir, b, a);
  unit(dir);
}
