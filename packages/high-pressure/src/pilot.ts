/**
 * Simulated players. A pilot sees the place, decides what to do next and works
 * the same stick, look and buttons you do, with hands as slow and as shaky as
 * its `Hands` say. The tests need them to finish every place.
 */
import { FUELS, type Spot } from "./fire";
import type { Folk } from "./folk";
import { DT, eyeOf, type Game, type Input, idle } from "./game";
import { Nav } from "./nav";
import { clamp, dist, flat, Rng, turnTo, type Vec, vec } from "./vec";

export interface Hands {
  name: string;
  /** Seconds before a change of mind reaches the thumbs. */
  react: number;
  /** Radians a second the view can be swung. */
  turn: number;
  /** Radians of shake in the aim. */
  shake: number;
  /** Error on the stick, 0 to 1. */
  sloppy: number;
  /** Seconds to slide a thumb from one button to the other. */
  swap: number;
  /** Chance a second of doing something daft for a while. */
  daft: number;
  /** Fetches people first, or puts out whatever is nearest. */
  wise: number;
}

export const HANDS: Record<"clumsy" | "fair" | "sharp", Hands> = {
  clumsy: {
    name: "clumsy",
    react: 0.4,
    turn: 2.2,
    shake: 0.13,
    sloppy: 0.4,
    swap: 0.35,
    daft: 0.12,
    wise: 0.2,
  },
  fair: {
    name: "fair",
    react: 0.24,
    turn: 3.6,
    shake: 0.06,
    sloppy: 0.18,
    swap: 0.18,
    daft: 0.03,
    wise: 0.6,
  },
  sharp: {
    name: "sharp",
    react: 0.1,
    turn: 6,
    shake: 0.02,
    sloppy: 0.05,
    swap: 0.08,
    daft: 0,
    wise: 0.5,
  },
};

/** How the thumbs reach the game. See controls.ts for the real ones. */
export type Scheme = "grips" | "onejet";

type Job =
  | { do: "fetch"; folk: Folk }
  | { do: "bring" }
  | { do: "douse"; spot: Spot }
  | { do: "thing"; at: Vec; near: number }
  | { do: "wheel"; at: Vec }
  | { do: "shove" }
  | { do: "none" };

export class Pilot {
  private nav: Nav;
  private rng: Rng;
  private path: Vec[] = [];
  private job: Job = { do: "none" };
  private think = 0;
  private yaw = 0;
  private pitch = 0;
  private wantYaw = 0;
  private wantPitch = 0;
  private stick = { x: 0, y: 0 };
  private fly = false;
  private spray = false;
  private grip: "fly" | "spray" | "none" = "none";
  private moving = 0;
  private stuck = 0;
  private lastAt = vec();
  private daft = 0;
  private queue: { t: number; fly: boolean; spray: boolean; x: number; z: number }[] = [];
  private fell = 0;
  private trying = { id: -1, t: 0, flame: 0 };
  private rest = false;
  /** Shaking loose: seconds left, and which way. */
  private jig = 0;
  private jigA = 0;
  private blind = 0;
  private floors = 0;
  private chase = { id: -1, since: 0 };
  private skipFor = new Map<number, number>();
  private toss = false;
  /** For the tuning report. */
  log = { flying: 0, spraying: 0, jobs: 0, stuck: 0 };
  out: Input = idle();

  constructor(
    private g: Game,
    private hands: Hands = HANDS.fair,
    private scheme: Scheme = "grips",
    seed = 1,
  ) {
    this.nav = new Nav(g);
    this.rng = new Rng(seed * 7919 + 13);
    this.yaw = this.wantYaw = g.look.yaw;
  }

  get doing() {
    return this.job;
  }
  get way() {
    return this.path;
  }

  private worst(): Folk | null {
    let best: Folk | null = null;
    let score = 1e9;
    for (const f of this.g.folk) {
      if (f.out || f.state === "held" || f.state === "thrown" || f.state === "dash") continue;
      if (f.def.secret) continue;
      if ((this.skipFor.get(f.id) ?? 0) > this.g.time) continue;
      const s = dist(f.p, this.g.p) * 0.6 + f.nerve * 40;
      if (s < score) {
        score = s;
        best = f;
      }
    }
    return best;
  }

  private nearestFire(at: Vec, within = 1e9): Spot | null {
    let best: Spot | null = null;
    let score = within;
    for (const s of this.g.fire.spots) {
      const live =
        s.flame > 0 || (s.burnt && s.left > 0 && s.heat > 0.42 && s.wet < 0.35 && s.foam < 0.2);
      if (!live) continue;
      if ((this.skipFor.get(1000 + s.id) ?? 0) > this.g.time) continue;
      const d = dist(s.p, at) * (s.p.y > at.y + 3 || s.p.y < at.y - 3 ? 1.5 : 1) - s.flame * 1.5;
      if (d < score) {
        score = d;
        best = s;
      }
    }
    return best;
  }

  private choose() {
    const g = this.g;
    this.log.jobs++;
    if (g.place.finale) {
      this.carryLight(g.place.finale);
      return;
    }
    if (g.held.length > 0) {
      const more =
        g.held.every((h) => h.def.kind === "cat") && g.held.length < 4
          ? g.folk.find((f) => f.def.kind === "cat" && f.state === "wait" && dist(f.p, g.p) < 9)
          : undefined;
      this.job = more ? { do: "fetch", folk: more } : { do: "bring" };
      this.route(more ? more.p : g.crew.p, more ? 0.9 : 2.1);
      return;
    }
    const oil = g.fire.spots.some((s) => s.fuel === "oil" && s.flame > 0);
    if (oil && g.foam < 4) {
      const f = g.foams.find((q) => !q.taken);
      if (f) {
        this.job = { do: "thing", at: f.p, near: 1.2 };
        this.route(f.p, 1);
        return;
      }
    }
    for (const w of g.wheels)
      if (!w.done && w.def.job.do === "door") {
        this.job = { do: "wheel", at: w.def.at };
        this.stand(w.def.at, 6);
        if (this.path.length > 0) return;
      }
    const who = this.worst();
    const fire = this.nearestFire(g.p);
    const first =
      who &&
      (!fire || who.nerve < 0.55 || this.rng.next() < this.hands.wise || dist(who.p, g.p) < 5);
    if (who && first) {
      if (who.def.wants === "bread" && !who.content && g.bread === "none") {
        const loaf = g.loose.find((l) => l.name === "bread");
        if (loaf) {
          this.job = { do: "thing", at: loaf.p, near: 1 };
          this.route(loaf.p, 0.9);
          if (this.path.length > 0) return;
        }
      } else if (who.def.wants === "piano" && !who.content) {
        this.job = { do: "shove" };
        this.behindPiano();
        if (this.path.length > 0) return;
      } else {
        this.job = { do: "fetch", folk: who };
        this.route(who.p, 0.8);
        if (this.path.length > 0) return;
        this.skipFor.set(who.id, g.time + 6);
      }
    }
    if (fire) {
      // Round and round after the same one: leave it for now.
      const c = this.chase;
      if (c.id !== fire.id) {
        c.id = fire.id;
        c.since = g.time;
      } else if (g.time - c.since > 7) {
        this.skipFor.set(1000 + fire.id, g.time + 6);
        c.id = -1;
      }
      this.job = { do: "douse", spot: fire };
      if (this.sees(fire.p, fire.n)) {
        this.path = [];
        this.blind = 0;
        return;
      }
      this.stand(fire.p, 6.5, fire.n);
      if (this.path.length === 0) this.skipFor.set(1000 + fire.id, g.time + 9);
      return;
    }
    this.job = { do: "none" };
    this.path = [];
  }

  /** The last call: from one brazier to the next, and up. */
  private carryLight(end: NonNullable<Game["place"]["finale"]>) {
    const g = this.g;
    const f = g.folk.find((q) => q.def.kind === "spark");
    if (!f) return;
    if (f.state !== "held") {
      this.job = { do: "fetch", folk: f };
      this.route(f.p, 0.7);
      return;
    }
    const last = g.lastWarm;
    const here = end.warmth[last];
    const warm = g.warmth > 0.93 || (dist(here, g.p) > 3.4 && g.warmth > 0.25);
    const to = warm ? (last + 1 < end.warmth.length ? end.warmth[last + 1] : end.lamp) : here;
    this.job = { do: "thing", at: to, near: 1.6 };
    this.route(vec(to.x, to.y - 0.6, to.z), 1.5);
  }

  /** A long way up: first to somewhere to stand part of the way there. */
  private hop(aim: Vec, up = 6.4): boolean {
    const y = this.g.p.y;
    const way = this.nav.seek(
      this.g.p,
      (_, p, kind) =>
        kind === 3 &&
        p.y > y + 2.6 &&
        p.y < y + up &&
        this.g.solids.slope(p) < 0.2 &&
        this.g.fire.warmth(p, 1.6) < 0.1,
      { goal: aim, short: 6, fear: 6, most: 40000 },
    );
    if (!way) return up < 9 ? this.hop(aim, 10.5) : false;
    this.path = way;
    return true;
  }

  /** Is this further than the hose will go? Then the way there is by another hydrant. */
  private viaHydrant(to: Vec): Vec | null {
    const g = this.g;
    const all = g.place.hydrants;
    const now = all[g.hydrant];
    if (dist(now.at, to) < now.hose * 0.68) return null;
    let best: Vec | null = null;
    let near = dist(now.at, to) - 3;
    all.forEach((h, i) => {
      const d = dist(h.at, to);
      if (i !== g.hydrant && d < near) {
        near = d;
        best = h.at;
      }
    });
    // Up a tower it goes one hydrant at a time.
    if (best && dist(now.at, best) > now.hose * 0.8)
      for (const h of all)
        if (h !== now && dist(h.at, now.at) < now.hose * 0.75 && dist(h.at, to) < dist(now.at, to))
          best = h.at;
    return best;
  }

  private route(aim: Vec, close: number) {
    if (aim.y - this.g.p.y > 7 && this.hop(aim)) return;
    const tap = this.viaHydrant(aim);
    const to = tap ?? aim;
    const near = tap ? 0.9 : close;
    const r2 = (near + 0.5) ** 2;
    const way = this.nav.seek(
      this.g.p,
      (_, p) => (p.x - to.x) ** 2 + (p.z - to.z) ** 2 < r2 && Math.abs(p.y - to.y) < 1.4,
      { goal: to, fear: 6 },
    );
    this.path = way ?? [];
  }

  private stand(at: Vec, far: number, n?: Vec) {
    if (this.viaHydrant(at) || at.y - this.g.p.y > 7) {
      this.route(at, 1);
      return;
    }
    const from = vec();
    const mark = vec(
      at.x + (n?.x ?? 0) * 0.35,
      at.y + (n?.y ?? 0) * 0.35,
      at.z + (n?.z ?? 0) * 0.35,
    );
    const way = this.nav.seek(
      this.g.p,
      (_, p, kind) => {
        if (kind !== 3) return false;
        const d = dist(p, at);
        if (d > far || d < 1.9) return false;
        if (this.g.fire.warmth(p, 1.6) > 0.15) return false;
        if (this.g.solids.slope(p) > 0.6) return false;
        from.x = p.x;
        // From where your boots will really be.
        from.y = Math.max(p.y - 0.85, this.g.solids.floor(vec(p.x, p.y + 0.4, p.z), 1.4)) + 0.62;
        from.z = p.z;
        return this.g.solids.clear(from, mark);
      },
      { goal: at, short: far, fear: 6, most: 30000 },
    );
    this.path = way ?? [];
  }

  private behindPiano() {
    const s = this.g.shoves.find((q) => q.name === "piano");
    if (!s?.goal) return;
    const c = s.solid.c;
    // Round corners by way of any marks on the floor.
    const to = this.shoveTo(c, s.goal.at);
    const l = Math.hypot(to.x - c.x, to.z - c.z) || 1;
    const at = vec(
      c.x - ((to.x - c.x) / l) * 3.4,
      c.y - s.solid.h.y,
      c.z - ((to.z - c.z) / l) * 3.4,
    );
    this.route(at, 0.7);
  }

  private shoveTo(c: Vec, goal: Vec): Vec {
    // Along the longer way first.
    return Math.abs(goal.x - c.x) > 0.8 ? vec(goal.x, 0, c.z) : goal;
  }

  private sees(p: Vec, n?: Vec): boolean {
    const g = this.g;
    const d = dist(p, g.p);
    if (d > 9 || d < 1.3 || !g.grounded) return false;
    const from = vec(g.p.x, g.p.y + 0.62, g.p.z);
    return g.solids.clear(
      from,
      vec(p.x + (n?.x ?? 0) * 0.35, p.y + (n?.y ?? 0) * 0.35, p.z + (n?.z ?? 0) * 0.35),
    );
  }

  /** Look so that the middle of the picture is on t. */
  private lookAt(t: Vec) {
    const g = this.g;
    let yaw = Math.atan2(-(t.x - g.p.x), -(t.z - g.p.z));
    let pitch = this.wantPitch;
    for (let i = 0; i < 3; i++) {
      const e = eyeOf(g.p, yaw, pitch);
      yaw = Math.atan2(-(t.x - e.x), -(t.z - e.z));
      pitch = Math.atan2(t.y - e.y, Math.hypot(t.x - e.x, t.z - e.z));
    }
    this.wantYaw = yaw;
    this.wantPitch = clamp(pitch, -1.35, 1.2);
  }

  step(): Input {
    const g = this.g;
    this.moving += DT;
    this.think -= DT;
    if (g.gone > 0 || g.thrash > 0) {
      this.think = 0;
      this.fell = 0.2;
    }
    if (this.daft > 0) this.daft -= DT;
    else if (this.rng.next() < this.hands.daft * DT) this.daft = 0.4 + this.rng.next() * 0.9;

    // Getting nowhere?
    if (this.tickEvery(60)) {
      if (dist(this.lastAt, g.p) < 0.5 && this.path.length > 1) this.stuck++;
      else this.stuck = 0;
      this.lastAt = { ...g.p };
      if (this.stuck > 2) {
        this.log.stuck++;
        const fell = g.weak.filter((w) => w.fell).length;
        if (fell !== this.floors) {
          this.floors = fell;
          this.nav.refresh();
        }
        this.think = 0;
        this.path = [];
        this.stuck = 0;
        this.jig = 0.7;
        this.jigA = this.rng.next() * Math.PI * 2;
        if (this.job.do === "fetch") this.skipFor.set(this.job.folk.id, g.time + 4);
        if (this.job.do === "douse") this.skipFor.set(1000 + this.job.spot.id, g.time + 4);
      }
    }

    if (this.think <= 0) {
      this.choose();
      this.think = 0.9 + this.rng.next() * 0.5;
    }

    let x = 0;
    let z = 0;
    let fly = false;
    let spray = false;
    const job = this.job;
    // In sight on the way there: that will do.
    if (job.do === "douse" && this.path.length > 0 && this.tickEvery(8) && job.spot.flame > 0)
      if (this.sees(job.spot.p, job.spot.n)) {
        this.path = [];
        this.blind = 0;
      }
    const goal = this.follow();
    if (this.fell > 0) this.fell -= DT;
    if (goal) {
      const dx = goal.x - g.p.x;
      const dz = goal.z - g.p.z;
      const d = Math.hypot(dx, dz);
      // Come in at a speed the turn can take.
      const want = clamp(d * 2.6, 1.2, g.grounded ? 6.4 : 8.5);
      const ex = (dx / (d || 1)) * want - g.v.x * (g.grounded ? 0 : 0.8);
      const ez = (dz / (d || 1)) * want - g.v.z * (g.grounded ? 0 : 0.8);
      const el = Math.hypot(ex, ez);
      const k = g.grounded ? Math.min(1, want / 6.4) : clamp(el / 4, 0, 1);
      if (el > 0.05) {
        x = (ex / el) * k;
        z = (ez / el) * k;
      }
      const up = goal.y - g.p.y;
      const airborne = !g.grounded;
      if (up > 0.55 || (airborne && this.pathHigh)) {
        const vy = clamp((up + 0.25) * 3, -5, 6.2);
        fly = g.v.y < vy;
      } else if (airborne && g.v.y < -7) fly = true;
      // Against a ledge that is only just too high.
      if (g.walled > 0 && up > -0.3 && k > 0.2) fly = g.v.y < 3;
      // Out of puff: get your boots on something first.
      if (g.grounded) {
        // Fill up before a climb.
        if (up > 2 && g.pressure < 0.8) this.rest = true;
        if (g.pressure > 0.97) this.rest = false;
      } else if (g.pressure < 0.14) this.rest = true;
      if (this.rest) {
        fly = !g.grounded && g.v.y < -6;
        if (g.grounded) {
          x = 0;
          z = 0;
        }
      }
      if (d > 1) this.wantYaw = Math.atan2(-dx, -dz);
      this.wantPitch = clamp(this.wantPitch * 0.94 - 0.012, -0.5, 0.4);
      // Clear the way through flames, and hit what you pass.
      const hot = g.grounded ? this.inWay(goal) : null;
      if (this.tickEvery(12))
        this.passing = this.hands.wise > 0.4 || g.held.length === 0 ? this.inReach() : null;
      if (hot) {
        this.lookAt(hot);
        spray = true;
        x *= 0.25;
        z *= 0.25;
      } else if (this.passing && this.passing.flame > 0 && !fly) {
        this.lookAt(vec(this.passing.p.x, this.passing.p.y + 0.3, this.passing.p.z));
        spray = Math.abs(turnTo(this.yaw, this.wantYaw)) < 0.5;
        // Stop for it if it is worth stopping for.
        if (job.do === "douse" && g.grounded) {
          x *= 0.3;
          z *= 0.3;
        }
      }
    }
    if (job.do === "fetch" && this.path.length === 0 && this.sameLevel(job.folk.p)) {
      // The last step.
      const d = flat(job.folk.p, g.p) || 1;
      x = ((job.folk.p.x - g.p.x) / d) * 0.6;
      z = ((job.folk.p.z - g.p.z) / d) * 0.6;
    }
    if (job.do === "douse" && this.path.length === 0) {
      const s = job.spot;
      const done = s.flame <= 0 && (s.left <= 0 || s.wet > 0.45 || s.heat < 0.38);
      if (done) this.think = Math.min(this.think, 0.02);
      else if (!this.sees(s.p, s.n)) {
        // Came here for it and it is hidden after all.
        this.blind += DT;
        if (this.blind > 0.4) {
          this.skipFor.set(1000 + s.id, g.time + 2.5);
          this.blind = 0;
        }
        this.think = Math.min(this.think, 0.05);
      } else {
        // Not getting anywhere with this one from here?
        const y = this.trying;
        if (y.id !== s.id || s.flame < y.flame - 0.1) {
          y.id = s.id;
          y.t = 0;
          y.flame = s.flame;
        } else if ((y.t += DT) > 2.2) {
          this.skipFor.set(1000 + s.id, g.time + 3);
          y.id = -1;
          this.think = 0;
        }
        this.lookAt(vec(s.p.x + s.n.x * 0.1, s.p.y + 0.15 + s.flame * 0.25, s.p.z + s.n.z * 0.1));
        spray = true;
        // Keep a sensible distance.
        const d = flat(s.p, g.p) || 1;
        const lean = d > 6 ? 0.9 : d < 2.4 ? -1 : 0.45;
        x = ((s.p.x - g.p.x) / d) * lean;
        z = ((s.p.z - g.p.z) / d) * lean;
        if (!g.solids.blocked(vec(g.p.x + x, g.p.y - 0.3, g.p.z + z), 0.3)) {
          x = 0;
          z = 0;
        }
      }
    }
    if ((job.do === "wheel" || job.do === "shove") && this.path.length === 0) {
      if (job.do === "wheel") {
        this.lookAt(job.at);
        spray = true;
        const w = g.wheels.find((q) => q.def.at === job.at);
        if (w?.done) this.think = 0;
      } else {
        const s = g.shoves.find((q) => q.name === "piano");
        if (!s?.goal || s.home) this.think = 0;
        else {
          const c = s.solid.c;
          this.lookAt(vec(c.x, c.y + 0.1, c.z));
          spray = Math.abs(turnTo(this.yaw, this.wantYaw)) < 0.25;
          const to = this.shoveTo(c, s.goal.at);
          const l = Math.hypot(to.x - c.x, to.z - c.z) || 1;
          const off = Math.abs(
            ((to.x - c.x) / l) * (g.p.z - c.z) - ((to.z - c.z) / l) * (g.p.x - c.x),
          );
          const d = flat(c, g.p);
          if (off > 0.9 || d > 6.5) {
            this.behindPiano();
          } else {
            x = ((c.x - g.p.x) / d) * (d > 3 ? 1 : 0.3);
            z = ((c.z - g.p.z) / d) * (d > 3 ? 1 : 0.3);
          }
        }
      }
    }
    if (this.jig > 0) {
      this.jig -= DT;
      x = Math.cos(this.jigA);
      z = Math.sin(this.jigA);
      fly = this.jig > 0.3 && g.pressure > 0.2;
      spray = false;
    }
    if (this.daft > 0) {
      // Wrong button, or the wrong way.
      if (spray) spray = this.rng.next() < 0.97;
      fly = this.daft % 0.5 > 0.25;
      x = -x * 0.5;
    }
    return this.thumbs(x, z, fly, spray);
  }

  private sameLevel(p: Vec) {
    return flat(p, this.g.p) < 3 && Math.abs(p.y - this.g.p.y) < 1.2;
  }

  private tickEvery(n: number) {
    return this.g.tick % n === 0;
  }

  private pathHigh = false;

  /** The furthest bit of the path we can go straight to. */
  private follow(): Vec | null {
    const g = this.g;
    const { path } = this;
    if (path.length === 0) return null;
    // Drop what is behind.
    let near = 0;
    let best = 1e9;
    for (let i = 0; i < Math.min(path.length, 9); i++) {
      const d = dist(path[i], g.p);
      if (d < best) {
        best = d;
        near = i;
      }
    }
    if (best > 5) {
      this.think = 0;
      return null;
    }
    path.splice(0, near);
    const end = path[path.length - 1];
    if (
      path.length <= 1 &&
      flat(end, g.p) < (this.job.do === "douse" ? 0.28 : 0.55) &&
      Math.abs(end.y - g.p.y) < 1
    ) {
      this.path = [];
      this.think = Math.min(this.think, 0.15);
      return null;
    }
    let to = path[Math.min(1, path.length - 1)];
    for (let i = Math.min(path.length - 1, 6); i > 1; i--)
      if (this.nav.straight(g.p, path[i])) {
        to = path[i];
        break;
      }
    this.pathHigh = false;
    for (let i = 0; i < Math.min(path.length, 5); i++)
      if (this.nav.kind(this.nav.at(path[i])) === 2) this.pathHigh = true;
    return to;
  }

  private passing: Spot | null = null;

  /** The nearest flame that could be hit from here. */
  private inReach(): Spot | null {
    const g = this.g;
    const from = vec(g.p.x, g.p.y + 0.62, g.p.z);
    const near: { s: Spot; d: number }[] = [];
    g.fire.around(g.p, 7, (s) => {
      if (s.flame > 0) near.push({ s, d: dist(s.p, g.p) });
    });
    near.sort((a, b) => a.d - b.d);
    for (const { s, d } of near.slice(0, 5)) {
      if (d < 1) continue;
      const q = vec(s.p.x + s.n.x * 0.35, s.p.y + s.n.y * 0.35, s.p.z + s.n.z * 0.35);
      if (g.solids.clear(from, q)) return s;
    }
    return null;
  }

  /** A flame we are about to walk into. */
  private inWay(goal: Vec): Vec | null {
    const g = this.g;
    if (g.held.length > 0 && g.held[0].def.kind !== "cat" && this.hands.react < 0.2) return null;
    const dx = goal.x - g.p.x;
    const dz = goal.z - g.p.z;
    const l = Math.hypot(dx, dz) || 1;
    let hot: Vec | null = null;
    let near = 1e9;
    for (const r of [1.4, 2.6]) {
      const q = vec(g.p.x + (dx / l) * r, g.p.y + 0.4, g.p.z + (dz / l) * r);
      g.fire.around(q, 1.4, (s) => {
        if (s.flame <= 0.1) return;
        const d = dist(s.p, g.p);
        if (d < near && d > 0.9) {
          near = d;
          hot = s.p;
        }
      });
    }
    return hot;
  }

  /** From what is wanted to what the thumbs manage. */
  private thumbs(x: number, z: number, fly: boolean, spray: boolean): Input {
    const h = this.hands;
    this.queue.push({ t: this.g.time + h.react * 0.5, fly, spray, x, z });
    while (this.queue.length > 1 && this.queue[1].t <= this.g.time) this.queue.shift();
    const q = this.queue[0];
    const want = q.fly ? "fly" : q.spray ? "spray" : "none";
    if (
      want !== this.grip &&
      this.moving > (this.grip === "none" || want === "none" ? 0.03 : h.swap)
    ) {
      this.grip = want;
      this.moving = 0;
    }
    this.fly = this.grip === "fly";
    this.spray = this.grip === "spray";
    const wob = (s: number) =>
      Math.sin(this.g.time * 2.3 + s) * 0.6 + Math.sin(this.g.time * 5.1 + s * 3) * 0.4;
    let yawTo = this.wantYaw;
    let pitchTo = this.wantPitch;
    let stickX = q.x;
    let stickZ = q.z;
    if (this.scheme === "onejet" && this.fly) {
      // Only one grip: to go up you must look down, and away from where you go.
      const l = Math.hypot(q.x, q.z);
      yawTo = l > 0.1 ? Math.atan2(q.x, q.z) : this.yaw;
      pitchTo = -1.35 + l * 0.5;
      stickX = 0;
      stickZ = 0;
    }
    const max = h.turn * DT;
    const dy = turnTo(this.yaw, yawTo + wob(1) * h.shake);
    this.yaw += clamp(dy * 0.22, -max, max);
    this.pitch += clamp((pitchTo + wob(2) * h.shake * 0.7 - this.pitch) * 0.22, -max, max);
    const a = wob(4) * h.sloppy;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const wx = stickX * c - stickZ * s;
    const wz = stickX * s + stickZ * c;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    this.stick.x = wx * cos - wz * sin;
    this.stick.y = -wx * sin - wz * cos;
    if (this.fly) this.log.flying += DT;
    if (this.spray) this.log.spraying += DT;
    const o = this.out;
    o.x = this.stick.x;
    o.y = this.stick.y;
    o.yaw = this.yaw;
    o.pitch = this.pitch;
    if (this.scheme === "onejet") {
      o.fly = false;
      o.spray = this.fly || this.spray;
    } else {
      o.fly = this.fly;
      o.spray = this.spray;
    }
    o.whirl = false;
    o.toss = this.toss;
    return o;
  }
}

/** Play a place to the end, or until time is up. */
export function playOut(g: Game, hands: Hands, most = 600, scheme: Scheme = "grips", seed = 1) {
  const pilot = new Pilot(g, hands, scheme, seed);
  while (g.phase === "play" && g.time < most) {
    g.step(pilot.step());
    g.events.length = 0;
  }
  return pilot;
}

export { FUELS };
