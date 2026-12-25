/** The machine: how it bites, grips, falls, floats, heats up and gets hurt. */
import type { Flow } from "./flow";
import { type Ground, LOOSE } from "./ground";
import { GROUND, MAT, type Mat } from "./materials";
import {
  add,
  clamp,
  cross,
  dot,
  len,
  mad,
  mul,
  norm,
  type Quat,
  qaxis,
  qmul,
  qnorm,
  rotate,
  smooth,
  sub,
  toward,
  type V3,
} from "./math";
import type { Solid } from "./solids";

import { solidDistance, solidOut } from "./solids";

export interface Input {
  /** Right and up, -1 to 1. */
  steer: [number, number];
  /** Drive on. The drill bites by itself when there is ground ahead. */
  go: boolean;
  back: boolean;
  /** Drive the drill hard: faster, hotter, louder. */
  hard: boolean;
  /** The chosen tool, held. */
  tool: boolean;
}
export const IDLE: Input = { steer: [0, 0], go: false, back: false, hard: false, tool: false };

export type ToolId = "winch" | "pump" | "ice" | "sonar" | "legs";

export const RIG = {
  /** Half the hull's width, and how far its three feelers sit along it. */
  girth: 1.3,
  reach: 1.55,
  nose: 2.7,
  bore: 2.5,
  /** Pull at the surface, m/s². It fades to nothing at the middle. */
  pull: 10,
  drive: 8.6,
  driveHard: 12.5,
  turn: 1.9,
  turnInRock: 1.35,
  /** Seconds the drill stays locked after boiling over. */
  vent: 2.2,
  cool: 6,
  /** Seconds of digging in a full tank. */
  tank: 210,
  /** Seconds under water before the engine drowns. */
  breath: 14,
} as const;

export interface Rig {
  p: V3;
  q: Quat;
  v: V3;
  /** Yaw and pitch, radians a second. */
  turn: [number, number];
  heat: number;
  /** Seconds left of venting. */
  vent: number;
  fuel: number;
  hull: number;
  /** 1 is a full breath. */
  air: number;
  /** How much of the way round the hull is walled in. */
  held: number;
  /** Wheels on something. */
  down: boolean;
  /** Away from the nearest ground when down. */
  out: V3;
  /** What the drill is in, or null. */
  cutting: Mat | null;
  /** How hard it is cutting, 0 to 1. */
  bite: number;
  /** Turns of the drill a second. */
  drill: number;
  under: number;
  tools: ToolId[];
  /** Full bore: the captain's trick, the drill runs hard at half the heat. */
  bore: boolean;
  /** Holds off the grip of the legs, or a fresh blow. */
  loose: number;
  /** Seconds since last hurt. */
  sore: number;
  /** Metres cut and driven. */
  dug: number;
  lastCarve: V3;
}

export function newRig(p: V3, q: Quat): Rig {
  return {
    p: [...p],
    q: [...q],
    v: [0, 0, 0],
    turn: [0, 0],
    heat: 0,
    vent: 0,
    fuel: 100,
    hull: 100,
    air: 1,
    held: 0,
    down: false,
    out: norm(p),
    cutting: null,
    bite: 0,
    drill: 0,
    under: 0,
    tools: [],
    bore: false,
    loose: 0,
    sore: 9,
    dug: 0,
    lastCarve: [0, 0, 0],
  };
}

export const ahead = (r: Rig): V3 => rotate(r.q, [0, 0, -1]);
export const above = (r: Rig): V3 => rotate(r.q, [0, 1, 0]);
export const beside = (r: Rig): V3 => rotate(r.q, [1, 0, 0]);

export type RigEvent =
  | { kind: "bump"; at: V3; power: number; mat: Mat }
  | { kind: "bite"; at: V3; mat: Mat }
  | { kind: "through"; at: V3; mat: Mat }
  | { kind: "vent"; at: V3 }
  | { kind: "splash"; at: V3; power: number }
  | { kind: "burn"; at: V3 };

const RING: [number, number][] = [0, 1, 2, 3, 4, 5].map((i) => [
  Math.cos((i / 6) * Math.PI * 2),
  Math.sin((i / 6) * Math.PI * 2),
]);

export function stepRig(
  rig: Rig,
  ground: Ground,
  flow: Flow,
  input: Input,
  dt: number,
  events: RigEvent[],
  /** Warmth of the place, heat a second. */
  climate = 0,
  /** Built things close by. */
  solids: Solid[] = [],
) {
  const g = (RIG.pull * Math.min(1, len(rig.p) / ground.radius)) as number;
  let f = ahead(rig);
  let up = above(rig);
  const side = beside(rig);
  const sky = len(rig.p) > 1 ? norm(rig.p) : up;

  // --- Feel around ---
  let walls = 0;
  let near = 9;
  for (const [c, s] of RING) {
    const d: V3 = [side[0] * c + up[0] * s, side[1] * c + up[1] * s, side[2] * c + up[2] * s];
    const at = ground.solid(mad(rig.p, d, 2.9));
    walls += smooth(-0.6, 0.35, at);
  }
  rig.held += (walls / 6 - rig.held) * Math.min(1, dt * 12);
  const grip = smooth(0.42, 0.75, rig.held);
  near = -ground.solid(rig.p);
  let feel = rig.p;
  for (const o of [RIG.reach, -RIG.reach]) {
    const c = mad(rig.p, f, o);
    const s = -ground.solid(c);
    // The middle is what it stands on, unless an end is clearly nearer.
    if (s < near - 0.25) {
      near = s;
      feel = c;
    }
  }
  let against: V3 | null = null;
  for (const s of solids) {
    const d = solidDistance(s, rig.p);
    if (d < near) {
      near = d;
      against = solidOut(s, rig.p);
    }
  }
  const legs = rig.tools.includes("legs") && rig.loose <= 0;
  const touch = near < RIG.girth + (legs ? 1.5 : 0.45);
  if (touch) {
    const n = against ?? ground.outward(feel, 1);
    const k = Math.min(1, dt * 10);
    rig.out = norm([
      rig.out[0] + (n[0] - rig.out[0]) * k,
      rig.out[1] + (n[1] - rig.out[1]) * k,
      rig.out[2] + (n[2] - rig.out[2]) * k,
    ]);
  }
  // Tracks hold on a floor, legs on anything. In the middle there is no down to stand on.
  rig.down = touch && g > 1.25 && (legs || dot(rig.out, sky) > 0.35);
  rig.loose = Math.max(0, rig.loose - dt);
  rig.sore += dt;

  const wet = flow.ground.looseAt(rig.p);
  const wasUnder = rig.under;
  rig.under = toward(rig.under, wet.kind === LOOSE.water ? clamp(wet.fill * 1.6, 0, 1) : 0, dt * 4);
  if (rig.under > 0.5 && wasUnder <= 0.5)
    events.push({ kind: "splash", at: [...rig.p], power: clamp(len(rig.v) / 12, 0.2, 1) });

  // --- Turn ---
  const speed = len(rig.v);
  const rate =
    grip > 0.5
      ? RIG.turnInRock * (0.45 + 0.55 * Math.min(1, speed / 4))
      : RIG.turn * (rig.down || g < 2 ? 1 : 0.8);
  const ease = Math.min(1, dt * 9);
  rig.turn[0] += (-input.steer[0] * rate - rig.turn[0]) * ease;
  rig.turn[1] += (input.steer[1] * rate - rig.turn[1]) * ease;
  let q = qmul(rig.q, qaxis([0, 1, 0], rig.turn[0] * dt));
  let pitch = rig.turn[1] * dt;
  const rolling = rig.down && grip < 0.5;
  if (rolling && Math.abs(input.steer[1]) < 0.2 && !input.tool) {
    // Settle level with what it stands on.
    pitch -= clamp(Math.asin(clamp(dot(f, rig.out), -1, 1)), -0.6, 0.6) * Math.min(1, dt * 5);
  }
  q = qmul(q, qaxis([1, 0, 0], pitch));
  // Keep the cab the right way up, more gently as "up" stops meaning much.
  const want = rolling ? rig.out : sky;
  f = rotate(q, [0, 0, -1]);
  up = rotate(q, [0, 1, 0]);
  const flat = mad(want, f, -dot(want, f));
  const level = len(flat);
  if (level > 0.12) {
    const n = mul(flat, 1 / level);
    const roll = Math.atan2(dot(cross(up, n), f), dot(up, n));
    const rolls =
      (rolling ? 7 : 2.6) * smooth(0.12, 0.6, level) * (rolling ? 1 : smooth(0.5, 3, g));
    q = qmul(q, qaxis([0, 0, -1], roll * Math.min(1, rolls * dt)));
  }
  rig.q = qnorm(q);
  f = ahead(rig);
  up = above(rig);
  const right = beside(rig);

  // --- Drill ---
  const hot = rig.vent > 0;
  const hard = input.hard && !hot && rig.fuel > 0;
  const going = input.go || input.hard;
  const tip = mad(rig.p, f, RIG.nose + 1);
  let met = 0;
  let slowest = 99;
  let mat: Mat | null = null;
  if (going) {
    for (let i = -1; i < 6; i++) {
      const o = i < 0 ? 0 : 1.45;
      const [c, s] = i < 0 ? [0, 0] : RING[i];
      const at: V3 = [
        tip[0] + (right[0] * c + up[0] * s) * o - f[0] * o * 0.45,
        tip[1] + (right[1] * c + up[1] * s) * o - f[1] * o * 0.45,
        tip[2] + (right[2] * c + up[2] * s) * o - f[2] * o * 0.45,
      ];
      const d = ground.solid(at);
      if (d <= -0.25) continue;
      const m = ground.matAt(mad(at, f, 0.5));
      // Brushing along the plate is only a scrape; it stops the drill head on.
      if (m === MAT.plate && i >= 0) continue;
      met += i < 0 ? 2 : 1;
      const sp = hard ? GROUND[m].hard : GROUND[m].speed;
      if (sp < slowest) {
        slowest = sp;
        mat = m;
      }
    }
  }
  // A built thing in the way takes the drill instead.
  let work: Solid | null = null;
  if (going && !hot) {
    for (const s of solids) {
      if (
        solidDistance(s, mad(rig.p, f, RIG.nose + 0.2)) > 0.35 &&
        solidDistance(s, mad(rig.p, f, RIG.nose - 0.9)) > 0.3
      )
        continue;
      work = s;
      s.hp -= dt * (hard ? 2.2 : 1);
      s.shake = 1;
    }
  }
  const attack = met > 0 ? -dot(ground.outward(tip, 1), f) : 0;
  const digs =
    going &&
    met > 0 &&
    (grip > 0.3 || attack > 0.42 || Math.abs(input.steer[1]) > 0.35 || !rig.down);
  if (work) {
    if (rig.cutting !== work.mat) events.push({ kind: "bite", at: tip, mat: work.mat });
    rig.cutting = work.mat;
    rig.bite = toward(rig.bite, 1, dt * 6);
    slowest = 1.2;
  } else if (digs && mat !== null && !hot) {
    if (rig.cutting === null || rig.cutting !== mat) events.push({ kind: "bite", at: tip, mat });
    rig.cutting = mat;
    rig.bite = toward(rig.bite, Math.min(1, 0.4 + met / 8), dt * 6);
    if (mat !== MAT.plate) {
      const from = mad(rig.p, f, -0.9);
      if (len(sub(rig.p, rig.lastCarve)) > 0.1 || rig.bite < 0.95) {
        ground.carve(from, mad(rig.p, f, RIG.nose + 0.6 - RIG.bore), RIG.bore);
        rig.lastCarve = [...rig.p];
      }
    }
  } else {
    // Wedged in a bend with nothing ahead of the nose: shave the walls.
    if (
      going &&
      !hot &&
      speed < 1.5 &&
      near < RIG.girth + 0.5 &&
      grip > 0.05 &&
      rig.cutting === null
    )
      ground.carve(mad(rig.p, f, -RIG.reach), mad(rig.p, f, RIG.nose), RIG.bore);
    if (rig.cutting !== null && going && !hot)
      events.push({ kind: "through", at: tip, mat: rig.cutting });
    rig.cutting = null;
    rig.bite = toward(rig.bite, 0, dt * 5);
  }
  const spin = hot ? 0 : going ? (hard ? 5.2 : 3.2) - (rig.cutting !== null ? 0.9 : 0) : 0;
  rig.drill += (spin - rig.drill) * Math.min(1, dt * (spin > rig.drill ? 7 : 2.5));

  // --- Move ---
  const slow = (rig.fuel > 0 ? 1 : 0.55) * (1 - 0.35 * rig.under);
  let pace = 0;
  if (going) {
    pace = rig.cutting !== null ? slowest : hard ? RIG.driveHard : RIG.drive;
    if (hot) pace = met > 0 ? 0 : RIG.drive * 0.5;
    pace *= slow;
  } else if (input.back) pace = -6.5 * slow;
  const push = flow.push;
  const flood = Math.min(1, len(push) * 0.45);
  if (grip > 0.25 || rig.cutting !== null || (rig.down && !rolling)) {
    // Braced against the walls: it goes where it points and holds when let go.
    const t = mul(f, pace);
    const k = Math.min(
      1,
      dt *
        (rig.cutting !== null ? 5 : 7) *
        (rig.cutting !== null ? 1 : 0.35 + 0.65 * grip) *
        (1 - 0.5 * flood),
    );
    rig.v = [
      rig.v[0] + (t[0] - rig.v[0]) * k,
      rig.v[1] + (t[1] - rig.v[1]) * k,
      rig.v[2] + (t[2] - rig.v[2]) * k,
    ];
    const heavy =
      g * (1 - grip) * (rig.cutting !== null ? 0.4 : 1) + g * 0.12 * grip * (pace !== 0 ? 1 : 0);
    rig.v = mad(rig.v, sky, -heavy * dt);
  } else if (rig.down) {
    const n = rig.out;
    const along = norm(mad(f, n, -dot(f, n)));
    const vn = dot(rig.v, n);
    const vt = mad(rig.v, n, -vn);
    const t = mul(along, pace);
    const k = Math.min(1, dt * (pace !== 0 ? 3.6 : 4.5));
    const nt: V3 = [
      vt[0] + (t[0] - vt[0]) * k,
      vt[1] + (t[1] - vt[1]) * k,
      vt[2] + (t[2] - vt[2]) * k,
    ];
    let fall = vn;
    if (legs) fall += (clamp((1.75 - near) * 9, -9, 9) - vn) * Math.min(1, dt * 9);
    else fall -= g * dt * Math.max(0.2, dot(n, sky));
    rig.v = mad(nt, n, fall);
    if (!legs) {
      // Slide where it is too steep to hold.
      const slide = Math.max(0, 1 - dot(n, sky) * 1.35);
      rig.v = mad(rig.v, mad(sky, n, -dot(sky, n)), -g * slide * dt);
    }
  } else {
    rig.v = mad(rig.v, sky, -g * (1 - 0.72 * rig.under) * dt);
    // The exhaust pushes a little. Up here it hardly matters; in the middle it is how you fly.
    const thrust = going ? (hard ? 9 : 5) : input.back ? -4 : 0;
    rig.v = mad(rig.v, f, thrust * dt * smooth(6.5, 1.5, g) + thrust * 0.3 * dt);
    if (going && g < 3) {
      // Small jets kill the sideways drift, so it goes where it looks.
      const along = mul(f, dot(rig.v, f));
      const k = Math.min(1, dt * 1.7);
      rig.v = [
        rig.v[0] + (along[0] - rig.v[0]) * k,
        rig.v[1] + (along[1] - rig.v[1]) * k,
        rig.v[2] + (along[2] - rig.v[2]) * k,
      ];
    }
    const drag = 0.12 + smooth(3, 0.5, g) * 0.5 + rig.under * 1.6;
    rig.v = mul(rig.v, Math.max(0, 1 - drag * dt));
  }
  // The current takes it along.
  if (flood > 0.02) {
    const k = Math.min(1, flood * dt * 2.2);
    const w = mul(norm(push), 15);
    rig.v = [
      rig.v[0] + (w[0] - rig.v[0]) * k,
      rig.v[1] + (w[1] - rig.v[1]) * k,
      rig.v[2] + (w[2] - rig.v[2]) * k,
    ];
  }
  const top = 32;
  const sp = len(rig.v);
  if (sp > top) rig.v = mul(rig.v, top / sp);
  rig.p = mad(rig.p, rig.v, dt);
  if (rig.cutting !== null) rig.dug += len(rig.v) * dt;

  // --- Don't go through things ---
  let blow = 0;
  let blowAt: V3 = rig.p;
  for (let pass = 0; pass < 2; pass++) {
    for (const o of [0, RIG.reach, -RIG.reach]) {
      const c = mad(rig.p, f, o);
      const s = ground.solid(c);
      // The nose is narrower, and the drill keeps its own way clear.
      const deep = s + (o > 0 ? (going ? 0.8 : 1.1) : RIG.girth);
      if (deep <= 0.02) continue;
      const n = ground.outward(c, 1);
      const move = Math.min(deep, 0.5) * 0.75;
      rig.p = mad(rig.p, n, move);
      const vn = dot(rig.v, n);
      if (vn < 0) {
        if (-vn > blow) {
          blow = -vn;
          blowAt = mad(c, n, -RIG.girth);
        }
        rig.v = mad(rig.v, n, -vn * (vn < -7 && grip < 0.3 ? 1.18 : 1));
      }
    }
  }
  for (const s of solids) {
    for (const o of [0, RIG.reach, -RIG.reach]) {
      const c = mad(rig.p, f, o);
      const deep = (o > 0 ? 1.1 : RIG.girth) - solidDistance(s, c);
      if (deep <= 0) continue;
      const n = solidOut(s, c);
      rig.p = mad(rig.p, n, Math.min(deep, 0.6));
      const vn = dot(rig.v, n);
      if (vn < 0) {
        if (-vn > blow) {
          blow = -vn;
          blowAt = mad(c, n, -RIG.girth);
        }
        rig.v = mad(rig.v, n, -vn * 1.1);
      }
    }
  }
  if (blow > 3.2) {
    events.push({
      kind: "bump",
      at: blowAt,
      power: clamp(blow / 20, 0.1, 1),
      mat: ground.matAt(blowAt),
    });
    if (blow > 17) hurt(rig, (blow - 17) * 2.2);
  }
  if (![...rig.p, ...rig.v].every(Number.isFinite)) rig.v = [0, 0, 0];

  // --- Heat, fuel, breath, hull ---
  const toil = rig.cutting !== null ? GROUND[rig.cutting].heat : hard ? 3 : 0;
  let warm = climate - RIG.cool + (rig.cutting !== null && toil > 0 ? toil * (hard ? 2.6 : 1) : 0);
  if (rig.cutting !== null && toil < 0) warm += toil * 1.5;
  else if (hard) warm += rig.cutting === null ? 4 : 0;
  if (rig.bore && warm > 0) warm *= 0.5;
  if (rig.under > 0.4) warm -= 40;
  if (rig.vent > 0) {
    rig.vent -= dt;
    warm = -28;
  }
  rig.heat = clamp(rig.heat + warm * dt, 0, 100);
  if (rig.heat >= 100 && rig.vent <= 0) {
    rig.vent = RIG.vent;
    events.push({ kind: "vent", at: [...rig.p] });
  }
  const burn = (rig.cutting !== null ? 1 : going ? 0.45 : 0.04) * (hard ? 1.7 : 1);
  rig.fuel = Math.max(0, rig.fuel - (burn * dt * 100) / RIG.tank);
  if (rig.under > 0.6) {
    rig.air = Math.max(0, rig.air - dt / (RIG.breath * (rig.tools.includes("pump") ? 3 : 1)));
    if (rig.air <= 0) hurt(rig, 12 * dt, true);
  } else rig.air = Math.min(1, rig.air + dt * 0.6);
  // Lava anywhere against the hull.
  let lava = 0;
  for (const o of [0, 1.9, -1.9]) {
    for (const s of [0, -1.3]) {
      const l = ground.looseAt(add(mad(rig.p, f, o), mul(sky, s)));
      if (l.kind === LOOSE.lava && l.fill > 0.25) lava++;
    }
  }
  if (lava > 0) {
    if (rig.sore > 0.35) events.push({ kind: "burn", at: [...rig.p] });
    hurt(rig, (9 + lava * 5) * dt, true);
    rig.heat = Math.min(99, rig.heat + 22 * dt);
    if (rig.sore > 0.35) rig.sore = 0;
    // It shoves off from the burn.
    rig.v = mad(rig.v, sky, 6 * dt);
  } else if (rig.sore > 7 && rig.hull < 100) rig.hull = Math.min(100, rig.hull + 2.5 * dt);
}

export function hurt(rig: Rig, much: number, slowly = false) {
  if (much <= 0) return;
  rig.hull = Math.max(0, rig.hull - much);
  if (!slowly) rig.sore = 0;
}

/** Turn towards a direction: the steering a driver would give. */
export function steerTo(rig: Rig, dir: V3, gain = 2.6): [number, number] {
  const f = ahead(rig);
  const x = dot(dir, beside(rig));
  const y = dot(dir, above(rig));
  const z = dot(dir, f);
  if (z < -0.2 && Math.abs(x) < 0.25 && Math.abs(y) < 0.25) return [1, 0];
  const s = z < 0 ? 1 / Math.max(0.2, Math.hypot(x, y)) : 1;
  return [clamp(x * gain * s, -1, 1), clamp(y * gain * s, -1, 1)];
}
