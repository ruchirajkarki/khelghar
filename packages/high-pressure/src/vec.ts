/** Small vector helpers. Hot paths write into an existing vector. */

export interface Vec {
  x: number;
  y: number;
  z: number;
}

export const vec = (x = 0, y = 0, z = 0): Vec => ({ x, y, z });
export const copy = (o: Vec, a: Vec): Vec => {
  o.x = a.x;
  o.y = a.y;
  o.z = a.z;
  return o;
};
export const set = (o: Vec, x: number, y: number, z: number): Vec => {
  o.x = x;
  o.y = y;
  o.z = z;
  return o;
};
export const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;
export const len = (a: Vec) => Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
export const dist2 = (a: Vec, b: Vec) =>
  (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y) + (a.z - b.z) * (a.z - b.z);
export const dist = (a: Vec, b: Vec) => Math.sqrt(dist2(a, b));
export const flat = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z);
export const norm = (o: Vec): Vec => {
  const l = len(o) || 1;
  o.x /= l;
  o.y /= l;
  o.z /= l;
  return o;
};
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Move `a` towards `b` so that a share `k` a second is left behind, whatever the step. */
export const ease = (a: number, b: number, rate: number, dt: number) =>
  b + (a - b) * Math.exp(-rate * dt);
export const turnTo = (a: number, b: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};
/** The way a camera at this yaw and pitch looks. Yaw 0 looks along -z. */
export const aimOf = (yaw: number, pitch: number, o: Vec = vec()): Vec =>
  set(o, -Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

/** A small seeded random source (mulberry32). */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number) {
    return a + (b - a) * this.next();
  }
  int(n: number) {
    return Math.floor(this.next() * n);
  }
  pick<T>(a: readonly T[]): T {
    return a[this.int(a.length)];
  }
  shuffle<T>(a: T[]): T[] {
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}

export const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};
