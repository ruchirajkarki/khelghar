/** Roofs that come down, gas that waits for a spark, falling rock, and the builders' turning arms. */

import { DIGGER, stun } from "./creatures";
import type { Game } from "./game";
import { LOOSE } from "./ground";
import { GROUND, MAT } from "./materials";
import { clamp, cross, dist, dot, type Frame, len, mad, mul, norm, sub, type V3 } from "./math";
import { hurt } from "./rig";

export interface Roof {
  id: string;
  /** Solids that hold it up. */
  posts: string[];
  /** How many may go before it falls. */
  spare: number;
  at: V3;
  f: Frame;
  /** Half width, depth of the fall, half length. */
  size: V3;
  /** What it leaves on the floor. */
  floor: number;
  state: "up" | "groaning" | "down";
  t: number;
}

export function stepRoof(g: Game, r: Roof, dt: number) {
  if (r.state === "up") {
    const gone = r.posts.filter((id) => g.solids.get(id)?.gone).length;
    if (gone > r.spare) {
      r.state = "groaning";
      r.t = 2.6;
      g.emit({ kind: "groan", at: r.at });
    }
  } else if (r.state === "groaning") {
    r.t -= dt;
    g.shake(r.at, 0.35, 60);
    if (r.t < 0) {
      r.state = "down";
      bringDown(g, r);
    }
  }
}

function bringDown(g: Game, r: Roof) {
  const rnd = g.random;
  g.emit({ kind: "fall", at: r.at, size: r.size[0] });
  g.shake(r.at, 1, 90);
  for (const id of r.posts) g.breakSolid(id);
  // Bite the roof out, and let it come down in lumps.
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = i * 2.4;
    const k = Math.sqrt((i + 0.5) / n);
    const x = Math.cos(a) * k * r.size[0] * 0.85;
    const z = Math.sin(a) * k * r.size[2] * 0.85;
    const from = mad(mad(mad(r.at, r.f.x, x), r.f.z, z), r.f.y, 1 + rnd() * 2);
    g.ground.carve(from, mad(from, r.f.y, 1.5), 2.4 + rnd() * 1.2, true);
    g.rocks.push({
      p: from,
      v: mul(r.f.y, -rnd() * 3),
      r: 1.7 + rnd() * 1.5,
      spin: [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5],
      t: -rnd() * 0.7,
      rest: false,
      mat: MAT.rubble,
    });
  }
  for (const d of g.diggers) {
    const o = sub(d.p, r.at);
    const x = Math.abs(dot(o, r.f.x));
    const z = Math.abs(dot(o, r.f.z));
    if (x < r.size[0] * 1.15 && z < r.size[2] * 1.15 && Math.abs(dot(o, r.f.y)) < 30) {
      d.mood = "buried";
      d.t = 0;
      g.emit({ kind: "roar", at: d.p, how: "buried" });
    }
  }
}

export interface Rock {
  p: V3;
  v: V3;
  r: number;
  spin: V3;
  /** Negative while it still hangs. */
  t: number;
  rest: boolean;
  mat: number;
}
/** Returns false when the rock has become part of the ground. */
export function stepRock(g: Game, k: Rock, dt: number): boolean {
  k.t += dt;
  if (k.t < 0) return true;
  const up = norm(k.p);
  k.v = mad(k.v, up, -14 * dt);
  k.p = mad(k.p, k.v, dt);
  const deep = g.ground.solid(k.p) + k.r * 0.8;
  if (deep > 0) {
    const n = g.ground.outward(k.p, 1);
    k.p = mad(k.p, n, Math.min(deep, 0.6));
    const vn = dot(k.v, n);
    if (vn < 0) {
      if (vn < -4) {
        g.emit({ kind: "thud", at: mad(k.p, n, -k.r), power: clamp(-vn / 18, 0.2, 1) });
        g.shake(k.p, 0.4, 25);
      }
      k.v = mul(mad(k.v, n, -vn * 1.25), 0.62);
    }
    if (len(k.v) < 1.6 || k.t > 7) {
      if (dist(k.p, g.rig.p) > k.r + 3.4) g.ground.fill(k.p, k.r * 0.95, MAT.rubble);
      return false;
    }
  }
  const toRig = sub(g.rig.p, k.p);
  const gap = len(toRig);
  if (gap < k.r + 1.5) {
    const n = mul(toRig, 1 / (gap || 1));
    const hit = -dot(sub(g.rig.v, k.v), n);
    if (hit > 3 && g.rig.sore > 0.5) g.wound(Math.min(24, hit * 1.7), "rock");
    g.rig.v = mad(g.rig.v, n, Math.max(0, hit) * 0.7);
    k.v = mad(k.v, n, -3);
    k.p = mad(k.p, n, -(k.r + 1.5 - gap));
  }
  for (const d of g.diggers) {
    if (d.mood !== "buried" && dist(d.p, k.p) < k.r + DIGGER.size && len(k.v) > 5) stun(g, d, 9);
  }
  return k.t < 9;
}

export interface Gas {
  id: string;
  at: V3;
  r: number;
  /** "lit" is the hiss before the bang. */
  state: "still" | "lit" | "burnt";
  t: number;
  /** Solid that only a blast will move. */
  frees?: string;
}
export function stepGas(g: Game, k: Gas, dt: number) {
  if (k.state === "still") {
    const { rig } = g;
    const spark =
      rig.cutting !== null &&
      (GROUND[rig.cutting].sparks ||
        (g.input.hard &&
          rig.cutting !== MAT.sand &&
          rig.cutting !== MAT.loam &&
          rig.cutting !== MAT.cast));
    if (spark && dist(rig.p, k.at) < k.r + 2.5) light(g, k);
    else if (g.tick % 20 === 0) {
      const l = g.ground.looseAt(k.at);
      if (l.kind === LOOSE.lava) light(g, k);
    }
  } else if (k.state === "lit") {
    k.t -= dt;
    if (k.t < 0) {
      k.state = "burnt";
      blast(g, k.at, k.r);
      if (k.frees) g.breakSolid(k.frees);
      for (const o of g.gas)
        if (o !== k && o.state === "still" && dist(o.at, k.at) < k.r + o.r + 4) light(g, o, 0.35);
    }
  }
}
export function light(g: Game, k: Gas, t = 1.35) {
  if (k.state !== "still") return;
  k.state = "lit";
  k.t = t;
  g.emit({ kind: "hiss", at: k.at, t });
}
export function blast(g: Game, at: V3, r: number) {
  g.emit({ kind: "boom", at, r });
  g.shake(at, 1.3, 80);
  g.ground.carve(at, at, r * 1.05);
  const d = sub(g.rig.p, at);
  const l = len(d);
  if (l < r * 2.2) {
    const k = 1 - l / (r * 2.2);
    g.rig.v = mad(g.rig.v, l > 0.1 ? mul(d, 1 / l) : norm(at), 22 * k);
    g.rig.loose = 1;
    if (l < r * 1.5) g.wound(10 + 40 * k, "blast");
  }
  for (const s of g.solids.values()) {
    if (!s.gone && Number.isFinite(s.hp) && dist(s.c, at) < r + 3) g.breakSolid(s.id);
  }
  for (const b of g.diggers) if (dist(b.p, at) < r * 1.7) stun(g, b, 11);
  g.noises.push({ at: [...at], loud: 70 });
}

/** One of the builders' great arms, still turning after all this time. */
export interface Arm {
  id: string;
  /** Turns about this line. */
  axis: V3;
  /** Points out of the hub when its angle is nothing. */
  start: V3;
  angle: number;
  speed: number;
  /** Near and far ends, from the middle. */
  from: number;
  to: number;
  girth: number;
  stopped: boolean;
}
export function armDir(a: Arm): V3 {
  const c = Math.cos(a.angle);
  const s = Math.sin(a.angle);
  const o = cross(a.axis, a.start);
  return [a.start[0] * c + o[0] * s, a.start[1] * c + o[1] * s, a.start[2] * c + o[2] * s];
}
export function stepArm(g: Game, a: Arm, dt: number) {
  if (a.stopped) {
    a.speed *= Math.max(0, 1 - dt * 1.2);
  }
  a.angle += a.speed * dt;
  const d = armDir(a);
  const p = g.rig.p;
  const t = clamp(dot(p, d), a.from, a.to);
  const near = mul(d, t);
  const o = sub(p, near);
  const l = len(o);
  if (l < a.girth + 1.5) {
    const n = l > 0.01 ? mul(o, 1 / l) : a.axis;
    g.rig.p = mad(p, n, a.girth + 1.5 - l);
    const sweep = mul(cross(a.axis, near), a.speed);
    const hit = dot(sub(sweep, g.rig.v), n);
    if (hit > 0) g.rig.v = mad(g.rig.v, n, hit * 1.35);
    if (hit > 4 && g.rig.sore > 0.8) {
      hurt(g.rig, 0.01);
      g.wound(9, "arm");
      g.emit({ kind: "clang", at: near });
    }
  }
}
