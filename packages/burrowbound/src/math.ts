/** Small vector, turning and noise helpers. Vectors are plain arrays, changed in place where it matters. */

export type V3 = [number, number, number];
/** x, y, z, w */
export type Quat = [number, number, number, number];

export const v3 = (x = 0, y = 0, z = 0): V3 => [x, y, z];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
/** a + b * s */
export const mad = (a: V3, b: V3, s: number): V3 => [
  a[0] + b[0] * s,
  a[1] + b[1] * s,
  a[2] + b[2] * s,
];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const len = (a: V3) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
export const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a: V3): V3 => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const lerp3 = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
export const clamp = (x: number, lo: number, hi: number) => (x < lo ? lo : Math.min(x , hi));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Move a towards b by at most s. */
export const toward = (a: number, b: number, s: number) =>
  a < b ? Math.min(b, a + s) : Math.max(b, a - s);

export const qmul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const qaxis = (axis: V3, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
};
export const qnorm = (q: Quat): Quat => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
};
export const rotate = (q: Quat, v: V3): V3 => {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [
    v[0] + w * tx + y * tz - z * ty,
    v[1] + w * ty + z * tx - x * tz,
    v[2] + w * tz + x * ty - y * tx,
  ];
};
/** The turn whose -z looks along `ahead` with +y as near `up` as it can be. */
export function lookAlong(ahead: V3, up: V3): Quat {
  const z = norm(mul(ahead, -1));
  let x = cross(up, z);
  if (len(x) < 1e-4) x = cross(Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], z);
  x = norm(x);
  const y = cross(z, x);
  return fromAxes(x, y, z);
}
export function fromAxes(x: V3, y: V3, z: V3): Quat {
  const t = x[0] + y[1] + z[2];
  if (t > 0) {
    const s = 0.5 / Math.sqrt(t + 1);
    return [(y[2] - z[1]) * s, (z[0] - x[2]) * s, (x[1] - y[0]) * s, 0.25 / s];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]);
    return [0.25 * s, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]);
    return [(y[0] + x[1]) / s, 0.25 * s, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]);
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, 0.25 * s, (x[1] - y[0]) / s];
}

/** East, up and north at a place on the planet. `spin` turns east and north about up. */
export interface Frame {
  x: V3;
  y: V3;
  z: V3;
}
export function frameAt(p: V3, spin = 0): Frame {
  const y = len(p) < 1e-3 ? v3(0, 1, 0) : norm(p);
  const x0 = norm(cross(Math.abs(y[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1], y));
  const z0 = cross(x0, y);
  const c = Math.cos(spin);
  const s = Math.sin(spin);
  const x = add(mul(x0, c), mul(z0, s));
  return { x, y, z: cross(x, y) };
}
/** From local east/up/north offsets to a place. */
export const at = (o: V3, f: Frame, x: number, y: number, z: number): V3 => [
  o[0] + f.x[0] * x + f.y[0] * y + f.z[0] * z,
  o[1] + f.x[1] * x + f.y[1] * y + f.z[1] * z,
  o[2] + f.x[2] * x + f.y[2] * y + f.z[2] * z,
];

/** A repeatable stream of numbers in [0, 1). */
export function randomFrom(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export type Random = ReturnType<typeof randomFrom>;

/** Smooth noise, about -1 to 1. */
export type Noise = (x: number, y: number, z: number) => number;
export function noiseFrom(seed: number): Noise {
  const r = randomFrom(seed);
  const p = new Uint8Array(512);
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const g = (h: number, x: number, y: number, z: number) => {
    const k = h & 15;
    const u = k < 8 ? x : y;
    const v = k < 4 ? y : k === 12 || k === 14 ? x : z;
    return ((k & 1) === 0 ? u : -u) + ((k & 2) === 0 ? v : -v);
  };
  return (x, y, z) => {
    const fx = Math.floor(x);
    const fy = Math.floor(y);
    const fz = Math.floor(z);
    const X = fx & 255;
    const Y = fy & 255;
    const Z = fz & 255;
    const a = x - fx;
    const b = y - fy;
    const c = z - fz;
    const u = a * a * a * (a * (a * 6 - 15) + 10);
    const v = b * b * b * (b * (b * 6 - 15) + 10);
    const w = c * c * c * (c * (c * 6 - 15) + 10);
    const A = p[X] + Y;
    const AA = p[A] + Z;
    const AB = p[A + 1] + Z;
    const B = p[X + 1] + Y;
    const BA = p[B] + Z;
    const BB = p[B + 1] + Z;
    const l = (s: number, t: number, k: number) => s + k * (t - s);
    return l(
      l(
        l(g(p[AA], a, b, c), g(p[BA], a - 1, b, c), u),
        l(g(p[AB], a, b - 1, c), g(p[BB], a - 1, b - 1, c), u),
        v,
      ),
      l(
        l(g(p[AA + 1], a, b, c - 1), g(p[BA + 1], a - 1, b, c - 1), u),
        l(g(p[AB + 1], a, b - 1, c - 1), g(p[BB + 1], a - 1, b - 1, c - 1), u),
        v,
      ),
      w,
    );
  };
}
