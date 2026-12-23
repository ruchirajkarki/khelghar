/** The planet is carved out of simple shapes with rough skins. All distances in metres, positive outside. */
import { dot, type Frame, frameAt, len, type Noise, sub, type V3 } from "./math";

interface Common {
  /** How far the skin wanders, and over what length. */
  rough?: number;
  grain?: number;
  /** Squash the roughness into level beds, like layered rock. */
  beds?: boolean;
}
export type Shape = Common &
  (
    | { k: "ball"; c: V3; r: V3; f: Frame }
    | { k: "tube"; a: V3; b: V3; r: number; r2?: number }
    | { k: "box"; c: V3; h: V3; f: Frame; round?: number }
    /** Upright drum: r across, h half tall. */
    | { k: "drum"; c: V3; r: number; h: number; f: Frame }
    /** Shell of rock between two radii, everywhere round the planet. */
    | { k: "shell"; r0: number; r1: number }
  );

export const ball = (
  c: V3,
  rx: number,
  ry = rx,
  rz = rx,
  o: Common & { spin?: number } = {},
): Shape => ({
  k: "ball",
  c,
  r: [rx, ry, rz],
  f: frameAt(c, o.spin),
  ...o,
});
export const tube = (a: V3, b: V3, r: number, o: Common & { r2?: number } = {}): Shape => ({
  k: "tube",
  a,
  b,
  r,
  ...o,
});
export const box = (
  c: V3,
  h: V3,
  o: Common & { spin?: number; round?: number; f?: Frame } = {},
): Shape => ({ k: "box", c, h, f: o.f ?? frameAt(c, o.spin), ...o }) as Shape;
export const drum = (c: V3, r: number, h: number, o: Common & { f?: Frame } = {}): Shape =>
  ({ k: "drum", c, r, h, f: o.f ?? frameAt(c), ...o }) as Shape;

export function reach(s: Shape): { c: V3; r: number } {
  const pad = (s.rough ?? 0) * 1.3 + 3;
  switch (s.k) {
    case "ball":
      return { c: s.c, r: Math.max(...s.r) + pad };
    case "tube": {
      const c: V3 = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2, (s.a[2] + s.b[2]) / 2];
      return { c, r: len(sub(s.a, c)) + Math.max(s.r, s.r2 ?? 0) + pad };
    }
    case "box":
      return { c: s.c, r: len(s.h) + pad };
    case "drum":
      return { c: s.c, r: Math.hypot(s.r, s.h) + pad };
    case "shell":
      return { c: [0, 0, 0], r: s.r1 + pad };
  }
}

export function sdf(s: Shape, x: number, y: number, z: number): number {
  switch (s.k) {
    case "ball": {
      const px = x - s.c[0];
      const py = y - s.c[1];
      const pz = z - s.c[2];
      const { x: fx, y: fy, z: fz } = s.f;
      const a = (px * fx[0] + py * fx[1] + pz * fx[2]) / s.r[0];
      const b = (px * fy[0] + py * fy[1] + pz * fy[2]) / s.r[1];
      const c = (px * fz[0] + py * fz[1] + pz * fz[2]) / s.r[2];
      const k0 = Math.sqrt(a * a + b * b + c * c);
      const a1 = a / s.r[0];
      const b1 = b / s.r[1];
      const c1 = c / s.r[2];
      const k1 = Math.sqrt(a1 * a1 + b1 * b1 + c1 * c1);
      return k1 < 1e-6 ? -Math.min(...s.r) : (k0 * (k0 - 1)) / k1;
    }
    case "tube": {
      const bx = s.b[0] - s.a[0];
      const by = s.b[1] - s.a[1];
      const bz = s.b[2] - s.a[2];
      const px = x - s.a[0];
      const py = y - s.a[1];
      const pz = z - s.a[2];
      const l = bx * bx + by * by + bz * bz;
      let t = l > 0 ? (px * bx + py * by + pz * bz) / l : 0;
      t = t < 0 ? 0 : Math.min(t , 1);
      const r = s.r + ((s.r2 ?? s.r) - s.r) * t;
      const qx = px - bx * t;
      const qy = py - by * t;
      const qz = pz - bz * t;
      return Math.sqrt(qx * qx + qy * qy + qz * qz) - r;
    }
    case "box": {
      const p: V3 = [x - s.c[0], y - s.c[1], z - s.c[2]];
      const e = s.round ?? 0;
      const a = Math.abs(dot(p, s.f.x)) - s.h[0] + e;
      const b = Math.abs(dot(p, s.f.y)) - s.h[1] + e;
      const c = Math.abs(dot(p, s.f.z)) - s.h[2] + e;
      return (
        Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) +
        Math.min(Math.max(a, b, c), 0) -
        e
      );
    }
    case "drum": {
      const p: V3 = [x - s.c[0], y - s.c[1], z - s.c[2]];
      const a = Math.hypot(dot(p, s.f.x), dot(p, s.f.z)) - s.r;
      const b = Math.abs(dot(p, s.f.y)) - s.h;
      return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
    }
    case "shell": {
      const r = Math.hypot(x, y, z);
      return Math.max(r - s.r1, s.r0 - r);
    }
  }
}

/** The shape with its rough skin. */
export function skin(s: Shape, noise: Noise, x: number, y: number, z: number): number {
  const d = sdf(s, x, y, z);
  if (!s.rough || d > s.rough * 1.4 + 3) return d;
  const g = 1 / (s.grain ?? 9);
  let n: number;
  if (s.beds) {
    // Layered rock sticks out in shelves.
    const r = Math.hypot(x, y, z);
    const w = noise(x * g * 0.6, y * g * 0.6, z * g * 0.6);
    n = noise(r * 0.42 + w * 1.5, 7.3, w * 0.8) * 0.8 + w * 0.6;
  } else {
    n = noise(x * g, y * g, z * g) + 0.45 * noise(x * g * 2.3, y * g * 2.3, z * g * 2.3);
  }
  return d + n * s.rough;
}
