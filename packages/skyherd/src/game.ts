/**
 * One flight over the valley, in fixed steps of 1/60 s. `step(input)` is the
 * only way in; `news` is what happened this step, for the picture and sound.
 */
import { type Bird, fly, hatch, type Input } from "./bird";
import {
  type Air,
  type Cloud,
  cloudOf,
  FULLEST,
  feels,
  girth,
  graze,
  type Kind,
  TEMPERS,
} from "./cloud";
import type { FlightPlan, Goal } from "./flights";
import {
  burn,
  type Dust,
  FIRE,
  type Fire,
  HUNGER,
  type Hunger,
  hunger,
  hungerOf,
  maw,
  type Rustler,
  rustle,
  rustlerOf,
} from "./foes";
import { clamp, dice, flat, type Point, type Spot, smooth } from "./maths";
import { type Bell, hangBells } from "./places";
import { type LakeName, lakeAt, type Valley } from "./valley";

export const STEP = 1 / 60;

/** The green grid: 16 m to a cell. */
export const GCOLS = 128;
export const GROWS = 256;
export const GCELL = 16;

export const TUNE = {
  clap: 1.15,
  clapReach: 78,
  clapPush: 25,
  /** Water a second in a downpour, and in the soft rain over thirsty ground. */
  pour: 0.62,
  settle: 0.1,
  /** Seconds of downpour from one pass through. */
  pass: 2.6,
  snag: 0.13,
  merge: 1.5,
};

export type News =
  | { type: "clap"; at: Point }
  | { type: "touch"; how: "brush" | "skim" | "bump"; speed: number }
  | { type: "enter"; cloud: number; kind: Kind }
  | { type: "pour"; cloud: number }
  | { type: "flinch"; cloud: number; kind: Kind }
  | { type: "merge"; cloud: number; into: number }
  | { type: "split"; cloud: number; from: number }
  | { type: "snag"; cloud: number }
  | { type: "dry"; cloud: number }
  | { type: "bolt"; from: Point; to: Point; hit: "rod" | "ship" | "bird" | "ground" }
  | { type: "rod"; index: number }
  | { type: "fire"; what: "out" | "catch"; index: number }
  | { type: "ship"; what: "aim" | "net" | "cut" | "stolen" | "away"; ship: number }
  | { type: "wind"; what: "wake" | "gulp" | "cough" | "beaten" }
  | { type: "strays"; count: number }
  | { type: "bell"; index: number }
  | { type: "goal"; index: number }
  | { type: "won" }
  | { type: "lost"; why: "burnt" };

export interface Wave extends Spot {
  r: number;
  most: number;
}

export interface Rod extends Point {
  lit: boolean;
}

export class Game {
  time = 0;
  bird: Bird;
  clouds: Cloud[] = [];
  goal = 0;
  /** Water, clouds or strikes given to the present goal. */
  got = 0;
  over: "won" | "lost" | null = null;
  /** Seconds since it ended. */
  after = 0;
  news: News[] = [];
  green: Float32Array;
  waves: Wave[] = [];
  /** The river has run down to here. */
  river: number;
  riverTo: number;
  dry: Set<LakeName>;
  fires: Fire[] = [];
  ships: Rustler[] = [];
  hunger: Hunger | null = null;
  dust: Dust | null = null;
  rods: Rod[] = [];
  /** Where the old bells hang, and which have been rung. */
  readonly hung: Bell[];
  bells = new Set<number>();
  air: Air;
  /** Clouds eaten, stolen or dried out. */
  lost = 0;
  /** Water that fell where it was wanted, and anywhere. */
  given = 0;
  rained = 0;
  clapped = 0;
  private mercy: number;
  private wasClap = false;
  private inside = new Set<number>();
  private snagged = new Set<number>();
  private flinched = new Set<number>();
  private ids = 1;
  private strays = 0;
  private roll: () => number;
  private hush = 0;
  readonly floor: (x: number, z: number) => number;

  constructor(
    readonly valley: Valley,
    readonly plan: FlightPlan,
    world: { green?: Float32Array; river?: number; dry?: Iterable<LakeName>; tries?: number } = {},
  ) {
    this.roll = dice(plan.seed);
    // Each time the wood burns down, the wind is kinder on the next try.
    this.mercy = 0.78 ** Math.min(4, world.tries ?? 0);
    this.hung = hangBells((x, z) => valley.ground(x, z));
    this.green = world.green ?? new Float32Array(GCOLS * GROWS);
    this.river = this.riverTo = world.river ?? 0;
    this.dry = new Set(world.dry ?? plan.dry);
    this.floor = (x, z) => {
      const g = valley.ground(x, z);
      if (g > 485) return g;
      const l = lakeAt(valley, x, z);
      return l && !this.dry.has(l.name) ? l.level : g;
    };
    const s = plan.start;
    const y = this.floor(s.x, s.z) + (s.up ?? 40);
    this.bird = hatch(s.x, y, s.z, s.yaw);
    this.air = {
      windX: plan.wind?.x ?? 0,
      windZ: plan.wind?.z ?? 0,
      still: plan.still ?? 9999,
      warm: plan.warm ?? [],
      sun: plan.sun ?? 0,
      frost: plan.frost ?? 9999,
      time: 0,
    };
    for (const c of plan.clouds) this.add(c.kind, c.x, c.z, c.water, c.leads, c.up);
    for (const f of plan.fires ?? [])
      this.fires.push({
        x: f.x,
        z: f.z,
        y: valley.ground(f.x, f.z),
        heat: f.heat,
        burnt: 0,
      });
    for (const [i, r] of (plan.ships ?? []).entries())
      this.ships.push(
        rustlerOf(
          i + 1,
          { x: r.x, y: valley.ground(r.x, r.z) + 110, z: r.z },
          { x: r.x, z: r.z },
          r.nerve,
        ),
      );
    if (plan.hunger) this.hunger = hungerOf(plan.hunger);
    if (plan.dust) this.dust = { ...plan.dust };
    for (const r of plan.rods ?? [])
      this.rods.push({ x: r.x, z: r.z, y: valley.ground(r.x, r.z) + (r.up ?? 24), lit: false });
  }

  get target(): Goal | null {
    return this.over ? null : (this.plan.goals[this.goal] ?? null);
  }

  get need(): number {
    const g = this.target;
    if (!g) return 0;
    if (g.kind === "rain") return g.need;
    if (g.kind === "gather") return g.count;
    if (g.kind === "strike") return this.rods.length;
    if (g.kind === "fires") return this.fires.length;
    return 1;
  }

  /** Water still in the sky. */
  get water(): number {
    let w = 0;
    for (const c of this.clouds) w += c.water;
    return w;
  }

  add(kind: Kind, x: number, z: number, water: number, leads = false, up?: number): Cloud {
    const at = { x, y: Math.max(0, this.floor(x, z)) + (up ?? 30 + girth(water)), z };
    const c = cloudOf(this.ids++, kind, at, water, leads, this.roll());
    this.clouds.push(c);
    return c;
  }

  step(input: Input) {
    this.news = [];
    const dt = STEP;
    this.time += dt;
    this.air.time = this.time;
    if (this.over) this.after += dt;

    // Warm air under her wings.
    let lift = 0;
    const b = this.bird;
    for (const w of this.air.warm) {
      const d = flat(w, b);
      if (b.y < w.top + 30) lift = Math.max(lift, w.up * 0.95 * smooth(w.r * 1.15, w.r * 0.5, d));
    }
    const h = this.hunger;
    if (h && h.mood !== "gone" && h.mood !== "sleep") {
      const d = flat(h, b);
      const m = maw(h);
      if (d < m * 1.5) {
        // Flung round and out.
        const k = 1 - d / (m * 1.5);
        lift += k * 30;
        b.yaw += k * dt * 3.2;
        if (d < m * 0.6 && b.dazed <= 0) b.dazed = 0.5;
      }
    }
    const touch = fly(b, input, dt, this.valley, this.floor, this.hush, lift);
    if (touch) this.news.push({ type: "touch", how: touch, speed: b.speed });

    this.clapped = Math.max(0, this.clapped - dt);
    if (input.clap && !this.wasClap && this.clapped <= 0 && b.dazed <= 0) this.clap();
    this.wasClap = input.clap;

    this.flock(dt);
    if (this.fires.length) this.fire(dt);
    this.foes(dt);
    this.wakes(dt);
    if (!this.over) this.goals();
    for (const [i, p] of this.hung.entries()) {
      if (this.bells.has(i)) continue;
      if (Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z) < 9) {
        this.bells.add(i);
        this.news.push({ type: "bell", index: i });
      }
    }
  }

  private clap() {
    const b = this.bird;
    this.clapped = TUNE.clap;
    this.news.push({ type: "clap", at: { x: b.x, y: b.y, z: b.z } });
    const fx = Math.sin(b.yaw);
    const fz = -Math.cos(b.yaw);
    for (const c of [...this.clouds]) {
      if (c.held || c.swallowed) continue;
      const dx = c.x - b.x;
      const dy = c.y - b.y;
      const dz = c.z - b.z;
      const l = Math.hypot(dx, dy, dz) || 1;
      const gap = l - c.r;
      if (gap > TUNE.clapReach) continue;
      if (gap < -c.r * 0.35 && c.water >= 4 && this.clouds.length < 14) {
        this.split(c);
        continue;
      }
      // Loudest in front of her.
      const front = (dx * fx + dz * fz) / l;
      const k = (1 - Math.max(0, gap) / TUNE.clapReach) ** 0.6 * (0.6 + 0.4 * front);
      const heavy = c.kind === "thunder" ? 0.42 : 1 / (0.5 + TEMPERS[c.kind].heavy * 0.5);
      const v = TUNE.clapPush * Math.max(0.15, k) * heavy;
      c.vx += (dx / l) * v;
      c.vz += (dz / l) * v;
      c.runX = (dx / l) * TEMPERS[c.kind].speed;
      c.runZ = (dz / l) * TEMPERS[c.kind].speed;
      c.vy += (dy / l) * v * 0.6;
      c.fear = 1;
      if (c.kind === "thunder") c.charge += 0.55 * (0.5 + 0.5 * k);
    }
    for (const r of this.ships) {
      if (r.mood !== "hunt" && r.mood !== "aim") continue;
      if (Math.hypot(r.x - b.x, r.y - b.y, r.z - b.z) < 52) {
        r.mood = "spin";
        r.timer = 3;
        r.whirl = 0.8;
      }
    }
  }

  private split(c: Cloud) {
    const half = c.water / 2;
    const b = this.bird;
    const sx = Math.cos(b.yaw);
    const sz = Math.sin(b.yaw);
    c.water = half;
    c.fear = 1;
    c.press = -2;
    if (c.kind === "grey" && half < 5) c.kind = "fleece";
    const n = this.add(c.kind, c.x + sx * 4, c.z + sz * 4, half);
    n.y = n.py = c.y;
    n.cold = c.cold;
    n.fear = 1;
    n.press = -2;
    n.vx = c.vx + sx * 17;
    n.vz = c.vz + sz * 17;
    c.vx -= sx * 17;
    c.vz -= sz * 17;
    this.news.push({ type: "split", cloud: n.id, from: c.id });
  }

  private flock(dt: number) {
    const b = this.bird;
    const leader = this.clouds.find((c) => c.leads && !c.swallowed) ?? null;
    let hush = 0;
    const fx = Math.sin(b.yaw);
    const fz = -Math.cos(b.yaw);
    const isDry = (l: string) => this.dry.has(l as LakeName);
    for (const c of this.clouds) {
      graze(c, this.clouds, leader, b, this.air, this.valley, isDry, dt);
      if (c.held || c.swallowed) continue;
      const dx = c.x - b.x;
      const dz = c.z - b.z;
      const d = Math.hypot(dx, c.y - b.y, dz);
      const s = feels(c, b);
      if ((dx * fx + dz * fz) / (d || 1) > 0.35) hush = Math.max(hush, smooth(0.02, 0.5, s));
      if (s > 0.55 && !this.flinched.has(c.id)) {
        this.flinched.add(c.id);
        this.news.push({ type: "flinch", cloud: c.id, kind: c.kind });
      } else if (s < 0.1) this.flinched.delete(c.id);

      // Through the body of it: the water lets go.
      const within = d < c.r * 0.92;
      if (within && !this.inside.has(c.id)) {
        this.inside.add(c.id);
        this.news.push({ type: "enter", cloud: c.id, kind: c.kind });
        if (c.kind === "thunder" && c.charge > 0.25 && b.dazed <= 0) this.strike(c, "bird");
        if (c.water > 0.2) {
          c.pour = TUNE.pass;
          this.news.push({ type: "pour", cloud: c.id });
        }
      } else if (!within && d > c.r * 1.15) this.inside.delete(c.id);

      if (c.snag > 0.55 && !this.snagged.has(c.id)) {
        this.snagged.add(c.id);
        this.news.push({ type: "snag", cloud: c.id });
      } else if (c.snag < 0.15) this.snagged.delete(c.id);

      let falls = 0;
      if (c.pour > 0) {
        c.pour -= dt;
        falls += TUNE.pour;
      }
      if (c.snag > 0.2) falls += TUNE.snag * c.snag;
      const g = this.target;
      if (g?.kind === "rain" && flat(c, g.at) < g.r && c.fear < 0.75 && this.suits(c, g))
        falls += TUNE.settle;
      if (this.over === "won" && c.water > 0.6) falls += 0.12;
      if (falls > 0) this.rain(c, Math.min(c.water, falls * dt));
      if (c.kind === "thunder") {
        // Masts draw thunder, a little.
        for (const r of this.rods) {
          const d = flat(r, c);
          if (r.lit || d > 130 || d < 4) continue;
          const k = (9 * dt * (1 - d / 130)) / d;
          c.vx += (r.x - c.x) * k;
          c.vz += (r.z - c.z) * k;
        }
        if (c.charge >= 1) this.strike(c, null);
      }
    }
    this.hush += (hush - this.hush) * Math.min(1, dt * 5);

    // Pressed together, two become one.
    for (const c of this.clouds) {
      if (c.press < TUNE.merge || c.held || c.swallowed) continue;
      let o: Cloud | null = null;
      let near = 1e9;
      for (const q of this.clouds) {
        if (q === c || q.held || q.swallowed) continue;
        const d = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z);
        if (d < (q.r + c.r) * 0.85 && d < near) {
          near = d;
          o = q;
        }
      }
      if (!o || o.water + c.water > FULLEST) continue;
      const [a, z] = o.water > c.water ? [o, c] : [c, o];
      const all = a.water + z.water;
      a.vx = (a.vx * a.water + z.vx * z.water) / all;
      a.vz = (a.vz * a.water + z.vz * z.water) / all;
      a.cold = (a.cold * a.water + z.cold * z.water) / all;
      a.water = all;
      a.leads ||= z.leads;
      a.press = -1.5;
      if (a.kind === "thunder" || z.kind === "thunder") a.kind = "thunder";
      else if (all > 6.5) a.kind = "grey";
      else a.kind = all > 1.8 ? "fleece" : "lamb";
      this.clouds.splice(this.clouds.indexOf(z), 1);
      this.news.push({ type: "merge", cloud: z.id, into: a.id });
      break;
    }

    for (let i = this.clouds.length - 1; i >= 0; i--) {
      const c = this.clouds[i];
      if (c.swallowed) c.swallowed = Math.min(1, c.swallowed + dt / 2.4);
      if (c.water > 0.06) continue;
      this.clouds.splice(i, 1);
      if (this.useful(c)) this.news.push({ type: "dry", cloud: c.id });
      else {
        this.lost++;
        this.news.push({ type: "dry", cloud: c.id });
      }
      this.heir();
    }
  }

  /** A cloud that gave its last water where it was wanted isn't a loss. */
  private useful(c: Cloud): boolean {
    if (this.over) return true;
    const g = this.target;
    if (g?.kind === "rain") return flat(c, g.at) < g.r + 60;
    if (g?.kind === "fires") return this.fires.some((f) => flat(f, c) < 120);
    if (g?.kind === "hunger" && this.hunger) return flat(c, this.hunger) < 150;
    return false;
  }

  /** If the leader is gone, the biggest takes over. */
  private heir() {
    if (this.clouds.some((c) => c.leads)) return;
    let best: Cloud | null = null;
    for (const c of this.clouds) if (!best || c.water > best.water) best = c;
    if (best) best.leads = true;
  }

  private suits(c: Cloud, g: Goal): boolean {
    return g.kind !== "rain" || !g.snow || c.cold > 0.5;
  }

  private rain(c: Cloud, amount: number) {
    c.water -= amount;
    this.rained += amount;
    const wide = c.r + 8;
    this.wet(c, wide, (amount * 40) / wide);
    const g = this.target;
    if (g?.kind === "rain" && flat(c, g.at) < g.r + c.r * 0.6 && this.suits(c, g)) {
      this.got += amount;
      this.given += amount;
    }
    for (const [i, f] of this.fires.entries()) {
      if (f.heat <= 0 || flat(f, c) > wide + 26) continue;
      f.heat -= (amount / TUNE.pour) * FIRE.quench;
      this.given += amount * 0.5;
      if (f.heat <= 0) {
        f.heat = 0;
        this.news.push({ type: "fire", what: "out", index: i });
      }
    }
    const h = this.hunger;
    if (h && h.mood !== "gone" && h.mood !== "sleep" && flat(h, c) < maw(h) + wide) {
      h.power -= amount * HUNGER.soak;
      this.given += amount;
    }
  }

  /** Turn the ground greener round a spot. */
  wet(at: Spot, r: number, by: number) {
    const i0 = Math.max(0, Math.floor((at.x - r) / GCELL));
    const i1 = Math.min(GCOLS - 1, Math.floor((at.x + r) / GCELL));
    const j0 = Math.max(0, Math.floor((at.z - r) / GCELL));
    const j1 = Math.min(GROWS - 1, Math.floor((at.z + r) / GCELL));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const d = Math.hypot((i + 0.5) * GCELL - at.x, (j + 0.5) * GCELL - at.z);
        if (d > r) continue;
        const k = j * GCOLS + i;
        this.green[k] = Math.min(1, this.green[k] + by * (1 - (d / r) ** 2 * 0.7));
      }
  }

  private strike(c: Cloud, who: "bird" | null) {
    const b = this.bird;
    const from = { x: c.x, y: c.y - c.r * 0.4, z: c.z };
    c.charge = 0;
    let to: Point = { x: c.x, y: this.floor(c.x, c.z), z: c.z };
    let hit: "rod" | "ship" | "bird" | "ground" = "ground";
    if (who === "bird") {
      to = { x: b.x, y: b.y, z: b.z };
      hit = "bird";
    } else {
      let near = 125;
      for (const [i, r] of this.rods.entries()) {
        const d = flat(r, c) - c.r * 0.5;
        if (r.lit || d > near) continue;
        near = d;
        to = { x: r.x, y: r.y, z: r.z };
        hit = "rod";
        this.pick = i;
      }
      if (hit === "ground")
        for (const r of this.ships) {
          if (r.mood === "gone" || Math.hypot(r.x - c.x, r.y - c.y, r.z - c.z) > 130) continue;
          to = { x: r.x, y: r.y, z: r.z };
          hit = "ship";
          for (const q of this.clouds) if (q.held === r.id) q.held = 0;
          r.mood = "flee";
          r.whirl = 1;
        }
      if (hit === "ground" && Math.hypot(b.x - c.x, b.y - c.y, b.z - c.z) < c.r + 16) {
        to = { x: b.x, y: b.y, z: b.z };
        hit = "bird";
      }
    }
    if (hit === "bird") {
      b.dazed = 1;
      b.speed = Math.max(12, b.speed * 0.6);
    }
    if (hit === "rod") {
      this.rods[this.pick].lit = true;
      this.news.push({ type: "rod", index: this.pick });
    }
    this.news.push({ type: "bolt", from, to, hit });
    for (const o of this.clouds)
      if (o !== c && !o.held && flat(o, c) < 120) o.fear = Math.max(o.fear, 0.8);
    // Lightning starts a fire in nothing here: the ground under it just steams.
    this.wet(to, 14, 0.1);
  }
  private pick = 0;

  private fire(dt: number) {
    const was = this.fires.map((f) => f.heat > 0);
    burn(this.fires, dt, this.mercy);
    // Fire is warm, and clouds can't keep away from warmth.
    this.air.warm = [
      ...(this.plan.warm ?? []),
      ...this.fires
        .filter((f) => f.heat > 0.2)
        .map((f) => ({ x: f.x, z: f.z, r: 27, up: 0, top: 0 })),
    ];
    for (const [i, f] of this.fires.entries())
      if (f.heat > 0 && !was[i]) this.news.push({ type: "fire", what: "catch", index: i });
  }

  /** How much of the wood is gone, 0 to 1. */
  get scorched(): number {
    let s = 0;
    for (const f of this.fires) s += f.burnt >= 1 ? 1 : 0;
    return this.fires.length ? s / this.fires.length : 0;
  }

  private foes(dt: number) {
    for (const r of this.ships) {
      const what = rustle(r, this.over ? [] : this.clouds, this.bird, this.valley, dt);
      if (what === "stolen") {
        const i = this.clouds.findIndex((c) => c.held === r.id);
        if (i >= 0) this.clouds.splice(i, 1);
        this.lost++;
        r.mood = "hunt";
        r.timer = 5;
        this.heir();
      }
      if (what) this.news.push({ type: "ship", what, ship: r.id });
    }
    const h = this.hunger;
    if (h && this.plan.hunger) {
      const what = hunger(h, this.clouds, this.valley, this.plan.hunger, dt);
      for (const c of h.belly) {
        c.px = c.x;
        c.py = c.y;
        c.pz = c.z;
        c.x += (h.x - c.x) * Math.min(1, dt * 3);
        c.z += (h.z - c.z) * Math.min(1, dt * 3);
        c.y += (this.valley.ground(h.x, h.z) + 60 - c.y) * Math.min(1, dt * 1.5);
        c.water = Math.max(0.4, c.water - dt * 0.03);
      }
      if (what === "cough" || what === "beaten") {
        const n = what === "beaten" ? h.belly.length : Math.min(2, h.belly.length);
        for (let i = 0; i < n; i++) {
          const c = h.belly.pop() as Cloud;
          const a = this.roll() * Math.PI * 2;
          c.swallowed = 0;
          c.fear = 1;
          c.vx = Math.cos(a) * 34;
          c.vz = Math.sin(a) * 34;
          c.vy = 9;
          c.x += Math.cos(a) * maw(h) * 1.3;
          c.z += Math.sin(a) * maw(h) * 1.3;
        }
      }
      if (what) this.news.push({ type: "wind", what });
    }
    const d = this.dust;
    if (d && !this.over) {
      if (d.wait > 0) d.wait -= dt;
      else if (d.z < d.until) d.z += d.speed * dt;
      for (const c of this.clouds) {
        const deep = d.z - c.z;
        const inIt = deep > 0 && d.z < d.until ? smooth(0, 60, deep) : 0;
        c.dust = clamp(c.dust + (inIt > 0 ? inIt * 0.5 : -0.12) * dt, 0, 1);
        c.water -= inIt * 0.3 * dt;
      }
    }
  }

  private wakes(dt: number) {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      const r0 = w.r;
      w.r += dt * 62;
      const i0 = Math.max(0, Math.floor((w.x - w.r) / GCELL));
      const i1 = Math.min(GCOLS - 1, Math.floor((w.x + w.r) / GCELL));
      const j0 = Math.max(0, Math.floor((w.z - w.r) / GCELL));
      const j1 = Math.min(GROWS - 1, Math.floor((w.z + w.r) / GCELL));
      for (let j = j0; j <= j1; j++)
        for (let q = i0; q <= i1; q++) {
          const d = Math.hypot((q + 0.5) * GCELL - w.x, (j + 0.5) * GCELL - w.z);
          if (d > w.r || d < r0 - 130) continue;
          const k = j * GCOLS + q;
          const most = smooth(w.most, w.most * 0.72, d);
          if (this.green[k] < most) this.green[k] = Math.min(most, this.green[k] + dt * 0.9);
        }
      if (w.r > w.most + 130) this.waves.splice(i, 1);
    }
    if (this.river < this.riverTo) this.river = Math.min(this.riverTo, this.river + dt * 75);
  }

  private goals() {
    const g = this.target;
    if (!g) return;
    let done = false;
    if (g.kind === "rain") done = this.got >= g.need;
    else if (g.kind === "gather") {
      this.got = 0;
      // The valley runs south: a cloud already past the spot has been there.
      for (const c of this.clouds)
        if (!c.held && !c.swallowed && (flat(c, g.at) < g.r || c.z > g.at.z + g.r * 0.4))
          this.got++;
      done = this.got >= Math.min(g.count, Math.max(1, this.clouds.length));
    } else if (g.kind === "strike") {
      this.got = this.rods.filter((r) => r.lit).length;
      done = this.got === this.rods.length;
    } else if (g.kind === "fires") {
      this.got = this.fires.filter((f) => f.heat <= 0).length;
      done = this.fires.every((f) => f.heat <= 0);
      if (this.scorched >= 0.6) {
        this.over = "lost";
        this.news.push({ type: "lost", why: "burnt" });
        return;
      }
    } else if (g.kind === "hunger") {
      this.got = this.hunger ? 1 - this.hunger.power : 1;
      done = this.hunger?.mood === "gone";
    }
    if (done) {
      this.news.push({ type: "goal", index: this.goal });
      for (const w of g.wakes ?? []) this.waves.push({ x: w.x, z: w.z, r: 0, most: w.r });
      if (g.river) this.riverTo = Math.max(this.riverTo, g.river);
      for (const l of g.fills ?? []) this.dry.delete(l);
      for (const c of g.joins ?? []) this.add(c.kind, c.x, c.z, c.water, false, c.up);
      this.goal++;
      this.got = 0;
      if (this.goal >= this.plan.goals.length) {
        this.over = "won";
        for (const c of this.clouds) c.held = 0;
        for (const r of this.ships) if (r.mood !== "gone") r.mood = "flee";
        this.news.push({ type: "won" });
      }
      return;
    }

    // Never stuck: when there isn't enough water left, more clouds drift in.
    if (this.time < this.strays) return;
    let have = 0;
    let need = 0;
    if (g.kind === "rain") {
      need = g.need - this.got;
      for (const c of this.clouds) have += c.water;
    } else if (g.kind === "gather") {
      need = 1;
      have = this.clouds.length * 2;
    } else if (g.kind === "strike") {
      need = 1;
      for (const c of this.clouds) if (c.kind === "thunder") have += c.water;
    } else if (g.kind === "fires") {
      need = Math.min(3, this.fires.filter((f) => f.heat > 0).length);
      for (const c of this.clouds) have += c.water;
    } else {
      need = 3;
      for (const c of this.clouds) if (!c.swallowed) have += c.water;
    }
    if (have >= need * 1.12 && this.clouds.length) return;
    this.strays = this.time + 14;
    // They come in where they are wanted.
    const at = "at" in g ? g.at : null;
    const s = at && flat(at, this.plan.strays) > 450 ? at : this.plan.strays;
    const thunder = g.kind === "strike";
    const n = clamp(Math.ceil((need * 1.25 - have) / 3), 1, 3);
    for (let i = 0; i < n; i++) {
      const c = this.add(
        thunder ? "thunder" : "fleece",
        s.x + (this.roll() - 0.5) * 70,
        s.z + (this.roll() - 0.5) * 70,
        thunder ? 5 : 3.4,
      );
      if (g.kind === "rain" && g.snow) c.cold = 0.3;
    }
    this.heir();
    this.news.push({ type: "strays", count: n });
  }
}
