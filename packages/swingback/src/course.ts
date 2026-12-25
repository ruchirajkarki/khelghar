/**
 * A course: the line through the forest, and everything on it to swing from,
 * run along, slide down, pick or be thrown by. Built with a small drawing kit
 * (Builder) that lays things out by distance along the line (s), to the right
 * of it (u) and above it (h).
 */
import { TUNING } from "./tuning";
import type { Vec } from "./vec";
import { clamp, dot, lerp, smooth, vec } from "./vec";

export type HoldKind =
  /** A bough across the way. Bends a little. */
  | "branch"
  /** A young bough that bends far and flings. */
  | "springy"
  /** Dead wood: breaks soon after you take it. */
  | "dead"
  /** A long vine from above. */
  | "liana"
  /** A tuft of the giant's own hair. */
  | "fur"
  /** One of the giant's bony ridges. */
  | "bone"
  /** A bird's feet: it carries you. */
  | "bird"
  /** The giant's own claw, raking past. */
  | "claw";

export interface Hold {
  id: number;
  kind: HoldKind;
  /** Where hands can go: anywhere from a to b. For a vine, a is where it's tied and b its end. */
  a: Vec;
  b: Vec;
  s: number;
  u: number;
  h: number;
  /** Which way round this one belongs to: the main line, or a named side way. */
  way: string;
  /** Birds and claws: where they go, as points a second apart. */
  carry?: Vec[];
  /** Claws run on the clock: once around in this many seconds. */
  every?: number;
  /** Tells variants apart when drawing. */
  seed: number;
}

export interface Wall {
  from: number;
  to: number;
  /** Which side of the way it stands, and how far. */
  side: 1 | -1;
  u: number;
  low: number;
  high: number;
  way: string;
}

export interface Slide {
  points: Vec[];
  /** Distance along it at each point. */
  at: number[];
  s: number;
  to: number;
  way: string;
  kind: "trunk" | "tusk" | "root";
}

export interface Fruit {
  id: number;
  at: Vec;
  s: number;
  /** fig: a mouthful. sun: one of the hidden golden ones. leaf: a broad leaf to fall under. */
  kind: "fig" | "sun" | "leaf";
}

/** The giant's gait over a stretch. */
export interface Gait {
  from: number;
  /** Seconds between footfalls. 0: standing or asleep. */
  every: number;
  /** How much the ground heaves: 1 is a walk. */
  heave: number;
}

export interface Lean {
  from: number;
  to: number;
  /** Radians, positive to the right. */
  by: number;
  /** Rocks from side to side this many times a second instead of holding still. */
  rock?: number;
}

export interface Wind {
  from: number;
  to: number;
  /** Push along the way, to the right, and up. */
  along: number;
  across: number;
  up: number;
  /** Seconds from gust to gust. 0: steady. */
  every: number;
}

/** Falling water across the way. A footfall shakes a gap in it. */
export interface Water {
  s: number;
  u: number;
  wide: number;
  deep: number;
}

export type Landing = "moss" | "pool" | "sea" | "mud" | "ferns" | "fluff";

export interface Course {
  id: string;
  path: Path;
  holds: Hold[];
  walls: Wall[];
  slides: Slide[];
  fruit: Fruit[];
  gaits: Gait[];
  leans: Lean[];
  winds: Wind[];
  waters: Water[];
  /** Where the family calls. */
  calls: number[];
  /** Places to pick up again after leaving. */
  rests: number[];
  /** Named moments the giant or the world has, for whoever draws them. */
  moments: { s: number; what: string }[];
  landings: { from: number; into: Landing }[];
  end: number;
  suns: number;
  /** In a cave: how far above the way a head can go. */
  roof?: number;
}

const STEP = 2;

/** The line itself, sampled every STEP. */
export class Path {
  readonly x: number[] = [];
  readonly y: number[] = [];
  readonly z: number[] = [];
  readonly yaw: number[] = [];
  /** The height the way runs at here (boughs, slides, walls), and where a fall ends. */
  private line: number[] = [];
  private low: number[] = [];
  readonly length: number;

  constructor(length: number, yawAt: (s: number) => number, yAt: (s: number) => number) {
    const n = Math.ceil(length / STEP) + 40;
    this.length = length;
    // Start well before 0, so there's forest behind the first hold.
    let x = 0;
    let z = 0;
    for (let i = 0; i < n; i++) {
      const s = i * STEP;
      const yaw = yawAt(s);
      this.x.push(x);
      this.y.push(yAt(s));
      this.z.push(z);
      this.yaw.push(yaw);
      x += Math.sin(yaw) * STEP;
      z -= Math.cos(yaw) * STEP;
    }
  }

  private pick(list: number[], s: number): number {
    const k = clamp(s / STEP, 0, list.length - 1.001);
    const i = Math.floor(k);
    return lerp(list[i], list[i + 1], k - i);
  }

  /** Learn the heights from the course itself: (s, y) pairs along the main line. */
  settle(points: [number, number][], depth: number) {
    const all = [...points].sort((a, b) => a[0] - b[0]);
    const raw: number[] = [];
    let k = 0;
    for (let i = 0; i < this.x.length; i++) {
      const s = i * STEP;
      while (k < all.length - 1 && all[k + 1][0] <= s) k++;
      const [a, b] = [all[k], all[Math.min(k + 1, all.length - 1)]];
      raw.push(
        b[0] > a[0]
          ? lerp(a[1], b[1], clamp((s - a[0]) / (b[0] - a[0]), 0, 1))
          : s < a[0]
            ? a[1]
            : b[1],
      );
    }
    const at = (list: number[], i: number) => list[clamp(i, 0, list.length - 1)];
    this.line = raw.map((_, i) => {
      let sum = 0;
      for (let j = -4; j <= 4; j++) sum += at(raw, i + j);
      return sum / 9;
    });
    this.low = raw.map((_, i) => {
      let low = 1e9;
      for (let j = -4; j <= 4; j++) low = Math.min(low, at(raw, i + j));
      return low - depth;
    });
  }

  /** How high the way runs here. */
  lineAt(s: number) {
    return this.pick(this.line, s);
  }
  /** How low is too low here. */
  lowAt(s: number) {
    return this.pick(this.low, s);
  }
  yawAt(s: number) {
    return this.pick(this.yaw, s);
  }
  yAt(s: number) {
    return this.pick(this.y, s);
  }
  /** How steeply the line climbs. */
  slopeAt(s: number) {
    return (this.yAt(s + 2) - this.yAt(s - 2)) / 4;
  }

  /** s along, u right, h up, into o. Works a little before the start and after the end. */
  place(o: Vec, s: number, u: number, h: number): Vec {
    const yaw = this.yawAt(s);
    const over = Math.min(0, s);
    o.x = this.pick(this.x, s) + Math.cos(yaw) * u + Math.sin(yaw) * over;
    o.z = this.pick(this.z, s) + Math.sin(yaw) * u - Math.cos(yaw) * over;
    o.y = this.yAt(s) + h;
    return o;
  }

  ahead(o: Vec, s: number): Vec {
    const yaw = this.yawAt(s);
    o.x = Math.sin(yaw);
    o.y = 0;
    o.z = -Math.cos(yaw);
    return o;
  }
  right(o: Vec, s: number): Vec {
    const yaw = this.yawAt(s);
    o.x = Math.cos(yaw);
    o.y = 0;
    o.z = Math.sin(yaw);
    return o;
  }

  /** How far along p is, looking near a last known answer. */
  find(p: Vec, near: number): number {
    let s = near;
    for (let i = 0; i < 4; i++) {
      this.place(t0, s, 0, 0);
      this.ahead(t1, s);
      const d = (p.x - t0.x) * t1.x + (p.z - t0.z) * t1.z;
      s += d;
      if (Math.abs(d) < 0.02) break;
    }
    return s;
  }
  across(p: Vec, s: number): number {
    this.place(t0, s, 0, 0);
    this.right(t1, s);
    t0.x = p.x - t0.x;
    t0.y = 0;
    t0.z = p.z - t0.z;
    return dot(t0, t1);
  }
}
const t0 = vec();
const t1 = vec();

interface Spot {
  s: number;
  u: number;
  h: number;
}

export interface HoldOptions {
  /** Right of the last hold (or of the line, with `at`). */
  u?: number;
  /** Above the last hold. */
  h?: number;
  /** How wide the bough is across the way. */
  wide?: number;
  /** Turned from straight across, in radians. */
  skew?: number;
  /** Higher at its right end by this much. */
  tilt?: number;
  /** Vines: how long. */
  long?: number;
  /** No fruit on the way to it. */
  bare?: boolean;
}

/** Draws a course hold by hold. */
export class Builder {
  s = 0;
  u = 0;
  h = 0;
  private spots: ((path: Path, c: Course) => void)[] = [];
  private turns: { s: number; over: number; by: number }[] = [];
  private climbs: { s: number; over: number; by: number }[] = [];
  private way = "main";
  private before: Spot | null = null;
  private branches: { back: Spot; prev: Spot | null; last: number } | null = null;
  private lastS = 0;
  private seed = 1;
  private c: Course;

  constructor(id: string) {
    this.c = {
      id,
      path: null as unknown as Path,
      holds: [],
      walls: [],
      slides: [],
      fruit: [],
      gaits: [{ from: 0, every: 0, heave: 0 }],
      leans: [],
      winds: [],
      waters: [],
      calls: [],
      rests: [0],
      moments: [],
      landings: [],
      end: 0,
      suns: 0,
    };
  }

  /** Bend the way to the right (radians) over a distance from here. */
  turn(by: number, over: number) {
    this.turns.push({ s: this.s, over, by });
    return this;
  }
  /** Raise (or lower) the way over a distance from here. */
  climb(by: number, over: number) {
    this.climbs.push({ s: this.s, over, by });
    return this;
  }

  private put(kind: HoldKind, gap: number, o: HoldOptions, more?: Partial<Hold>) {
    const from: Spot = { s: this.s, u: this.u, h: this.h };
    this.s += gap;
    this.u += o.u ?? 0;
    this.h += o.h ?? 0;
    const spot: Spot = { s: this.s, u: this.u, h: this.h };
    const { way } = this;
    const seed = this.seed++;
    const wide = (o.wide ?? (kind === "fur" || kind === "bird" || kind === "claw" ? 1 : 5)) / 2;
    const skew = o.skew ?? 0;
    const tilt = (o.tilt ?? 0) / 2;
    this.spots.push((path, c) => {
      const a = vec();
      const b = vec();
      if (kind === "liana") {
        path.place(a, spot.s, spot.u, spot.h + (o.long ?? 8));
        path.place(b, spot.s, spot.u, spot.h);
      } else {
        path.place(
          a,
          spot.s - Math.sin(skew) * wide,
          spot.u - Math.cos(skew) * wide,
          spot.h - tilt,
        );
        path.place(
          b,
          spot.s + Math.sin(skew) * wide,
          spot.u + Math.cos(skew) * wide,
          spot.h + tilt,
        );
      }
      c.holds.push({
        id: c.holds.length,
        kind,
        a,
        b,
        s: spot.s,
        u: spot.u,
        h: spot.h,
        way,
        seed,
        ...more,
      });
    });
    if (!o.bare && gap > 6 && this.before && seed % 3 !== 0) this.arc(from, spot);
    this.before = spot;
    if (way === "main") this.lastS = this.s;
    return this;
  }

  /** A few figs along the arc from one hold to the next. */
  private arc(a: Spot, b: Spot) {
    const n = Math.max(2, Math.min(4, Math.round((b.s - a.s) / 5)));
    const rise = 0.3 + (b.s - a.s) * 0.05;
    for (let i = 0; i < n; i++) {
      const t = (i + 1) / (n + 1);
      this.fruitAt(
        "fig",
        lerp(a.s + 1.5, b.s - 1, t),
        lerp(a.u, b.u, t),
        lerp(a.h, b.h, t) - 1.6 + rise * 4 * t * (1 - t),
      );
    }
  }
  private fruitAt(kind: Fruit["kind"], s: number, u: number, h: number) {
    if (kind === "sun") this.c.suns++;
    this.spots.push((path, c) => {
      c.fruit.push({ id: c.fruit.length, kind, s, at: path.place(vec(), s, u, h) });
    });
  }
  /** Fruit from here: along, across from and above the last hold. */
  fruit(kind: Fruit["kind"], ds: number, du = 0, dh = 0) {
    this.fruitAt(kind, this.s + ds, this.u + du, this.h + dh);
    return this;
  }

  branch(gap: number, o: HoldOptions = {}) {
    return this.put("branch", gap, o);
  }
  springy(gap: number, o: HoldOptions = {}) {
    return this.put("springy", gap, o);
  }
  dead(gap: number, o: HoldOptions = {}) {
    return this.put("dead", gap, o);
  }
  liana(gap: number, o: HoldOptions = {}) {
    return this.put("liana", gap, o);
  }
  fur(gap: number, o: HoldOptions = {}) {
    return this.put("fur", gap, o);
  }
  bone(gap: number, o: HoldOptions = {}) {
    return this.put("bone", gap, { wide: 9, ...o });
  }

  /** A bird waiting at a gap, that flies on over `points` (along, across, up from where it waits). */
  bird(gap: number, points: [number, number, number][], o: HoldOptions = {}) {
    const from = { s: this.s + gap, u: this.u + (o.u ?? 0), h: this.h + (o.h ?? 0) };
    this.put("bird", gap, o);
    const make = this.spots.pop()!;
    const fix = (path: Path, c: Course) => {
      make(path, c);
      c.holds[c.holds.length - 1].carry = [[0, 0, 0] as const, ...points].map(([s, u, h]) =>
        path.place(vec(), from.s + s, from.u + u, from.h + h),
      );
    };
    this.spots.push(fix);
    const [s, u, h] = points[points.length - 1];
    this.s += s;
    this.u += u;
    this.h += h;
    this.before = null;
    if (this.way === "main") this.lastS = this.s;
    return this;
  }

  /** The giant's claw rakes back and forth through the trees every few seconds. */
  claw(gap: number, points: [number, number, number][], every: number, o: HoldOptions = {}) {
    const from = { s: this.s + gap, u: this.u + (o.u ?? 0), h: this.h + (o.h ?? 0) };
    this.put("claw", gap, { ...o, bare: true });
    const make = this.spots.pop()!;
    this.spots.push((path, c) => {
      make(path, c);
      const hold = c.holds[c.holds.length - 1];
      hold.every = every;
      hold.carry = [[0, 0, 0] as const, ...points].map(([s, u, h]) =>
        path.place(vec(), from.s + s, from.u + u, from.h + h),
      );
    });
    const [s, u, h] = points[points.length - 1];
    this.s += s;
    this.u += u;
    this.h += h;
    this.before = null;
    if (this.way === "main") this.lastS = this.s;
    return this;
  }

  /** A wall to run along, starting after a gap. */
  wall(gap: number, long: number, side: 1 | -1, off = 3.2, h = 0) {
    const from = this.s + gap;
    const u = this.u + side * off;
    const { way } = this;
    const low = this.h + h - 9;
    const high = this.h + h + 5;
    this.spots.push((_, c) => {
      c.walls.push({ from, to: from + long, side, u, low, high, way });
    });
    this.s = from + long;
    this.h += h;
    this.before = null;
    if (way === "main") this.lastS = this.s;
    return this;
  }

  /** Something to slide down: points as along, across, up from the last hold. */
  slide(kind: Slide["kind"], points: [number, number, number][], figs = true) {
    const o = { s: this.s, u: this.u, h: this.h };
    const { way } = this;
    const fine = curve(points, 1.5);
    this.spots.push((path, c) => {
      const at = [0];
      const out: Vec[] = [];
      for (const [s, u, h] of fine) {
        const p = path.place(vec(), o.s + s, o.u + u, o.h + h);
        if (out.length) {
          const q = out[out.length - 1];
          at.push(at[at.length - 1] + Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z));
        }
        out.push(p);
      }
      c.slides.push({
        points: out,
        at,
        s: o.s + fine[0][0],
        to: o.s + fine[fine.length - 1][0],
        way,
        kind,
      });
    });
    if (figs)
      for (let i = 4; i < fine.length - 2; i += 3)
        this.fruitAt("fig", o.s + fine[i][0], o.u + fine[i][1], o.h + fine[i][2] + 1.3);
    const [s, u, h] = points[points.length - 1];
    this.s += s;
    this.u += u;
    this.h += h;
    this.before = null;
    if (way === "main") this.lastS = this.s;
    return this;
  }

  /** Another way round, starting from the last hold. `back()` returns to where the main line was. */
  side(name: string) {
    this.branches = {
      back: { s: this.s, u: this.u, h: this.h },
      prev: this.before,
      last: this.lastS,
    };
    this.way = name;
    return this;
  }
  back() {
    const b = this.branches;
    if (!b) return this;
    this.s = b.back.s;
    this.u = b.back.u;
    this.h = b.back.h;
    this.before = b.prev;
    this.way = "main";
    this.branches = null;
    return this;
  }

  gait(every: number, heave = 1) {
    this.c.gaits.push({ from: this.s, every, heave });
    return this;
  }
  lean(by: number, long: number, rock?: number) {
    this.c.leans.push({ from: this.s, to: this.s + long, by, rock });
    return this;
  }
  wind(long: number, w: Partial<Wind>) {
    this.c.winds.push({
      along: 0,
      across: 0,
      up: 0,
      every: 0,
      ...w,
      from: this.s,
      to: this.s + long,
    });
    return this;
  }
  /** Falling water this far on. */
  water(ds: number, wide = 14, deep = 2) {
    this.c.waters.push({ s: this.s + ds, u: this.u, wide, deep });
    return this;
  }
  call() {
    this.c.calls.push(this.s);
    return this;
  }
  rest() {
    this.c.rests.push(this.s);
    return this;
  }
  moment(what: string, ds = 0) {
    this.c.moments.push({ s: this.s + ds, what });
    return this;
  }
  into(into: Landing) {
    this.c.landings.push({ from: this.s, into });
    return this;
  }

  roof(above: number) {
    this.c.roof = above;
    return this;
  }

  done(tail = 9): Course {
    const { c } = this;
    c.end = this.s + tail;
    const sum = (list: { s: number; over: number; by: number }[]) => (s: number) => {
      let y = 0;
      for (const t of list) y += t.by * smooth(t.s, t.s + t.over, s);
      return y;
    };
    c.path = new Path(c.end + 60, sum(this.turns), sum(this.climbs));
    for (const f of this.spots) f(c.path, c);
    // By distance, so what's near is quick to find.
    c.holds.sort((a, b) => a.s - b.s || a.u - b.u);
    c.holds.forEach((h, i) => {
      h.id = i;
    });
    c.fruit.sort((a, b) => a.s - b.s);
    c.fruit.forEach((f, i) => {
      f.id = i;
    });
    const heights: [number, number][] = [];
    for (const h of c.holds) {
      if (h.way !== "main") continue;
      if (h.carry) for (const p of h.carry) heights.push([c.path.find(p, h.s + 10), p.y]);
      else heights.push([h.s, h.kind === "liana" ? h.b.y + 1.5 : (h.a.y + h.b.y) / 2]);
    }
    for (const sl of c.slides)
      for (const p of sl.points) heights.push([c.path.find(p, sl.s + 5), p.y + 2.4]);
    for (const w of c.walls)
      for (const s of [w.from, w.to]) heights.push([s, c.path.yAt(s) + w.low + 9]);
    c.path.settle(heights, TUNING.depth);
    if (!c.landings.length) c.landings.push({ from: 0, into: "moss" });
    return c;
  }
}

/** A smooth curve through points, resampled about every `step`. */
export function curve(
  points: [number, number, number][],
  step: number,
): [number, number, number][] {
  const out: [number, number, number][] = [];
  const at = (i: number) => points[clamp(i, 0, points.length - 1)];
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const n = Math.max(
      1,
      Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]) / step),
    );
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(
        [0, 1, 2].map(
          (a) =>
            0.5 *
            (2 * p1[a] +
              (p2[a] - p0[a]) * t +
              (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t +
              (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t),
        ) as [number, number, number],
      );
    }
  }
  out.push([...points[points.length - 1]]);
  return out;
}
