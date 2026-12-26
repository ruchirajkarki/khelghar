import type { Course } from "./course";
import { DS, G, TUNING as T } from "./tuning";

/**
 * The railhead: the end of the track, where new rails are being laid. It moves
 * like something flown. The thumb bends it; it banks itself so the push goes
 * into the seats; it levels gently when left alone.
 */
export interface Head {
  x: number;
  y: number;
  z: number;
  fx: number;
  fy: number;
  fz: number;
  /** "Up" for steering: carried along the rails, without the bank. */
  wx: number;
  wy: number;
  wz: number;
  /** Bank, radians, and the two bends, 1/m. */
  bank: number;
  cx: number;
  cy: number;
  /** Metres into a corkscrew, its length and side. Zero length: none. */
  twistAt: number;
  twistLen: number;
  twistSide: number;
  /** How far round a loop it is, radians. */
  loop: number;
  side: number;
  s: number;
  l: number;
  /** In a gap, where there are no rails. */
  air: boolean;
  /** Extra roll from a corkscrew. */
  roll: number;
  /** The rails' own up, banked and rolled. */
  ux: number;
  uy: number;
  uz: number;
  /** Bend of the rails just laid, in the world. */
  kx: number;
  ky: number;
  kz: number;
}

export const newHead = (
  x: number,
  y: number,
  z: number,
  heading: number,
  s: number,
  l: number,
): Head => ({
  x,
  y,
  z,
  fx: Math.sin(heading),
  fy: 0,
  fz: -Math.cos(heading),
  wx: 0,
  wy: 1,
  wz: 0,
  bank: 0,
  cx: 0,
  cy: 0,
  twistAt: 0,
  twistLen: 0,
  twistSide: 1,
  loop: 0,
  side: 1,
  s,
  l,
  air: false,
  roll: 0,
  ux: 0,
  uy: 1,
  uz: 0,
  kx: 0,
  ky: 0,
  kz: 0,
});

/** Speed the train will have when it gets to a height, from its energy now. */
export const speedAt = (v: number, y: number, y2: number, metres: number) => {
  const e = v * v + 2 * G * (y - y2) - 2 * metres * (T.roll + T.drag * v * v);
  return Math.sqrt(Math.max(e, 25));
};

export const tightest = (v: number) => ({
  up: Math.min(1 / T.radiusUp, (T.pushUp * G) / (v * v)),
  down: Math.min(1 / T.radiusDown, (T.pushDown * G) / (v * v)),
  side: Math.min(1 / T.radiusSide, (T.pushSide * G) / (v * v)),
});

/** The stick that bends the rails through a spot. */
export function towards(
  h: Head,
  x: number,
  y: number,
  z: number,
  v: number,
  near = 12,
): [number, number] {
  const gx = x - h.x;
  const gy = y - h.y;
  const gz = z - h.z;
  const far = Math.sqrt(gx * gx + gy * gy + gz * gz) + 1;
  const rx = h.fy * h.wz - h.fz * h.wy;
  const rz = h.fx * h.wy - h.fy * h.wx;
  const right = (gx * rx + gy * rightY(h) + gz * rz) / far;
  const lift = (gx * h.wx + gy * h.wy + gz * h.wz) / far;
  const t = tightest(v);
  const reach = Math.max(near, Math.min(far, 50));
  const up = (2 * lift) / reach;
  return [clamp((2 * right) / reach / t.side, -1, 1), clamp(up / (up > 0 ? t.up : t.down), -1, 1)];
}

/** The flatter of the two angles that carry a thrown thing over a gap. */
export function leap(v: number, span: number, rise: number): number {
  const v2 = v * v;
  const root = v2 * v2 - G * (G * span * span + 2 * rise * v2);
  if (root <= 0) return 0.72;
  return Math.min(0.72, Math.atan2(v2 - Math.sqrt(root), G * span));
}

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

export function startTwist(h: Head, v: number, side: number) {
  if (h.twistLen || h.air) return;
  h.twistLen = clamp(v * 1.85, 34, 60);
  h.twistAt = 0;
  h.twistSide = side;
}

/**
 * Lay `ds` metres. sx, sy: the thumb, -1..1, right and up. v: the speed the
 * train will have there.
 */
export function lay(h: Head, sx: number, sy: number, v: number, course: Course, ds = DS, help = 0) {
  const { place } = course;
  const top = tightest(v);
  // Right-hand side of the steering frame.
  const rx = h.fy * h.wz - h.fz * h.wy;
  const ry = h.fz * h.wx - h.fx * h.wz;
  const rz = h.fx * h.wy - h.fy * h.wx;

  if (h.air) {
    // Nothing underneath: a thrown stone.
    const k = -G / (v * v);
    const d = h.fy;
    turn(h, -h.fx * d * k, (1 - h.fy * d) * k, -h.fz * d * k, ds);
    h.bank *= Math.exp(-ds / 10);
    h.roll = 0;
    h.twistLen = 0;
    h.cx = 0;
    h.cy = k * h.wy;
    after(h, course);
    return;
  }

  let tx = sx * top.side;
  let ty = sy > 0 ? sy * top.up : sy * top.down;
  const flat = 1 - h.fy * h.fy;
  const heading = course.heading(h.s);
  const ox = Math.sin(heading);
  const oz = -Math.cos(heading);
  const upright = h.wy > 0.15 && Math.abs(h.fy) < 0.9;

  // Don't nose over backwards by holding down.
  if (ty < 0 && h.fy < -0.8 && h.wy > 0) ty *= clamp((h.fy + 0.97) / 0.17, 0, 1);

  if (upright) {
    // Along, and to the right of, the corridor.
    const along = h.fx * ox + h.fz * oz;
    const off = -h.fx * oz + h.fz * ox;
    const angle = Math.atan2(off, along);
    const past = Math.abs(h.l) - place.half;
    if (Math.abs(sx) < 0.12) tx -= clamp(angle * 0.02, -0.012, 0.012);
    if (past > -8) {
      // A hand on the shoulder near the edge of the world.
      const out = Math.sign(h.l);
      const want = -out * clamp((past + 8) / 16, 0, 1) * 0.9;
      const need = clamp((want - angle) * 0.09, -top.side, top.side);
      const w = clamp((past + 8) / 8, 0, 1);
      if (need * out < 0) tx = tx * (1 - w) + need * w;
    }
    // Never quite turn back on yourself.
    if (Math.abs(angle) > 1.75) tx = -Math.sign(angle) * top.side * 0.8;
    if (Math.abs(sy) < 0.12) ty -= clamp(h.fy * 0.02, -0.01, 0.01);
    // Rings, holes and the platform draw the rails in a little, if they are roughly right.
    const aim = course.aim(h.s);
    if (aim?.pulls && aim.s - h.s < 75) {
      const gx = aim.x - h.x;
      const gy = aim.y - h.y;
      const gz = aim.z - h.z;
      const far = Math.sqrt(gx * gx + gy * gy + gz * gz) + 1;
      const right = (gx * rx + gy * ry + gz * rz) / far;
      const lift = (gx * h.wx + gy * h.wy + gz * h.wz) / far;
      if (Math.abs(right) < 0.6 && Math.abs(lift) < 0.6) {
        const w =
          Math.min(1.3, T.magnet + help * 0.6) *
          (1 - (aim.s - h.s) / 75) *
          (sy > 0.8 || h.twistLen ? 0.3 : 1);
        tx += clamp((2 * right) / far, -top.side, top.side) * w;
        ty += clamp((2 * lift) / far, -top.down, top.up) * w;
      }
    }
    // A hand on the thumb for someone who keeps hitting the same wall.
    if (help > 0.2) {
      const p = 13;
      const at = (r: number, u: number) =>
        course.clear(
          h.x + h.fx * p + rx * r + h.wx * u,
          h.y + h.fy * p + ry * r + h.wy * u + 0.9,
          h.z + h.fz * p + rz * r + h.wz * u,
          h.s + p,
        );
      const c = at(0, 0);
      if (c < 6) {
        const w = help * (1 - Math.max(0, c - 1.5) / 4.5);
        tx = tx * (1 - w * 0.8) + clamp(at(2, 0) - at(-2, 0), -3, 3) * 0.33 * top.side * w;
        ty = ty * (1 - w * 0.8) + clamp(at(0, 2) - at(0, -2), -3, 3) * 0.33 * top.up * w;
      }
    }
    // The run-up to a jump: line up with the far side, keep the speed, then kick up at the lip.
    const gap = course.gapAfter(h.s);
    const togo = gap ? gap.s0 - h.s : 99;
    if (gap && togo < 60) {
      const to = course.world(h.s + 28, gap.l);
      const [ax, ay] = towards(h, to.x, gap.y, to.z, v, 20);
      const w = Math.min(1, (togo < 26 ? 1 : (60 - togo) / 34) * (0.9 + help * 0.3));
      tx = tx * (1 - w) + ax * top.side * w;
      let py = ay > 0 ? ay * top.up : ay * top.down;
      if (togo < 17) {
        const need = leap(v, gap.s1 - gap.s0, gap.lo * 0.5 + gap.hi * 0.5 - h.y);
        py = clamp((need - Math.asin(h.fy)) * 0.16, -top.down, top.up);
      }
      ty = ty * (1 - w) + py * w;
    }
    // Under the roof of the sky.
    const over = h.y - (course.base(h.s, h.l) + place.roof - 14);
    if (over > 0 && h.fy > -0.1) ty = Math.min(ty, -top.down * clamp(over / 10 + h.fy, 0, 1));
  }

  // Swoop out before the ground.
  if (h.fy < 0.35 && h.wy > 0) {
    const look = 6;
    const g0 = course.base(h.s, h.l);
    const l2 = h.l + (-h.fx * oz + h.fz * ox) * look;
    const g1 = course.base(h.s + (h.fx * ox + h.fz * oz) * look, l2);
    const room = h.y - Math.max(g0, g1) - T.skim;
    const slope = (g1 - g0) / look;
    // Climb angle above the ground's own slope.
    const dive = Math.max(-1, h.fy - clamp(slope, -0.6, 0.9));
    if (dive < 0) {
      // Height a full pull would need: R(1 - cos).
      const need = (1 - Math.sqrt(Math.max(0, 1 - dive * dive))) / (top.up * 0.86) - dive * 3;
      const w = clamp((need - room + 2) / 2, 0, 1);
      if (w > 0) ty = Math.max(ty, top.up * w * clamp(-dive * 6 + (room < 0 ? 0.4 : 0), 0, 1));
    } else if (room < 0.4) ty = Math.max(ty, clamp(-room, 0, 1) * top.up * 0.5);
  }

  // Loops drift aside so they miss their own feet.
  if (sy > 0.45) h.loop += Math.max(h.cy, 0) * ds;
  else h.loop = 0;
  if (h.loop > 0.6 && h.loop < 1.5) tx += h.side * 0.13 * h.cy;
  if (h.loop > 4.8 && h.loop < 5.7) tx -= h.side * 0.13 * h.cy;
  if (h.loop < 0.4) h.side = h.l > 0 ? -1 : 1;

  const ease = 1 - Math.exp(-ds / T.answer);
  h.cx += (tx - h.cx) * ease;
  h.cy += (ty - h.cy) * ease;
  const cx = h.cx;
  let cy = h.cy;
  let roll = 0;
  if (h.twistLen) {
    const p = h.twistAt / h.twistLen;
    const w = (2 * Math.PI) / h.twistLen;
    // Up and over a hump while rolling right round.
    cy += 2.3 * w * w * Math.cos(2 * Math.PI * p);
    roll = h.twistSide * 2 * Math.PI * (p * p * (3 - 2 * p) * 0.5 + p * 0.5);
    h.twistAt += ds;
    if (h.twistAt >= h.twistLen) h.twistLen = 0;
  }
  turn(h, rx * cx + h.wx * cy, ry * cx + h.wy * cy, rz * cx + h.wz * cy, ds);

  // Roll the steering frame back upright, unless it is being pulled through a loop.
  if (flat > 0.12) {
    const tipped = Math.atan2(rightY(h), h.wy);
    const pulling = h.wy < 0.1 && Math.abs(sy) > 0.35;
    if (!pulling) {
      lean(h, clamp(tipped * 0.09, -0.1, 0.1) * ds * flat);
    }
  }
  // Lean into the push.
  const v2 = v * v;
  const lat = v2 * h.cx + G * rightY(h);
  const down = Math.max(v2 * Math.max(h.cy, 0) + G * Math.max(h.wy, 0), 0.55 * G);
  const want = clamp(Math.atan2(lat, down), -1.35, 1.35);
  h.bank += clamp((want - h.bank) * (1 - Math.exp(-ds / 6)), -0.1 * ds, 0.1 * ds);
  h.roll = roll;
  after(h, course);
}

/** How much the steering frame's right side points up: its lean. */
const rightY = (h: Head) => h.fz * h.wx - h.fx * h.wz;

/** Move on, bending by k (1/m, across the rails). */
function turn(h: Head, kx: number, ky: number, kz: number, ds: number) {
  h.kx = kx;
  h.ky = ky;
  h.kz = kz;
  const ax = h.fx;
  const ay = h.fy;
  const az = h.fz;
  let fx = ax + kx * ds;
  let fy = ay + ky * ds;
  let fz = az + kz * ds;
  const n = 1 / Math.sqrt(fx * fx + fy * fy + fz * fz);
  fx *= n;
  fy *= n;
  fz *= n;
  h.x += ((ax + fx) / 2) * ds;
  h.y += ((ay + fy) / 2) * ds;
  h.z += ((az + fz) / 2) * ds;
  h.fx = fx;
  h.fy = fy;
  h.fz = fz;
  square(h);
}

/** Keep the steering up at right angles to the way ahead. */
function square(h: Head) {
  const d = h.wx * h.fx + h.wy * h.fy + h.wz * h.fz;
  const x = h.wx - h.fx * d;
  const y = h.wy - h.fy * d;
  const z = h.wz - h.fz * d;
  const n = 1 / Math.sqrt(x * x + y * y + z * z);
  h.wx = x * n;
  h.wy = y * n;
  h.wz = z * n;
}

/** Tip the steering up towards its right side by a. */
function lean(h: Head, a: number) {
  const rx = h.fy * h.wz - h.fz * h.wy;
  const ry = rightY(h);
  const rz = h.fx * h.wy - h.fy * h.wx;
  const c = Math.cos(a);
  const n = Math.sin(a);
  h.wx = h.wx * c + rx * n;
  h.wy = h.wy * c + ry * n;
  h.wz = h.wz * c + rz * n;
  square(h);
}

function after(h: Head, course: Course) {
  const a = h.bank + h.roll;
  const c = Math.cos(a);
  const n = Math.sin(a);
  h.ux = h.wx * c + (h.fy * h.wz - h.fz * h.wy) * n;
  h.uy = h.wy * c + rightY(h) * n;
  h.uz = h.wz * c + (h.fx * h.wy - h.fy * h.wx) * n;
  const at = course.locate(h.x, h.z, h.s);
  h.s = at.s;
  h.l = at.l;
}
