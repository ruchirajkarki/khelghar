import type { Course } from "./course";
import { type Head, lay, newHead, speedAt, startTwist, towards } from "./head";
import { between, makeRng, type Rng } from "./random";
import { type Input, type Ride, room } from "./ride";
import { DS, DT, TUNING as T } from "./tuning";

/**
 * Simulated players. They only do what a person can: move one thumb, at a
 * person's speed and with a person's delay, and press the corkscrew button.
 */
export interface Skill {
  name: string;
  /** Seconds from seeing to acting, and between decisions. */
  delay: number;
  every: number;
  /** Thumb speed, full travels a second, and how far it lands from where it was meant. */
  thumb: number;
  shake: number;
  /** Metres it thinks ahead. */
  sees: number;
  /** Chance a second of trying a trick when there is room. */
  tricks: number;
}

export const SKILLS: Record<"clumsy" | "average" | "expert", Skill> = {
  clumsy: {
    name: "clumsy",
    delay: 0.34,
    every: 0.42,
    thumb: 3.5,
    shake: 0.32,
    sees: 30,
    tricks: 0.12,
  },
  average: {
    name: "average",
    delay: 0.2,
    every: 0.22,
    thumb: 6,
    shake: 0.14,
    sees: 46,
    tricks: 0.35,
  },
  expert: { name: "expert", delay: 0.1, every: 0.1, thumb: 12, shake: 0.03, sees: 62, tricks: 1.2 },
};

const copy = (to: Head, from: Head) => Object.assign(to, from);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

const TRY: [number, number][] = [
  [0, 0],
  [0.5, 0],
  [-0.5, 0],
  [0, 0.5],
  [0, -0.5],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [0.8, 0.7],
  [-0.8, 0.7],
  [0.8, -0.7],
  [-0.8, -0.7],
];

type Trick = { k: "loop"; turned: number; for: number } | { k: "hill"; up: boolean; for: number };

export class Pilot {
  private rng: Rng;
  private skill: Skill;
  private x = 0;
  private y = 0;
  private wantX = 0;
  private wantY = 0;
  private queue: { at: number; x: number; y: number; twist: boolean }[] = [];
  private next = 0;
  private scratch = newHead(0, 0, 0, 0, 0, 0);
  private trick: Trick | null = null;
  private rest = 0;

  constructor(skill: Skill, seed = 1) {
    this.skill = skill;
    this.rng = makeRng(seed);
  }

  input(ride: Ride): Input {
    const { skill, rng } = this;
    let twist = false;
    if (ride.time >= this.next) {
      this.next = ride.time + skill.every * between(rng, 0.8, 1.25);
      const c = this.choose(ride);
      this.queue.push({
        at: ride.time + skill.delay * between(rng, 0.8, 1.3),
        x: clamp(c.x + between(rng, -1, 1) * skill.shake, -1, 1),
        y: clamp(c.y + between(rng, -1, 1) * skill.shake, -1, 1),
        twist: c.twist,
      });
    }
    while (this.queue.length && this.queue[0].at <= ride.time) {
      const q = this.queue.shift();
      if (!q) break;
      this.wantX = q.x;
      this.wantY = q.y;
      twist ||= q.twist;
    }
    const step = skill.thumb * DT;
    this.x += clamp(this.wantX - this.x, -step, step);
    this.y += clamp(this.wantY - this.y, -step, step);
    return { x: this.x, y: this.y, twist };
  }

  private choose(ride: Ride): { x: number; y: number; twist: boolean } {
    const { skill, rng } = this;
    const { head, course } = ride;
    if (ride.phase !== "ride" || ride.docked) {
      this.trick = null;
      return { x: 0, y: 0, twist: false };
    }
    const v = ride.headSpeed();
    const aim = course.aim(head.s);
    const togo = aim ? aim.s - head.s : 200;
    if (this.trick) {
      const t = this.trick;
      t.for += skill.every;
      if (t.k === "loop") {
        if (head.wy < 0) t.turned = 1;
        if ((t.turned && head.wy > 0.9 && head.fy > -0.35) || t.for > 6) this.trick = null;
        else return { x: 0, y: 1, twist: false };
      } else {
        if (t.up && (head.fy > 0.6 || t.for > 1.1)) t.up = false;
        if ((!t.up && head.fy < -0.55) || t.for > 3 || togo < 40) this.trick = null;
        else return { x: 0, y: t.up ? 0.9 : -1, twist: false };
      }
    }
    this.rest -= skill.every;
    if (this.rest < 0 && !head.air && rng() < skill.tricks * skill.every) {
      this.rest = 1.2 / Math.max(0.2, skill.tricks);
      const roll = rng();
      if (roll < 0.4 && v > 20 && togo > 70 && this.fits(ride, "loop", v)) {
        this.trick = { k: "loop", turned: 0, for: 0 };
        return { x: 0, y: 1, twist: false };
      }
      if (roll < 0.7 && v > 14 && togo > 75 && this.fits(ride, "twist", v))
        return { x: 0, y: 0, twist: true };
      if (v > 17 && togo > 90) this.trick = { k: "hill", up: true, for: 0 };
    }
    let best = Infinity;
    let pick: [number, number] = [0, 0];
    const home = this.homing(head, course, v);
    for (const c of [home, ...TRY]) {
      const cost = this.rollout(ride, c[0], c[1], v);
      if (cost < best) {
        best = cost;
        pick = c;
      }
    }
    return { x: pick[0], y: pick[1], twist: false };
  }

  /** The stick that points the rails at the next ring or doorway. */
  private homing(h: Head, course: Course, v: number): [number, number] {
    const a = course.aim(h.s);
    if (!a) return [0, 0];
    return towards(h, a.x, a.y, a.z, v);
  }

  private rollout(ride: Ride, x: number, y: number, v0: number): number {
    const { course } = ride;
    const h = copy(this.scratch, ride.head) as Head;
    const step = 1.5;
    const n = Math.round(this.skill.sees / step);
    const hold = Math.min(14, n * 0.35);
    const y0 = h.y;
    let cost = 0;
    let v = v0;
    const gap = course.place.gaps.find((g) => g.s1 > h.s);
    const goal = course.aim(h.s);
    for (let i = 0; i < n; i++) {
      v = speedAt(v0, y0, h.y, i * step);
      if (gap && !h.air && h.s >= gap.s0 && h.s < gap.s1) h.air = true;
      let sx = x;
      let sy = y;
      if (i > hold) [sx, sy] = this.homing(h, course, v);
      lay(h, sx, sy, v, course, step);
      if (h.air && gap && h.s >= gap.s1) {
        const miss =
          Math.max(0, Math.abs(h.l - gap.l) - gap.half + 1.5) +
          Math.max(0, gap.lo + 1.5 - h.y) +
          Math.max(0, h.y - gap.hi + 1.5);
        cost += miss * 200;
        h.air = false;
      }
      const c = room(course, h);
      if (c < T.clearance + 0.3) return cost + 5000 - i * 60;
      if (c < 3.5) cost += (3.5 - c) * 3;
      if (v < 9) cost += (9 - v) * 4;
      if (goal && h.s >= goal.s) {
        const off = Math.hypot(h.x - goal.x, h.y - goal.y, h.z - goal.z);
        cost += off * (goal.must ? 30 : 6);
        return cost - 20;
      }
    }
    if (goal) {
      const gx = goal.x - h.x;
      const gy = goal.y - h.y;
      const gz = goal.z - h.z;
      const far = Math.hypot(gx, gy, gz) + 1;
      cost += far * 0.4 + (1 - (gx * h.fx + gy * h.fy + gz * h.fz) / far) * 60;
    }
    return cost + Math.abs(x) + Math.abs(y);
  }

  private fits(ride: Ride, what: "loop" | "twist", v0: number): boolean {
    const { course } = ride;
    const h = copy(this.scratch, ride.head) as Head;
    const y0 = h.y;
    if (what === "twist") startTwist(h, v0, 1);
    let turned = false;
    for (let i = 0; i < 90; i++) {
      const v = speedAt(v0, y0, h.y, i * 1.5);
      if (v < 7.5) return false;
      lay(h, 0, what === "loop" ? 1 : 0, v, course, 1.5);
      if (room(course, h) < 3) return false;
      if (h.wy < 0) turned = true;
      if (what === "loop" && turned && h.wy > 0.9 && h.fy > -0.35) return true;
      if (what === "twist" && !h.twistLen) return true;
    }
    return false;
  }
}

/** Play a whole ride. Gives up after `limit` seconds. */
export function play(ride: Ride, skill: Skill, seed: number, limit = 900) {
  const pilot = new Pilot(skill, seed);
  while (ride.phase !== "done" && ride.time < limit) ride.step(pilot.input(ride));
  return ride;
}

export { DS };
