/** Small vector and quaternion helpers. Functions write into `out` so the hot loops make no garbage. */

export interface V3 {
  x: number;
  y: number;
  z: number;
}
export interface Quat extends V3 {
  w: number;
}

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const quat = (): Quat => ({ x: 0, y: 0, z: 0, w: 1 });
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => t * t * (3 - 2 * t);
/** Fraction to move towards a target this step, for a rate per second. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

export function set(o: V3, x: number, y: number, z: number): V3 {
  o.x = x;
  o.y = y;
  o.z = z;
  return o;
}
export const copy = (o: V3, a: V3) => set(o, a.x, a.y, a.z);
export const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: V3) => Math.sqrt(dot(a, a));
export const flat = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z);
export function cross(o: V3, a: V3, b: V3): V3 {
  return set(o, a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}
export function norm(o: V3): V3 {
  const l = len(o) || 1;
  return set(o, o.x / l, o.y / l, o.z / l);
}
export function mixV(o: V3, a: V3, b: V3, t: number): V3 {
  return set(o, lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
}

export const wrap = (a: number) => {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
};
export function turnTo(from: number, to: number, max: number) {
  return wrap(from + clamp(wrap(to - from), -max, max));
}

export function setQ(o: Quat, x: number, y: number, z: number, w: number): Quat {
  o.x = x;
  o.y = y;
  o.z = z;
  o.w = w;
  return o;
}
export const copyQ = (o: Quat, a: Quat) => setQ(o, a.x, a.y, a.z, a.w);
export function mulQ(o: Quat, a: Quat, b: Quat): Quat {
  return setQ(
    o,
    a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  );
}
export function normQ(o: Quat): Quat {
  const l = Math.hypot(o.x, o.y, o.z, o.w) || 1;
  return setQ(o, o.x / l, o.y / l, o.z / l, o.w / l);
}
export function rotate(o: V3, q: Quat, x: number, y: number, z: number): V3 {
  const tx = 2 * (q.y * z - q.z * y);
  const ty = 2 * (q.z * x - q.x * z);
  const tz = 2 * (q.x * y - q.y * x);
  return set(
    o,
    x + q.w * tx + q.y * tz - q.z * ty,
    y + q.w * ty + q.z * tx - q.x * tz,
    z + q.w * tz + q.x * ty - q.y * tx,
  );
}
/** Yaw, then pitch, then roll (yaw outermost). */
export function euler(o: Quat, yaw: number, pitch: number, roll: number): Quat {
  const cy = Math.cos(yaw / 2);
  const sy = Math.sin(yaw / 2);
  const cp = Math.cos(pitch / 2);
  const sp = Math.sin(pitch / 2);
  const cr = Math.cos(roll / 2);
  const sr = Math.sin(roll / 2);
  return setQ(
    o,
    cy * sp * cr + sy * cp * sr,
    sy * cp * cr - cy * sp * sr,
    cy * cp * sr - sy * sp * cr,
    cy * cp * cr + sy * sp * sr,
  );
}
/** The rotation whose +Y is `up` and whose +Z is as near `face` as it can be. */
const X = v3();
const Y = v3();
const Z = v3();
export function basis(o: Quat, up: V3, face: V3): Quat {
  norm(copy(Y, up));
  cross(X, Y, face);
  if (dot(X, X) < 1e-6)
    cross(X, Y, Math.abs(Y.x) < 0.9 ? { x: 1, y: 0, z: 0 } : { x: 0, y: 0, z: 1 });
  norm(X);
  cross(Z, X, Y);
  const m00 = X.x;
  const m11 = Y.y;
  const m22 = Z.z;
  const t = m00 + m11 + m22;
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    return setQ(o, (Y.z - Z.y) * s, (Z.x - X.z) * s, (X.y - Y.x) * s, 0.25 / s);
  }
  if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    return setQ(o, 0.25 * s, (Y.x + X.y) / s, (Z.x + X.z) / s, (Y.z - Z.y) / s);
  }
  if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    return setQ(o, (Y.x + X.y) / s, 0.25 * s, (Z.y + Y.z) / s, (Z.x - X.z) / s);
  }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
  return setQ(o, (Z.x + X.z) / s, (Z.y + Y.z) / s, 0.25 * s, (X.y - Y.x) / s);
}
export function slerp(o: Quat, a: Quat, b: Quat, t: number): Quat {
  const s = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
  setQ(
    o,
    lerp(a.x, b.x * s, t),
    lerp(a.y, b.y * s, t),
    lerp(a.z, b.z * s, t),
    lerp(a.w, b.w * s, t),
  );
  return normQ(o);
}

/** A small seeded random number generator (mulberry32). */
export type Rng = () => number;
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = <T>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)];
export const seedOf = (text: string) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};
