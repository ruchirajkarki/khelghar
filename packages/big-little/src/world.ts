/**
 * The solid world: boxes (turned about the upright), cylinders, and boxes with
 * a sloping top, on a ground given by a height function. The same shapes stop
 * a beetle-sized girl and a house-sized one.
 */

/** What a shape is like to touch. */
export const F = {
  /** Tiny hands can climb it. */
  CLIMB: 1,
  /** Everyone can climb it: ladders, ivy, nets. */
  LADDER: 2,
  /** Too small for a giant to notice: she brushes it aside. */
  MINOR: 4,
  /** Bounces whoever lands on it. */
  BOUNCE: 8,
  /** Slippery. */
  SLICK: 16,
  /** Slow and sticky. */
  STICKY: 32,
  /** The camera looks straight through it. */
  CLEAR: 64,
  /** Gives way under a slam, or when someone grows beneath it. */
  LOOSE: 128,
  /** No way up it, for anyone. */
  SHEER: 256,
} as const;

export type Kind = "box" | "cyl" | "slope";

export interface Shape {
  kind: Kind;
  x: number;
  z: number;
  /** Half sizes; hx is the radius of a cylinder. */
  hx: number;
  hz: number;
  /** Bottom and top. A slope's top runs from y1 at its -z end to y2 at its +z end. */
  y0: number;
  y1: number;
  y2: number;
  cos: number;
  sin: number;
  flags: number;
  /** What it is, for events and for art. */
  tag?: string;
  /** Moving shapes carry whoever stands on them. */
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  off?: boolean;
  /** Which part of the world it was built with. */
  area?: string;
}

export function box(
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  z0: number,
  z1: number,
  flags = 0,
  tag?: string,
): Shape {
  return {
    kind: "box",
    x: (x0 + x1) / 2,
    z: (z0 + z1) / 2,
    hx: Math.abs(x1 - x0) / 2,
    hz: Math.abs(z1 - z0) / 2,
    y0,
    y1,
    y2: y1,
    cos: 1,
    sin: 0,
    flags,
    tag,
    vx: 0,
    vy: 0,
    vz: 0,
    spin: 0,
  };
}

/** A box by its middle, size and turn (radians, anticlockwise from above). */
export function block(
  x: number,
  z: number,
  w: number,
  d: number,
  y0: number,
  y1: number,
  turn = 0,
  flags = 0,
  tag?: string,
): Shape {
  const s = box(x - w / 2, x + w / 2, y0, y1, z - d / 2, z + d / 2, flags, tag);
  s.cos = Math.cos(turn);
  s.sin = Math.sin(turn);
  return s;
}

export function cyl(
  x: number,
  z: number,
  r: number,
  y0: number,
  y1: number,
  flags = 0,
  tag?: string,
): Shape {
  const s = box(x - r, x + r, y0, y1, z - r, z + r, flags, tag);
  s.kind = "cyl";
  return s;
}

/** Its top runs from `top` at one end to `end` at the other, along the turned z. */
export function slope(
  x: number,
  z: number,
  w: number,
  d: number,
  y0: number,
  top: number,
  end: number,
  turn = 0,
  flags = 0,
  tag?: string,
): Shape {
  const s = block(x, z, w, d, y0, top, turn, flags, tag);
  s.kind = "slope";
  s.y2 = end;
  return s;
}

export const turnTo = (s: Shape, turn: number) => {
  s.cos = Math.cos(turn);
  s.sin = Math.sin(turn);
};

const lx = (s: Shape, x: number, z: number) => (x - s.x) * s.cos - (z - s.z) * s.sin;
const lz = (s: Shape, x: number, z: number) => (x - s.x) * s.sin + (z - s.z) * s.cos;

/** Height of the shape's top under (or nearest to) a point. */
export function topAt(s: Shape, x: number, z: number): number {
  if (s.kind !== "slope") return s.y1;
  const t = Math.min(1, Math.max(0, (lz(s, x, z) + s.hz) / (2 * s.hz)));
  return s.y1 + (s.y2 - s.y1) * t;
}

/** Whether a circle on the ground plan overlaps the shape's outline. */
export function overlaps(s: Shape, x: number, z: number, r: number): boolean {
  if (s.kind === "cyl") {
    const dx = x - s.x;
    const dz = z - s.z;
    const q = r + s.hx;
    return dx * dx + dz * dz < q * q;
  }
  const a = Math.abs(lx(s, x, z)) - s.hx;
  const b = Math.abs(lz(s, x, z)) - s.hz;
  if (a >= r || b >= r) return false;
  if (a <= 0 || b <= 0) return true;
  return a * a + b * b < r * r;
}

export interface Push {
  nx: number;
  nz: number;
  depth: number;
}
const push: Push = { nx: 0, nz: 0, depth: 0 };

/** The shortest way out of a shape for a circle, or null when it's clear. Reuses one object. */
export function pushOut(s: Shape, x: number, z: number, r: number): Push | null {
  if (s.kind === "cyl") {
    const dx = x - s.x;
    const dz = z - s.z;
    const d = Math.hypot(dx, dz);
    const depth = r + s.hx - d;
    if (depth <= 0) return null;
    push.nx = d > 1e-9 ? dx / d : 1;
    push.nz = d > 1e-9 ? dz / d : 0;
    push.depth = depth;
    return push;
  }
  const px = lx(s, x, z);
  const pz = lz(s, x, z);
  const qx = Math.min(s.hx, Math.max(-s.hx, px));
  const qz = Math.min(s.hz, Math.max(-s.hz, pz));
  let nx = px - qx;
  let nz = pz - qz;
  const d = Math.hypot(nx, nz);
  if (d > 1e-9) {
    if (d >= r) return null;
    nx /= d;
    nz /= d;
    push.depth = r - d;
  } else {
    const ax = s.hx - Math.abs(px);
    const az = s.hz - Math.abs(pz);
    if (ax < az) {
      nx = px < 0 ? -1 : 1;
      nz = 0;
      push.depth = ax + r;
    } else {
      nx = 0;
      nz = pz < 0 ? -1 : 1;
      push.depth = az + r;
    }
  }
  push.nx = nx * s.cos + nz * s.sin;
  push.nz = -nx * s.sin + nz * s.cos;
  return push;
}

/** Shapes that don't move, sorted into squares so only nearby ones are looked at. */
export class Grid {
  private cells = new Map<number, Shape[]>();
  private marks = new Map<Shape, number>();
  private mark = 0;

  constructor(
    readonly shapes: Shape[],
    readonly cell = 2,
  ) {
    for (const s of shapes) this.add(s);
  }

  private key(i: number, j: number) {
    return (i + 4096) * 8192 + (j + 4096);
  }

  private add(s: Shape) {
    const ex = Math.abs(s.hx * s.cos) + Math.abs(s.hz * s.sin);
    const ez = Math.abs(s.hx * s.sin) + Math.abs(s.hz * s.cos);
    const c = this.cell;
    for (let i = Math.floor((s.x - ex) / c); i <= Math.floor((s.x + ex) / c); i++)
      for (let j = Math.floor((s.z - ez) / c); j <= Math.floor((s.z + ez) / c); j++) {
        const k = this.key(i, j);
        const list = this.cells.get(k);
        if (list) list.push(s);
        else this.cells.set(k, [s]);
      }
    this.marks.set(s, 0);
  }

  near(x: number, z: number, r: number, out: Shape[]): Shape[] {
    const c = this.cell;
    const m = ++this.mark;
    const i1 = Math.floor((x + r) / c);
    const j1 = Math.floor((z + r) / c);
    for (let i = Math.floor((x - r) / c); i <= i1; i++)
      for (let j = Math.floor((z - r) / c); j <= j1; j++) {
        const list = this.cells.get(this.key(i, j));
        if (!list) continue;
        for (const s of list) {
          if (this.marks.get(s) === m) continue;
          this.marks.set(s, m);
          if (!s.off) out.push(s);
        }
      }
    return out;
  }
}

/** Water: a flat patch at height y, that may flow. */
export interface Water {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y: number;
  fx: number;
  fz: number;
  tag?: string;
}

/** Moving air, felt only by the light: a column, or a wide breeze. */
export interface Wind {
  x: number;
  z: number;
  r: number;
  y0: number;
  y1: number;
  ux: number;
  uy: number;
  uz: number;
  tag?: string;
}

export interface World {
  ground(x: number, z: number): number;
  grids: Grid[];
  movers: Shape[];
  waters: Water[];
  winds: Wind[];
  /** Nobody can leave this rectangle. */
  bounds: { x0: number; x1: number; z0: number; z1: number };
}

const found: Shape[] = [];
export function nearby(w: World, x: number, z: number, r: number): Shape[] {
  found.length = 0;
  for (const g of w.grids) g.near(x, z, r, found);
  for (const s of w.movers) if (!s.off && overlaps(s, x, z, r)) found.push(s);
  return found;
}

/**
 * How far a ball can travel from a point before touching something, up to
 * `far`. Used by the camera, so it marches in steps and may stop a little early.
 */
export function reach(
  w: World,
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  far: number,
  r: number,
  ignore: number,
): number {
  const list = nearby(w, x + (dx * far) / 2, z + (dz * far) / 2, far / 2 + r).slice();
  const n = 28;
  for (let i = 1; i <= n; i++) {
    const t = (far * i) / n;
    const px = x + dx * t;
    const py = y + dy * t;
    const pz = z + dz * t;
    if (py - r < w.ground(px, pz)) return (far * (i - 1)) / n;
    for (const s of list) {
      if (s.flags & ignore) continue;
      if (py + r > s.y0 && py - r < topAt(s, px, pz) && overlaps(s, px, pz, r))
        return (far * (i - 1)) / n;
    }
  }
  return far;
}
