/**
 * Simulated players. They fly through the same `step(input)` as everyone else
 * and see only what the picture shows, so when they finish a flight, it can be
 * finished. The clumsy one is late, shaky and easily distracted.
 */
import { type Input, WINGS } from "./bird";
import type { Cloud } from "./cloud";
import { maw } from "./foes";
import type { Game } from "./game";
import { clamp, dice, flat, type Point, type Spot, turnOf } from "./maths";

export interface Skill {
  /** Steps between seeing and doing. */
  late: number;
  /** Steps between one decision and the next. */
  ponder: number;
  /** How far off the thumb is, and how far off the aim is in metres. */
  shake: number;
  blur: number;
  /** Knows to lift clouds from below, and to go round rather than through them. */
  craft: number;
}

export const SKILLS = {
  clumsy: { late: 24, ponder: 60, shake: 0.32, blur: 16, craft: 0.45 },
  average: { late: 14, ponder: 28, shake: 0.16, blur: 7, craft: 0.8 },
  expert: { late: 6, ponder: 8, shake: 0.04, blur: 2, craft: 1 },
} satisfies Record<string, Skill>;

const IDLE: Input = { x: 0, y: 0, beat: false, clap: false };

export class Pilot {
  /** Where she's heading, for watching. */
  aim: Point = { x: 0, y: 0, z: 0 };
  doing = "";
  private hurry = false;
  private clap = false;
  private next = 0;
  private steps = 0;
  private queue: Input[] = [];
  private roll: () => number;
  private wobble = { x: 0, y: 0 };
  private side = 1;
  private aside = 0;
  private knows = true;
  private under = false;

  constructor(
    readonly skill: Skill,
    seed = 1,
  ) {
    this.roll = dice(seed * 7919 + 13);
  }

  input(g: Game): Input {
    this.steps++;
    if (this.steps >= this.next) {
      this.next = this.steps + this.skill.ponder * (0.6 + this.roll() * 0.8);
      this.knows = this.roll() < this.skill.craft;
      this.clap = false;
      this.think(g);
      const q = this.skill.blur;
      this.aim.x += (this.roll() - 0.5) * 2 * q;
      this.aim.y += (this.roll() - 0.5) * q;
      this.aim.z += (this.roll() - 0.5) * 2 * q;
      this.wobble.x = (this.roll() - 0.5) * 2 * this.skill.shake;
      this.wobble.y = (this.roll() - 0.5) * 2 * this.skill.shake;
    }
    const b = g.bird;
    const dx = this.aim.x - b.x;
    const dz = this.aim.z - b.z;
    const d = Math.hypot(dx, dz);
    const off = turnOf(Math.atan2(dx, -dz) - b.yaw);
    // Look where you're going.
    const on = Math.min(1, 110 / Math.max(1, d));
    const crest = g.valley.crest(b, { x: b.x + dx * on, z: b.z + dz * on }, 16);
    const y = Math.max(this.aim.y, crest + (this.under ? 6 : 13));
    const rise = Math.atan2(y - b.y, Math.max(12, Math.min(d, 90)));
    const want: Input = {
      x: clamp(off * 2 + this.wobble.x, -1, 1),
      y: clamp((rise / (rise > 0 ? WINGS.climb : WINGS.dive)) * 1.3 + this.wobble.y, -1, 1),
      beat: this.hurry && Math.abs(off) < 1.2,
      clap: this.clap,
    };
    this.queue.push(want);
    return this.queue.length > this.skill.late ? (this.queue.shift() as Input) : IDLE;
  }

  private go(x: number, y: number, z: number, hurry: boolean, doing: string, under = false) {
    this.aim = { x, y, z };
    this.under = under;
    this.hurry = hurry;
    this.doing = doing;
  }

  private think(g: Game) {
    const goal = g.target;
    const free = g.clouds.filter((c) => !c.held && !c.swallowed);
    // A rope to cut comes before anything.
    for (const r of g.ships) {
      if (r.mood !== "tow") continue;
      const c = g.clouds.find((q) => q.held === r.id);
      if (!c) continue;
      const mx = (r.x + c.x) / 2;
      const my = (r.y + c.y) / 2 + 2;
      const mz = (r.z + c.z) / 2;
      // Meet the middle of the rope where it will be.
      const t = clamp(Math.hypot(mx - g.bird.x, mz - g.bird.z) / Math.max(20, g.bird.speed), 0, 6);
      this.go(mx + (r.x - r.px) * 60 * t, my, mz + (r.z - r.pz) * 60 * t, true, "cut");
      return;
    }
    if (!goal || !free.length) {
      const h =
        goal?.kind === "rain" || goal?.kind === "gather" ? goal.at : (free[0] ?? g.plan.strays);
      this.circle(g, h);
      return;
    }
    if (goal.kind === "gather") this.drive(g, free, goal.at, goal.r * 0.5);
    else if (goal.kind === "rain") this.water(g, free, goal.at, goal.r, goal.snow ?? false);
    else if (goal.kind === "fires") this.douse(g, free);
    else if (goal.kind === "strike") this.goad(g, free);
    else this.bait(g, free);
  }

  private circle(g: Game, at: Spot) {
    const a = this.steps / 220;
    const y = g.floor(at.x, at.z) + 55;
    this.go(at.x + Math.cos(a) * 90, y, at.z + Math.sin(a) * 90, false, "wait");
  }

  private water(g: Game, free: Cloud[], at: Spot, r: number, snow: boolean) {
    const ready = free.filter((c) => flat(c, at) < r * 0.85 && (!snow || c.cold > 0.55));
    let best: Cloud | null = null;
    let near = 1e9;
    for (const c of ready) {
      if (c.pour > 0.5) continue;
      const d = flat(c, g.bird) - c.water * 3;
      if (c.water > 0.5 && d < near && flat(c, g.bird) > c.r) {
        near = d;
        best = c;
      }
    }
    const need = g.need - g.got;
    const there = ready.reduce((s, c) => s + c.water, 0);
    if (best && (there > need * 0.8 || ready.length >= Math.min(3, free.length))) {
      this.through(best);
      return;
    }
    const rest = free.filter((c) => !ready.includes(c));
    if (!rest.length) {
      if (best) this.through(best);
      else this.circle(g, at);
      return;
    }
    // Warm air is the way up when the place is far above them.
    const high = g.valley.ground(at.x, at.z);
    const w = g.air.warm[0];
    if (w && snow && rest[0].y < high + 25) {
      const low = rest.filter((c) => c.y < high + 25);
      this.drive(g, low, w, 20);
      return;
    }
    this.drive(g, rest, at, r * 0.4);
  }

  private through(c: Cloud) {
    this.go(c.x + c.vx * 0.6, c.y + c.vy * 0.4, c.z + c.vz * 0.6, true, "through");
  }

  /** Bring a group to a place, like a dog: fetch the straggler, then push from behind. */
  private drive(g: Game, group: Cloud[], to: Spot, ok: number) {
    let sx = 0;
    let sz = 0;
    let w = 0;
    for (const c of group) {
      const k = c.leads ? 2.5 : 1;
      sx += c.x * k;
      sz += c.z * k;
      w += k;
    }
    const mid = { x: sx / w, z: sz / w };
    let far = group[0];
    let most = -1;
    for (const c of group) {
      const d = flat(c, mid);
      if (d > most) {
        most = d;
        far = c;
      }
    }
    const room = 34 + group.length * 13;
    const strayed = most > room && group.length > 1;
    const target = strayed ? mid : to;
    // The one furthest back is the one to push.
    let c = far;
    if (!strayed) {
      let back = -1e9;
      for (const q of group) {
        const d = flat(q, to);
        if (d > back) {
          back = d;
          c = q;
        }
      }
      if (back < ok) {
        this.circle(g, to);
        return;
      }
    }
    this.push(g, c, target, strayed ? "fetch" : "drive");
  }

  private push(g: Game, c: Cloud, to: Spot, doing: string) {
    const b = g.bird;
    let ax = c.x - to.x;
    let az = c.z - to.z;
    const l = Math.hypot(ax, az) || 1;
    ax /= l;
    az /= l;
    const bx = b.x - c.x;
    const bz = b.z - c.z;
    const behind = bx * ax + bz * az;
    const across = -bx * az + bz * ax;
    const gap = Math.hypot(bx, bz) - c.r;
    // Anything ahead it would catch on? Then get under it.
    const on = Math.min(l, 190);
    const crest = g.valley.crest(c, { x: c.x - ax * on, z: c.z - az * on });
    const low = this.knows && c.y < crest + c.r + 16;
    const y = low ? Math.max(c.y - c.r - 6, g.floor(b.x, b.z) + 6) : c.y + 1;
    if (behind > c.r * 0.6 && Math.abs(across) < behind * 1.1 + 10) {
      if (gap < 7 && this.aside <= 0) {
        this.side = this.roll() < 0.5 ? -1 : 1;
        this.aside = Math.ceil(45 / this.skill.ponder) + 1;
      }
      if (this.aside > 0) {
        this.aside--;
        this.go(
          b.x + (-az * this.side * 0.9 + ax * 0.5) * 50,
          y + 4,
          b.z + (ax * this.side * 0.9 + az * 0.5) * 50,
          false,
          "weave",
        );
        return;
      }
      this.go(c.x - ax * 6, y, c.z - az * 6, gap > 100, doing, low);
      return;
    }
    // Round the outside, over the top so as not to drive it the wrong way.
    const s = across > 0 ? 1 : -1;
    const wide = this.knows ? c.r + 52 : c.r + 26;
    const past = behind < 0 ? 0 : 1;
    this.go(
      c.x + ax * (c.r + 45) * (past ? 1 : 0.2) + -az * s * wide * (past ? 0.35 : 1),
      c.y + (this.knows ? 34 : 8),
      c.z + az * (c.r + 45) * (past ? 1 : 0.2) + ax * s * wide * (past ? 0.35 : 1),
      true,
      "round",
    );
  }

  private douse(g: Game, free: Cloud[]) {
    const lit = g.fires.filter((f) => f.heat > 0);
    let best: { c: Cloud; f: Spot; d: number } | null = null;
    for (const c of free) {
      if (c.water < 0.7) continue;
      for (const f of lit) {
        const d = flat(c, f) + flat(c, g.bird) * 0.35;
        if (!best || d < best.d) best = { c, f, d };
      }
    }
    if (!best) {
      this.drive(g, free, g.plan.strays, 60);
      return;
    }
    // Bring them all over first, then work one at a time.
    const full = free.filter((c) => c.water >= 0.7);
    if (full.filter((c) => lit.some((f) => flat(c, f) < 130)).length < Math.min(3, full.length)) {
      let to = lit[0];
      for (const f of lit) if (flat(f, full[0]) < flat(to, full[0])) to = f;
      if (to) {
        this.drive(g, full, to, 40);
        return;
      }
    }
    if (flat(best.c, best.f) < best.c.r + 14) {
      if (best.c.pour > 0.4) this.push(g, best.c, best.f, "hold");
      else this.through(best.c);
    } else this.push(g, best.c, best.f, "carry");
  }

  private goad(g: Game, free: Cloud[]) {
    const left = g.rods.filter((r) => !r.lit);
    let best: { c: Cloud; r: Spot; d: number } | null = null;
    for (const c of free) {
      if (c.kind !== "thunder") continue;
      for (const r of left) {
        const d = flat(c, r) + flat(c, g.bird) * 0.2;
        if (!best || d < best.d) best = { c, r, d };
      }
    }
    if (!best) {
      this.circle(g, g.plan.strays);
      return;
    }
    const { c, r } = best;
    if (flat(c, r) < 95) {
      // Close, but not so close that it bites.
      const gap = Math.hypot(c.x - g.bird.x, c.y - g.bird.y, c.z - g.bird.z) - c.r;
      this.push(g, c, r, "goad");
      if (gap < 60 && gap > 6) this.clap = true;
    } else this.push(g, c, r, "to mast");
  }

  private bait(g: Game, free: Cloud[]) {
    const h = g.hunger;
    if (!h) return;
    if (h.mood === "sleep") {
      this.circle(g, free[0]);
      return;
    }
    let best = free[0];
    for (const c of free) if (c.water > 0.7 && flat(c, h) < flat(best, h)) best = c;
    const d = flat(best, h);
    if (d < maw(h) + best.r + 12 && best.pour < 0.4) this.through(best);
    else if (d < maw(h) * 2.2 && best.pour < 0.4 && this.knows) this.through(best);
    else this.push(g, best, h, "bait");
  }
}
