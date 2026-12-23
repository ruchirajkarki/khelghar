/** What lives down there: the blind digger and the lantern worms. */

import type { Game } from "./game";
import { GROUND, MAT } from "./materials";
import {
  add,
  cross,
  dist,
  dot,
  frameAt,
  len,
  lookAlong,
  mad,
  mul,
  norm,
  type Quat,
  sub,
  type V3,
} from "./math";
import { ahead, } from "./rig";

export type DiggerMood =
  | "asleep"
  | "listening"
  | "hunting"
  | "winding" // draws back before a lunge
  | "lunging"
  | "chewing"
  | "stunned"
  | "leaving"
  | "buried";

export interface Digger {
  p: V3;
  q: Quat;
  v: V3;
  mood: DiggerMood;
  /** Seconds left in this mood. */
  t: number;
  /** Where it last heard something. */
  ear: V3 | null;
  /** How sure it is, 0 to 1. */
  keen: number;
  /** Seconds it hears nothing at all. */
  deaf: number;
  home: V3;
  /** It never goes further from home than this. */
  range: number;
  bites: number;
  step: number;
  lastCarve: V3;
}
export const newDigger = (home: V3, range: number): Digger => ({
  p: [...home],
  q: lookAlong(frameAt(home).x, norm(home)),
  v: [0, 0, 0],
  mood: "asleep",
  t: 0,
  ear: null,
  keen: 0,
  deaf: 0,
  home,
  range,
  bites: 0,
  step: 0,
  lastCarve: [0, 0, 0],
});

export const DIGGER = {
  size: 2.6,
  bore: 3.1,
  /** Through rock, and across a floor. */
  dig: 5.4,
  run: 7.6,
  lunge: 15,
  bite: 22,
};

/** How far off the machine can be heard just now. */
export function loudness(g: Game): number {
  const r = g.rig;
  let far = 4;
  if (r.cutting !== null) far = GROUND[r.cutting].loud * (g.input.hard ? 1.5 : 1);
  else if (g.input.go || g.input.back) far = g.input.hard ? 34 : r.down ? 13 : 7;
  if (r.vent > 0) far = Math.max(far, 20);
  return far;
}

function face(d: Digger, dir: V3, dt: number, rate: number, up: V3) {
  const want = lookAlong(dir, up);
  const c = d.q[0] * want[0] + d.q[1] * want[1] + d.q[2] * want[2] + d.q[3] * want[3];
  const s = c < 0 ? -1 : 1;
  const k = Math.min(1, dt * rate);
  const q: Quat = [0, 0, 0, 1];
  for (let i = 0; i < 4; i++) q[i] = d.q[i] + (want[i] * s - d.q[i]) * k;
  const l = Math.hypot(...q) || 1;
  d.q = [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

export function stepDigger(g: Game, d: Digger, dt: number) {
  const { rig, ground } = g;
  d.t -= dt;
  const gap = dist(d.p, rig.p);
  const up = norm(d.p);
  d.deaf = Math.max(0, d.deaf - dt);
  if (d.deaf > 0) d.keen = 0;
  const heard =
    d.deaf > 0 ? 0 : Math.max(...g.noises.map((n) => (dist(d.p, n.at) < n.loud ? n.loud : 0)), 0);
  if (heard > 0 && d.mood !== "buried" && d.mood !== "stunned") {
    const n = g.noises.reduce((a, b) => (dist(d.p, b.at) < b.loud && b.loud > a.loud ? b : a), {
      at: d.p,
      loud: 0,
    });
    d.ear = [...n.at];
    d.keen = Math.min(1, d.keen + dt * 0.9);
  } else d.keen = Math.max(0, d.keen - dt * 0.22);

  let want: V3 | null = null;
  let pace = 0;
  switch (d.mood) {
    case "asleep":
      if (d.keen > 0.55) {
        d.mood = "listening";
        d.t = 1.6;
        g.emit({ kind: "roar", at: d.p, how: "wake" });
      }
      break;
    case "listening":
      if (d.ear) face(d, norm(sub(d.ear, d.p)), dt, 2.5, up);
      if (d.keen > 0.4 && d.t < 0) {
        d.mood = "hunting";
        g.emit({ kind: "roar", at: d.p, how: "hunt" });
      } else if (d.keen <= 0 && d.t < -3) {
        d.mood = "leaving";
        d.ear = null;
      }
      break;
    case "hunting": {
      if (!d.ear || (d.keen <= 0.02 && dist(d.p, d.ear) < 5)) {
        d.mood = "listening";
        d.t = 1.2;
        g.emit({ kind: "roar", at: d.p, how: "sniff" });
        break;
      }
      want = d.ear;
      const open = ground.solid(d.p) < -1.5;
      pace = open ? DIGGER.run : DIGGER.dig;
      if (dist(d.p, d.ear) < 12 && d.keen > 0.25 && d.t < 0) {
        d.mood = "winding";
        d.t = 0.85;
        g.emit({ kind: "roar", at: d.p, how: "wind" });
      } else if (dist(d.home, d.p) > d.range) {
        d.mood = "leaving";
        d.ear = null;
        d.keen = 0;
      }
      break;
    }
    case "winding":
      if (d.ear) face(d, norm(sub(d.ear, d.p)), dt, 6, up);
      if (d.t < 0) {
        d.mood = "lunging";
        d.t = 0.95;
        d.v = mul(d.ear ? norm(sub(d.ear, d.p)) : [0, 1, 0], DIGGER.lunge);
      }
      break;
    case "lunging":
      if (d.t < 0) {
        d.mood = "listening";
        d.t = 1.8;
        d.keen *= 0.5;
        g.emit({ kind: "roar", at: d.p, how: "miss" });
      }
      break;
    case "chewing":
      if (d.t < 0) {
        d.mood = "listening";
        d.t = 1.5;
      }
      break;
    case "stunned":
      if (d.t < 0) {
        d.mood = "listening";
        d.t = 1.5;
        d.keen = 0;
      }
      break;
    case "leaving":
      want = d.home;
      pace = DIGGER.dig * 0.8;
      if (d.keen > 0.4) {
        d.mood = "listening";
        d.t = 0.8;
      } else if (dist(d.p, d.home) < 4) {
        d.mood = "asleep";
        d.keen = 0;
      }
      break;
    case "buried":
      break;
  }
  if (want) {
    let dir = norm(sub(want, d.p));
    // Keep to the floor in the open.
    if (ground.solid(d.p) < -1.5) {
      const floor = ground.ray(d.p, mul(up, -1), 12);
      if (floor > 0) dir = norm(mad(dir, up, -Math.min(1, floor / 5)));
    }
    face(d, dir, dt, 3, up);
    const f = lookDir(d.q);
    const k = Math.min(1, dt * 3);
    d.v = add(mul(d.v, 1 - k), mul(f, pace * k));
  } else if (d.mood !== "lunging") {
    d.v = mul(d.v, Math.max(0, 1 - dt * 4));
    if (ground.solid(d.p) < -DIGGER.size) d.v = mad(d.v, up, -9 * dt);
  }
  d.p = mad(d.p, d.v, dt);
  d.step += len(d.v) * dt;
  if (len(d.v) > 0.5 && dist(d.p, d.lastCarve) > 0.5) {
    const f = norm(d.v);
    const nose = mad(d.p, f, 2);
    if (ground.solid(nose) > -DIGGER.size) {
      const mat = ground.matAt(nose);
      if (ground.carve(d.p, nose, DIGGER.bore) > 2) g.emit({ kind: "churn", at: nose, mat });
    }
    d.lastCarve = [...d.p];
  }
  // Stand on the floor rather than in it.
  const deep = ground.solid(d.p) + DIGGER.size * 0.8;
  if (deep > 0 && deep < DIGGER.size + 0.6 && !want)
    d.p = mad(d.p, ground.outward(d.p), Math.min(deep, dt * 6));

  if (gap < DIGGER.size + 1.9 && (d.mood === "lunging" || d.mood === "hunting")) {
    d.bites++;
    d.mood = "chewing";
    d.t = 3.2;
    d.deaf = 3;
    d.v = mul(d.v, 0.2);
    const away = norm(add(sub(rig.p, d.p), mul(norm(rig.p), 0.5)));
    rig.v = mad(rig.v, away, 13);
    rig.loose = 0.8;
    g.wound(DIGGER.bite, "digger");
    g.emit({ kind: "chomp", at: mad(d.p, away, 2) });
  }
}
export const lookDir = (q: Quat): V3 => ahead({ q } as never);

/** Knock the digger silly for a while. */
export function stun(g: Game, d: Digger, seconds: number) {
  if (d.mood === "buried") return;
  d.mood = "stunned";
  d.t = seconds;
  d.keen = 0;
  g.emit({ kind: "roar", at: d.p, how: "hurt" });
}

export interface Worm {
  id: number;
  /** Head first. */
  body: V3[];
  dir: V3;
  /** Seconds it is frozen for. */
  cold: number;
  /** Until it can shove again. */
  rest: number;
  home: V3;
  range: number;
  phase: number;
  lastCast: V3;
}
export const WORM = { links: 18, gap: 1.05, girth: 1.15, pace: 5.2, cast: 2.9, shove: 7 };

export function newWorm(id: number, home: V3, range: number, phase: number): Worm {
  const f = frameAt(home, phase);
  const dir = f.x;
  return {
    id,
    body: Array.from({ length: WORM.links }, (_, i) => mad(home, dir, -i * WORM.gap)),
    dir,
    cold: 0,
    rest: 0,
    home,
    range,
    phase,
    lastCast: [...home],
  };
}

export function stepWorm(g: Game, w: Worm, dt: number) {
  w.rest -= dt;
  if (w.cold > 0) {
    w.cold -= dt;
    return;
  }
  const { rig, ground } = g;
  const head = w.body[0];
  const f = frameAt(head);
  const t = g.time * 0.55 + w.phase * 7;
  // It wanders, but an open tunnel draws it: worms mend holes.
  let want: V3 = add(
    mul(f.x, Math.sin(t) + 0.4 * Math.sin(t * 2.3)),
    add(mul(f.z, Math.cos(t * 0.83)), mul(f.y, 0.7 * Math.sin(t * 1.37 + w.phase))),
  );
  const away = dist(head, w.home);
  if (away > w.range) want = add(want, mul(norm(sub(w.home, head)), 3));
  const lure = g.behind(16);
  if (lure && dist(lure, w.home) < w.range + 10) want = add(want, mul(norm(sub(lure, head)), 1.7));
  // It minds its manners near the machine unless the machine is in the way.
  const gap = sub(head, rig.p);
  if (len(gap) < 7) want = add(want, mul(norm(gap), 2.4));
  w.dir = norm(mad(w.dir, norm(want), dt * 1.5));
  w.body[0] = mad(head, w.dir, WORM.pace * dt);
  for (let i = 1; i < w.body.length; i++) {
    const a = w.body[i - 1];
    const d = sub(w.body[i], a);
    const l = len(d);
    if (l > WORM.gap) w.body[i] = mad(a, d, WORM.gap / l);
  }
  // What it leaves behind closes the hole.
  const tail = w.body[w.body.length - 1];
  if (dist(tail, w.lastCast) > 1.2) {
    w.lastCast = [...tail];
    if (ground.solid(tail) < -0.4 && dist(tail, rig.p) > 7.5 && !g.keptOpen(tail)) {
      // Tunnels only: it won't try to fill a hall.
      if (ground.fullness(tail, 5) > 0.5) {
        ground.fill(tail, WORM.cast, MAT.cast);
        g.emit({ kind: "cast", at: tail });
      }
    }
  }
  for (const b of w.body) {
    const d = sub(rig.p, b);
    const l = len(d);
    if (l < WORM.girth + 1.7) {
      const n = l > 0.01 ? mul(d, 1 / l) : cross(w.dir, f.y);
      rig.v = mad(rig.v, n, 26 * dt);
      if (w.rest < 0) {
        w.rest = 1.6;
        rig.v = mad(rig.v, n, 6);
        g.wound(WORM.shove, "worm");
        g.emit({ kind: "shove", at: b });
      }
      break;
    }
  }
}

export const facing = (w: Worm, to: V3) => dot(w.dir, norm(sub(to, w.body[0])));
