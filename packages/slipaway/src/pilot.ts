/**
 * Simulated players. They see what a player sees and use only the stick, the
 * camera and the three buttons, so what they manage, a person can. A clumsy
 * beginner, an average player and an expert differ in how fast they notice,
 * how straight they steer, and how careful they are.
 */
import { Camera } from "./camera";
import type { Night } from "./night";
import { BODY, type Input, idle, Octo, STEP } from "./octo";
import type { Person } from "./people";
import type { AreaId } from "./plan";
import { rng } from "./random";
import { touch } from "./solids";
import {
  add,
  carry,
  clamp,
  clone,
  copy,
  cross,
  dist,
  dot,
  flatten,
  norm,
  set,
  turn,
  type V3,
  v3,
} from "./vec";
import { type Way, Ways } from "./ways";

export interface Skill {
  name: string;
  /** Seconds to notice being looked at. */
  notice: number;
  /** How likely it is to hide at all when looked at. */
  wary: number;
  /** Wobble of the stick, in radians. */
  wobble: number;
  /** Fraction of the time it stops to look about. */
  dither: number;
  /** Seconds between finishing one thing and starting the next. */
  think: number;
}

export const SKILLS: Record<"beginner" | "average" | "expert", Skill> = {
  beginner: { name: "beginner", notice: 0.95, wary: 0.6, wobble: 0.5, dither: 0.3, think: 2.6 },
  average: { name: "average", notice: 0.5, wary: 0.85, wobble: 0.25, dither: 0.12, think: 1.2 },
  expert: { name: "expert", notice: 0.2, wary: 1, wobble: 0.08, dither: 0, think: 0.25 },
};

export type Task =
  /** Go there; `keep` means through it, into the next room. */
  | { go: [number, number, number]; close?: number; keep?: boolean; most?: number }
  /** Have the arms do these, all at once if they can be reached together. */
  | { work: string[]; from?: [number, number, number] }
  /** Take hold and don't let go; then carry on with the next task. */
  | { hold: string; from?: [number, number, number] }
  | { take: string }
  | { throw: [number, number, number]; from: [number, number, number] }
  | { give: "crab" }
  | { until: (n: Night) => boolean; most?: number }
  /** Leap off, and hang on whatever is above. */
  | { when: (n: Night) => boolean; tasks: Task[] };

function turnNight(
  night: Night,
  camera: Camera,
  inp: Input,
  pick: string | null,
  look: { dx: number; dy: number },
  dt: number,
) {
  night.step(inp, pick, dt);
  const cutaway = night.area === "vents" || night.body.pool?.id === "intake";
  camera.update(night.body, { dx: look.dx, dy: look.dy, cutaway, calm: false }, dt);
}

export class Pilot {
  camera: Camera;
  private ways: Ways;
  private way: Way | null = null;
  private wi = 0;
  private wayGoal = v3();
  private tasks: Task[];
  private think = 0;
  private random: () => number;
  private alarm = 0;
  private hiding = 0;
  private brave = 0;
  private dither = 0;
  private stuck = 0;
  private lastPos = v3();
  private press = 0;
  private release = false;
  private wob = 0;
  private taskTime = 0;
  private thirst = false;
  private calls = 0;
  private parch = 0;
  private sip = 1;
  private known = "";
  private a = v3();
  private b = v3();
  look = { dx: 0, dy: 0 };
  /** Where a task got stuck, for the tests to say so. */
  trouble: string | null = null;
  /** Closest anyone came to being sure. */
  closest = 0;
  hides = 0;

  constructor(
    readonly night: Night,
    readonly skill: Skill,
    tasks: Task[],
    seed = 1,
  ) {
    this.camera = new Camera(night.world);
    this.random = rng(seed * 7919 + 13);
    this.tasks = [...tasks];
    this.ways = new Ways(night.world, night.body.pools, (p) => this.danger(p));
    copy(this.lastPos, night.body.pos);
  }

  /** Stuck on something it could do without. */
  get excused() {
    const t = this.tasks[0];
    return !!t && "most" in t && !!t.most;
  }

  get done() {
    return this.tasks.length === 0;
  }

  private danger(p: V3) {
    for (const f of this.night.fans)
      if (
        f.speed > 0.35 &&
        Math.abs(p.x - f.at.x) < 0.45 &&
        Math.abs(p.y - f.at.y) < 0.45 &&
        Math.abs(p.z - f.at.z) < 0.45
      )
        return true;
    const c = this.night.crab;
    if (
      !c.friend &&
      !this.night.carry &&
      p.y - c.pos.y < 0.85 &&
      p.y > 5 &&
      Math.hypot(p.x - 26.7, p.z - 8.7) < 1.6 &&
      this.skill.name !== "beginner"
    )
      return true;
    return false;
  }

  private was = { caught: 0, area: "" };

  /** What the thumbs do this step: `look` is the camera drag, `pick` a tap on a thing. */
  wish(dt = STEP): { inp: Input; pick: string | null } {
    const { night, was } = this;
    if (night.caught !== was.caught) {
      this.alarm = 0;
      this.hiding = 0;
      this.think = this.skill.think;
    }
    if (night.caught !== was.caught || night.area !== was.area) this.way = null;
    was.caught = night.caught;
    was.area = night.area;
    this.look.dx = 0;
    this.look.dy = 0;
    const inp = idle();
    let pick: string | null = null;
    inp.yaw = this.camera.yaw;
    inp.pitch = this.camera.pitch;
    for (const p of night.people)
      if (p.area === night.area) this.closest = Math.max(this.closest, p.doubt);
    if (night.bucket <= 0 && !night.over) pick = this.decide(inp, dt);
    inp.looking = Math.abs(this.look.dx) + Math.abs(this.look.dy) > 1e-4;
    return { inp, pick };
  }

  /** One step: work out the thumbs, run the night, turn the camera. */
  step(dt = STEP) {
    const { inp, pick } = this.wish(dt);
    turnNight(this.night, this.camera, inp, pick, this.look, dt);
    return inp;
  }

  private threat(): Person | null {
    let worst: Person | null = null;
    for (const p of this.night.people)
      if (
        p.area === this.night.area &&
        (p.sight > 0.02 || p.mood === "chase") &&
        (!worst || p.doubt > worst.doubt)
      )
        worst = p;
    return worst;
  }

  private decide(inp: Input, dt: number): string | null {
    const { night, skill } = this;
    const { body } = night;
    // Somebody looking? Freeze and become something, sooner or later.
    const t = this.threat();
    const safe = !!body.pool?.home && body.depth > 0;
    if (t && !safe) this.alarm += dt;
    else this.alarm = Math.max(0, this.alarm - dt * 0.5);
    if (this.hiding > 0) {
      this.hiding -= dt;
      const worry = night.people.some(
        (p) => p.area === night.area && (p.mood === "look" || p.mood === "search" || p.sight > 0),
      );
      if (worry && this.hiding < 0.5) this.hiding = 0.5;
      if (t?.mood === "chase") this.hiding = 0;
      inp.hide = true;
      if (this.hiding > 0) return null;
      this.brave = 2;
    }
    this.brave -= dt;
    if (
      t &&
      this.alarm > skill.notice &&
      t.mood !== "chase" &&
      this.brave < 0 &&
      body.mode === "grip" &&
      !this.holding()
    ) {
      this.alarm = 0;
      if (this.random() < skill.wary) {
        this.hiding = 1.6;
        this.hides++;
        inp.hide = true;
        return null;
      }
      this.brave = 1.5;
    }
    // Drying out: find water first.
    this.parch -= dt;
    if (!this.thirst && this.parch < 0 && body.wet < 0.22 && !this.holding()) this.thirst = true;
    if (this.thirst) {
      if (body.wet > 0.95) {
        this.thirst = false;
        this.way = null;
      } else {
        const p = this.nearestWater();
        if (p) {
          if (body.depth < 0) this.toward(p, body.wet > this.sip ? 0.4 : 0.12, inp, dt);
          this.sip = body.wet;
          if (this.trouble) {
            // No water this side: press on.
            this.trouble = null;
            this.thirst = false;
            this.parch = 25;
            this.way = null;
            this.think = 0;
          }
          return null;
        }
      }
    }
    if (this.think > 0) {
      this.think -= dt;
      return null;
    }
    this.dither -= dt;
    if (skill.dither && this.dither < 0 && this.random() < dt * skill.dither)
      this.dither = 0.4 + this.random() * 1.2;
    if (this.dither > 0 && t?.mood !== "chase") return null;

    const task = this.tasks[0];
    if (!task) return null;
    this.taskTime += dt;
    if (this.taskTime > 240)
      this.trouble = `stuck in ${night.area} on ${JSON.stringify(task)} at ${JSON.stringify(body.pos)}`;
    return this.perform(task, inp, dt);
  }

  private next() {
    this.tasks.shift();
    this.way = null;
    this.taskTime = 0;
    this.calls = 0;
    this.think = this.skill.think * (0.5 + this.random());
  }

  private holding() {
    for (const f of this.night.fixtures.values()) if (f.arm >= 0) return true;
    return false;
  }

  private perform(task: Task, inp: Input, dt: number): string | null {
    const { night } = this;
    const { body } = night;
    if ("when" in task) {
      const more = task.when(night) ? task.tasks : [];
      this.tasks.splice(0, 1, ...more);
      return null;
    }
    if ("until" in task) {
      if (task.until(night) || (task.most && this.taskTime > task.most)) this.next();
      return null;
    }
    if ("go" in task) {
      const g = set(this.a, ...task.go);
      if (task.most && (this.taskTime > task.most || this.trouble)) {
        this.trouble = null;
        this.next();
        return null;
      }
      if (this.toward(g, task.close ?? 0.45, inp, dt)) {
        if (!task.keep) this.next();
        // On the threshold: let go, and drop into the next room.
        else inp.jump = Math.floor(night.time * 3) % 2 === 0;
      }
      return null;
    }
    if ("work" in task || "hold" in task) {
      const ids = "work" in task ? task.work : [task.hold];
      const left = ids
        .map((id) => night.fixtures.get(id))
        .filter((f) => f && !f.done && (f.arm < 0 || "hold" in task));
      const undone = ids.some((id) => !night.fixtures.get(id)?.done);
      if (!undone) {
        this.next();
        return null;
      }
      const f = left[0];
      if (!f) return null;
      if ("hold" in task && f.arm >= 0) {
        if (f.turn > 0.9) this.next();
        return null;
      }
      const from = task.from ? set(this.a, ...task.from) : f.def.at;
      const near = task.from ? dist(from, body.pos) < 0.5 : dist(from, body.pos) < 1.25;
      if (near) {
        this.press -= dt;
        if (this.press <= 0) {
          this.press = 0.3;
          return f.def.id;
        }
        if (this.calls++ > 200 && !task.from) this.toward(f.def.at, 0.35, inp, dt);
        return null;
      }
      this.toward(from, task.from ? 0.42 : 0.9, inp, dt);
      return null;
    }
    if ("take" in task) {
      const i = night.items.find((q) => q.id === task.take);
      if (!i || i.gone || night.carry === i) {
        this.next();
        return null;
      }
      if (night.carry) {
        inp.act = this.press <= 0;
        this.press = this.press <= 0 ? 0.5 : this.press - dt;
        return null;
      }
      if (dist(i.pos, body.pos) < 1.2) {
        this.press -= dt;
        if (this.press <= 0) {
          this.press = 0.3;
          return i.id;
        }
      }
      this.toward(i.pos, 0.5, inp, dt);
      return null;
    }
    if ("give" in task) {
      if (night.crab.friend || !night.carry) {
        this.next();
        return null;
      }
      if (night.target?.kind === "crab") {
        inp.act = this.press <= 0;
        this.press = this.press <= 0 ? 0.5 : this.press - dt;
        return null;
      }
      this.toward(night.crab.pos, 0.9, inp, dt);
      return null;
    }
    // Throw: get there, face it, let go.
    if (!night.carry) {
      this.next();
      return null;
    }
    if (!this.toward(set(this.a, ...task.from), 0.5, inp, dt)) return null;
    const want = Math.atan2(-(task.throw[0] - body.pos.x), -(task.throw[2] - body.pos.z));
    const off = turn(this.camera.yaw, want);
    this.look.dx = -clamp(off, -3 * dt, 3 * dt);
    this.look.dy = clamp(0.35 - this.camera.pitch, -2 * dt, 2 * dt);
    if (Math.abs(off) < 0.12) {
      inp.act = this.press <= 0;
      this.press = this.press <= 0 ? 0.4 : this.press - dt;
    }
    return null;
  }

  private nearestWater(): V3 | null {
    let best: V3 | null = null;
    let l = 1e9;
    for (const p of this.night.body.pools) {
      if (p.area !== this.night.area || p.hi.y - p.lo.y < 0.12) continue;
      const c = v3(
        clamp(this.night.body.pos.x, p.lo.x + 0.2, p.hi.x - 0.2),
        p.hi.y - 0.12,
        clamp(this.night.body.pos.z, p.lo.z + 0.2, p.hi.z - 0.2),
      );
      const d = dist(c, this.night.body.pos);
      if (d < l) {
        l = d;
        best = c;
      }
    }
    return best;
  }

  /** Steer along the way to a place. True when there. */
  private toward(goal: V3, close: number, inp: Input, dt: number): boolean {
    const { body } = this.night;
    if (dist(goal, body.pos) < close) return true;
    if (!this.way || dist(goal, this.wayGoal) > 0.6) {
      // What it knows of the building stays true until something opens or stops.
      const { night } = this;
      const state = `${night.open.size}${night.crab.friend}${!night.carry}${night.fans.map((f) => f.speed > 0.35)}${Math.round(night.flood)}`;
      if (state !== this.known) this.ways.forget();
      this.known = state;
      this.way = this.ways.find(
        body.pos,
        goal,
        Math.max(0.3, close * 0.8),
        this.calls > 1 ? 700_000 : 150_000,
      );
      copy(this.wayGoal, goal);
      this.wi = 0;
      if (!this.way) {
        if (body.hold?.live && this.calls < 3) {
          // Riding on somebody: get off first.
          this.calls++;
          inp.jump = true;
          return false;
        }
        if (this.calls++ > (this.thirst ? 1 : 4))
          this.trouble = `no way in ${this.night.area} from ${fmt(body.pos)} to ${fmt(goal)}`;
        this.think = 0.5;
        return false;
      }
    }
    const pts = this.way.points;
    let bd = 1e9;
    for (let i = Math.max(0, this.wi - 1); i < Math.min(pts.length, this.wi + 7); i++) {
      const d = dist(pts[i], body.pos);
      if (d <= bd && (d < 0.25 || this.ways.joined(body.pos, pts[i], 4))) {
        bd = d;
        this.wi = i;
      }
    }
    if (bd > 1.2 && body.mode !== "air" && body.mode !== "swing") {
      this.way = null;
      return false;
    }
    if (this.wi >= pts.length - 1 && bd < 0.15) {
      this.way = null;
      this.think = 0.1;
      return dist(goal, body.pos) < close * 1.6;
    }
    const to = pts[Math.min(pts.length - 1, this.wi + 2)];
    this.drive(to, inp, dt);
    // Not getting anywhere? Let go and think again.
    if (dist(body.pos, this.lastPos) > 0.25) {
      copy(this.lastPos, body.pos);
      this.stuck = 0;
    } else this.stuck += dt;
    if (this.stuck > 1.6) {
      this.stuck = 0;
      this.way = null;
      inp.jump = true;
    }
    return false;
  }

  private plot = 0;
  private course = v3();
  private t = touch();

  /** Look along the surface each way, and see which way gets nearer. */
  private survey(to: V3) {
    const { body, world } = this.night;
    let best = 1e9;
    const side = v3();
    cross(side, body.heading, body.n);
    const p = v3();
    const n = v3();
    const go = v3();
    const old = v3();
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      set(go, 0, 0, 0);
      add(go, body.heading, Math.cos(a));
      add(go, side, Math.sin(a));
      norm(flatten(go, body.n));
      const first = clone(go);
      copy(p, body.pos);
      copy(n, body.n);
      for (let s = 1; s <= 8; s++) {
        add(p, go, 0.055);
        world.probe(p, this.t);
        if (this.t.d > 0.5) break;
        copy(old, n);
        copy(n, this.t.n);
        carry(go, old, n);
        norm(flatten(go, n));
        add(p, n, (BODY.low - this.t.d) * 0.8);
        world.probe(p, this.t);
        if (this.t.d < BODY.beak) add(p, this.t.n, BODY.beak - this.t.d);
        const score = dist(p, to) + s * 0.012;
        if (score < best) {
          best = score;
          copy(this.course, first);
        }
      }
    }
  }

  private drive(to: V3, inp: Input, dt: number) {
    const { body } = this.night;
    const d = set(this.b, to.x - body.pos.x, to.y - body.pos.y, to.z - body.pos.z);
    this.wob += (this.random() - 0.5) * dt * 30 * this.skill.wobble;
    this.wob *= 1 - 2.5 * dt;
    if (body.mode === "grip") {
      const out = dot(d, body.n);
      if (body.depth > 0.1 && out > 0.12) {
        // Off the bottom and into open water.
        inp.jump = Math.floor(this.night.time * 5) % 2 === 0;
        return;
      }
      this.plot -= dt;
      if (this.plot <= 0 || this.course.x + this.course.y + this.course.z === 0) {
        this.plot = 0.1;
        this.survey(to);
      }
      const flat = norm(flatten(clone(this.course), body.n));
      // Which way must the stick point to go that way?
      let best = -2;
      let angle = 0;
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const s = Octo.screen(this.a, body.n, Math.sin(a), Math.cos(a), inp.yaw);
        const q = dot(s, flat);
        if (q > best) {
          best = q;
          angle = a;
        }
      }
      angle += this.wob;
      const going = dot(body.heading, flat);
      this.release = !this.release && going < 0.9 && body.pace > 0.4;
      if (this.release) return;
      inp.mx = Math.sin(angle);
      inp.my = Math.cos(angle);
      return;
    }
    const l = norm(d);
    const want = Math.atan2(-l.x, -l.z);
    const level = Math.hypot(l.x, l.z);
    const off = level > 0.2 ? turn(this.camera.yaw, want) + this.wob * 0.3 : 0;
    if (body.mode === "swim") {
      const pitch = 0.3 - Math.asin(clamp(l.y, -1, 1)) / 1.25;
      this.look.dx = -clamp(off, -3.2 * dt, 3.2 * dt);
      this.look.dy = clamp(clamp(pitch, -0.95, 1.2) - this.camera.pitch, -2.6 * dt, 2.6 * dt);
      if (Math.abs(off) < 0.9) inp.my = 1;
      // Out over the edge: jet.
      const pool = body.pool;
      if (pool && to.y > pool.hi.y - 0.05 && body.depth < 0.5)
        inp.jump = Math.floor(this.night.time * 4) % 2 === 0;
      return;
    }
    inp.mx = Math.sin(-off);
    inp.my = Math.cos(off);
    inp.jump = false;
  }
}

const fmt = (p: V3) => `${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}`;

// --- The ways through ----------------------------------------------------------

export type Route = "vents-penguins" | "vents-shop" | "hatch";

const IN: Record<AreaId, Task[]> = {
  hall: [],
  kitchen: [],
  vents: [],
  penguins: [],
  shop: [],
  plant: [],
  tank: [],
  roof: [],
};

/** One way through each room, from its water to the next room. */
export function rooms(route: Route): Record<AreaId, Task[]> {
  return {
    ...IN,
    hall: [{ go: [17.2, 0.25, 2.6], keep: true }],
    kitchen:
      route === "hatch"
        ? [{ work: ["hatch-chain"] }, { go: [26.5, 0.7, 5.5], keep: true }]
        : [
            { hold: "hood-switch", from: [21.35, 2.62, 0.5] },
            { go: [22, 3.7, 0.8] },
            { go: [22, 5.6, 2], keep: true },
          ],
    vents:
      route === "vents-shop"
        ? [{ work: ["grille-shop"] }, { go: [22, 3.35, 11.6], close: 0.3, keep: true }]
        : [
            { go: [27.9, 5.7, 5] },
            { go: [33.6, 5.6, 4.1] },
            { go: [33.1, 4.8, 4.7], close: 0.3, keep: true },
          ],
    penguins: [
      { go: [35, -1, 7.2] },
      { work: ["drain-l", "drain-r"] },
      { go: [35, -1.8, 8.45], keep: true },
    ],
    shop: [
      { take: "keys" },
      { go: [29.1, 0.2, 16.5] },
      { work: ["lock"] },
      { go: [30.8, 0.2, 16.6], keep: true },
    ],
    plant: [
      { work: ["valve-a"] },
      { work: ["valve-c"] },
      { work: ["valve-b"] },
      { until: (n) => n.open.has("sluice") },
      { go: [28.6, -2.8, 13.45], close: 0.7 },
      { until: (n) => n.body.pos.x < 15.4, most: 12 },
    ],
    tank: [
      {
        when: (n) => !n.is("pin"),
        tasks: [
          { take: "tank-fish-0" },
          { throw: [1.35, 4.6, 23.2], from: [1.3, 4.7, 19.4] },
          { until: (n) => n.sealion.fed > 0, most: 5 },
          { take: "tank-fish-1" },
          { throw: [1.35, 4.6, 23.2], from: [1.3, 4.7, 19.4] },
          { until: (n) => n.is("pin"), most: 16 },
        ],
      },
      { when: (n) => !n.is("pin"), tasks: [{ work: ["pin"] }] },
      { work: ["skylight"] },
      { go: [7.6, 9, 22.9], keep: true },
    ],
    roof: [
      { work: ["winch-a", "winch-b"], from: [1.6, 9.85, 27.4] },
      { until: (n) => n.gate >= 1 },
      { go: [-6, 0.8, 24] },
      { go: [-14, -1, 24], keep: true },
    ],
  };
}

/** Fetch everything, nearest first, and go home. */
export function errandTasks(night: Night): Task[] {
  const e = night.errand;
  if (!e) return [];
  const left = e.finds.filter((_, i) => !night.found.has(i));
  const out: Task[] = [];
  let at = clone(night.body.pos);
  while (left.length) {
    left.sort((a, b) => dist(a.at, at) - dist(b.at, at));
    const f = left.shift() as (typeof left)[number];
    out.push({ go: [f.at.x, f.at.y, f.at.z], close: 0.5 });
    at = f.at;
  }
  const p = night.body.pools.find((q) => q.id === e.start) as { lo: V3; hi: V3 };
  const home = v3((p.lo.x + p.hi.x) / 2, p.hi.y - 0.15, (p.lo.z + p.hi.z) / 2);
  if (e.start === "fountain") home.x = p.lo.x + 0.4;
  out.push({ go: [home.x, home.y, home.z], close: 0.5 });
  return out;
}

/** What a player who wants everybody out, and every coin, does in each room first. */
const EVERYONE: Record<AreaId, Task[]> = {
  ...IN,
  hall: [{ work: ["seahorses"], from: [7, 2.88, 0.75] }],
  kitchen: [{ work: ["strap-a", "strap-b"], from: [22.7, 1.44, 4.1] }, { take: "spoon" }],
  vents: [
    { when: (n) => !!n.carry && !n.crab.friend, tasks: [{ give: "crab" }] },
    { until: (n) => !n.carry || n.crab.friend, most: 2 },
  ],
  penguins: [
    {
      when: (n) => !n.friends.has("gerald"),
      tasks: [
        { take: "penguin-fish-0" },
        { throw: [29.5, 0.2, 4], from: [28.2, 0.2, 5.6] },
        { until: () => false, most: 6 },
        { take: "penguin-fish-1" },
        { throw: [29.5, 0.2, 4], from: [28.2, 0.2, 5.6] },
        { until: () => false, most: 6 },
      ],
    },
  ],
  shop: [{ work: ["puffer"] }],
  plant: [{ work: ["latch-a", "latch-b"], from: [40.9, -3.05, 11.2] }],
};

function everything(night: Night, area: AreaId, route: Route): Task[] {
  const coins = night.plan.coins
    .map((c, i) => ({ c, i }))
    .filter((q) => q.c.area === area && !night.coins.has(q.i))
    .map((q): Task => ({ go: [q.c.at.x, q.c.at.y, q.c.at.z], close: 0.45, most: 45 }));
  return [...EVERYONE[area], ...coins, ...rooms(route)[area]];
}

/** A simulated player for a whole night: a fresh plan for every room, and after every bucket. */
export class Player {
  pilot: Pilot;
  hides = 0;
  closest = 0;
  private area: AreaId;
  private caught: number;

  constructor(
    readonly night: Night,
    readonly skill: Skill,
    readonly route: Route,
    readonly seed = 1,
    /** Free everyone and pick up every coin on the way. */
    readonly all = false,
  ) {
    night.arms.plain = true;
    this.area = night.area;
    this.caught = night.caught;
    this.pilot = new Pilot(night, skill, this.plan(), seed);
  }

  private plan(): Task[] {
    const { night, route } = this;
    if (night.errand) return errandTasks(night);
    return this.all ? everything(night, night.area, route) : rooms(route)[night.area];
  }

  wish(dt = STEP) {
    const { night, pilot } = this;
    const again = pilot.done && night.bucket <= 0 && !night.over;
    const moved = night.area !== this.area && !night.errand;
    if (moved || again || night.caught !== this.caught) {
      this.area = night.area;
      this.caught = night.caught;
      this.hides += pilot.hides;
      this.closest = Math.max(this.closest, pilot.closest);
      this.pilot = new Pilot(night, this.skill, this.plan(), this.seed + Math.round(night.time));
      this.pilot.camera = pilot.camera;
    }
    return this.pilot.wish(dt);
  }

  step(dt = STEP) {
    const { inp, pick } = this.wish(dt);
    turnNight(this.night, this.pilot.camera, inp, pick, this.pilot.look, dt);
  }

  get trouble() {
    return this.pilot.trouble && !this.pilot.excused ? this.pilot.trouble : null;
  }
}

export interface Played {
  player: Player;
  minutes: number;
  hides: number;
  closest: number;
  /** Why it didn't get to the end, if it didn't. */
  trouble: string | null;
}

/** Plays from wherever the night stands until it's over. */
export function play(
  night: Night,
  skill: Skill,
  route: Route = "vents-penguins",
  seed = 1,
  most = 3600,
  all = false,
): Played {
  const player = new Player(night, skill, route, seed, all);
  const from = night.time;
  while (!night.over && night.time - from < most && !player.trouble) player.step();
  return {
    player,
    minutes: (night.time - from) / 60,
    hides: player.hides + player.pilot.hides,
    closest: Math.max(player.closest, player.pilot.closest),
    trouble: player.trouble ?? (night.over ? null : `ran out of time in ${night.area}`),
  };
}
