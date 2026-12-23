/** Small numbers and vectors. Vectors are changed in place so a ride makes no garbage. */

export interface V3 {
  x: number;
  y: number;
  z: number;
}

export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });

export function set(o: V3, x: number, y: number, z: number): V3 {
  o.x = x;
  o.y = y;
  o.z = z;
  return o;
}

export const copy = (o: V3, a: V3): V3 => set(o, a.x, a.y, a.z);
export const dot = (a: V3, b: V3) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: V3) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const flat = (a: V3) => Math.sqrt(a.x * a.x + a.z * a.z);
export const gap = (a: V3, b: V3) => Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2);
export const flatGap = (a: V3, b: V3) => Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);

export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : x > hi ? hi : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function smooth(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Moves a towards b by at most step. */
export const toward = (a: number, b: number, step: number) =>
  a < b ? Math.min(b, a + step) : Math.max(b, a - step);

/** How much of the way to go in dt when easing at `rate` a second. */
export const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);

/** An angle brought into -PI..PI. */
export function wrap(a: number): number {
  let x = a % (Math.PI * 2);
  if (x > Math.PI) x -= Math.PI * 2;
  if (x < -Math.PI) x += Math.PI * 2;
  return x;
}

/** Yaw 0 looks along +x, a quarter turn along +z. Steering right makes it grow. */
export const yawOf = (x: number, z: number) => Math.atan2(z, x);

export type Random = () => number;

/** A repeatable stream of numbers from 0 to 1 (mulberry32). */
export function random(seed: number): Random {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
