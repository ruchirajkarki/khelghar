/**
 * The sand. A land is a square of heights that repeats for ever in both
 * directions, so nobody reaches an edge. It is read through a smooth spline,
 * the same one the picture uses, so what you see is what you ride on.
 */
import { clamp, lerp, random, smooth, type V3 } from "./maths";

/** Cells along one side, metres in a cell, and metres before it repeats. */
export const GRID = 512;
export const CELL = 4;
export const WORLD = GRID * CELL;
const MASK = GRID - 1;

/** What the ground is made of. */
export const SAND = 0;
/** Fused by lightning: fast, slippery, hard to land on. */
export const GLASS = 1;
/** Loose sand a board sinks into. */
export const SINK = 2;
/** Bare rock and old brick. */
export const ROCK = 3;

export type Style =
  | "open"
  | "glass"
  | "night"
  | "canyon"
  | "storm"
  | "sleeper"
  | "sinks"
  | "chasms"
  | "blockade"
  | "city"
  | "camp";

/** A stretch of a crossing that a board can't get over. */
export interface Band {
  from: number;
  to: number;
}

export interface LandSpec {
  style: Style;
  seed: number;
  /** Dune height and how close together they stand. 1 is usual. */
  tall?: number;
  tight?: number;
  /** Where the sand sinks or falls away, along x. */
  bands?: readonly Band[];
}

/** A slow wave through the whole ground: something breathing. */
export interface Swell {
  height: number;
  /** Whole waves across the world, along x and z, so it still repeats. */
  nx: number;
  nz: number;
  /** Seconds for one breath. */
  period: number;
}

/** A solid thing standing in the sand: an upright post, thicker at the foot if `lean` is set. */
export interface Post {
  x: number;
  z: number;
  /** Radius to stay out of. */
  r: number;
  /** Height above the sand; you can fly over it. */
  top: number;
  kind: "rib" | "tower" | "pillar" | "rock" | "wall" | "shard" | "iron";
  /** Which way it faces. */
  yaw: number;
  /** Ribs arch over: the way the top leans, and how high the arch is where you pass. */
  lean?: number;
  gone?: boolean;
}

// --- Smooth noise that repeats every `n` cells ---------------------------------

function lattice(n: number, seed: number): Float32Array {
  const r = random(seed);
  const a = new Float32Array(n * n);
  for (let i = 0; i < a.length; i++) a[i] = r() * 2 - 1;
  return a;
}

function spline(a: Float32Array, n: number, x: number, z: number): number {
  const m = n - 1;
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = x - i;
  const v = z - j;
  const w0 = ((1 - u) * (1 - u) * (1 - u)) / 6;
  const w1 = (3 * u * u * u - 6 * u * u + 4) / 6;
  const w3 = (u * u * u) / 6;
  const w2 = 1 - w0 - w1 - w3;
  const t0 = ((1 - v) * (1 - v) * (1 - v)) / 6;
  const t1 = (3 * v * v * v - 6 * v * v + 4) / 6;
  const t3 = (v * v * v) / 6;
  const t2 = 1 - t0 - t1 - t3;
  const i0 = (i - 1) & m;
  const i1 = i & m;
  const i2 = (i + 1) & m;
  const i3 = (i + 2) & m;
  const r0 = ((j - 1) & m) * n;
  const r1 = (j & m) * n;
  const r2 = ((j + 1) & m) * n;
  const r3 = ((j + 2) & m) * n;
  return (
    t0 * (w0 * a[r0 + i0] + w1 * a[r0 + i1] + w2 * a[r0 + i2] + w3 * a[r0 + i3]) +
    t1 * (w0 * a[r1 + i0] + w1 * a[r1 + i1] + w2 * a[r1 + i2] + w3 * a[r1 + i3]) +
    t2 * (w0 * a[r2 + i0] + w1 * a[r2 + i1] + w2 * a[r2 + i2] + w3 * a[r2 + i3]) +
    t3 * (w0 * a[r3 + i0] + w1 * a[r3 + i1] + w2 * a[r3 + i2] + w3 * a[r3 + i3])
  );
}

/** One dune seen from the side: a long back, a sharp brink, a steep slip face. 0..1 in, 0..1 out. */
function dune(phase: number, brink: number): number {
  const t = phase - Math.floor(phase);
  if (t < brink) {
    const u = t / brink;
    // Firm rise that steepens in the middle and flattens to the brink.
    return u * u * (3 - 2 * u) * 0.55 + u * 0.45;
  }
  const u = (t - brink) / (1 - brink);
  return (1 - u) * (1 - u) * (1 + u * 0.9);
}

/** The way through the rib canyon at x, and through a crossing. It meets itself where the world repeats. */
export function wayAt(style: Style, x: number): number {
  const a = (x / WORLD) * Math.PI * 2;
  if (style === "canyon")
    return Math.sin(a * 2) * 92 + Math.sin(a * 5 + 1.3) * 26 + Math.sin(a * 3 + 0.4) * 34;
  return Math.sin(a * 2 + 0.6) * 44 + Math.sin(a * 5) * 12;
}

/** Middle and size of the storm. */
export const EYE = { x: WORLD / 2, z: WORLD / 2, r: 250 };

export class Land {
  readonly spec: LandSpec;
  /** Heights, row by row along z. */
  readonly grid = new Float32Array(GRID * GRID);
  readonly ground = new Uint8Array(GRID * GRID);
  readonly posts: Post[] = [];
  /** Posts by 32 m square, for quick looking up. */
  private near = new Map<number, Post[]>();
  swell: Swell | null = null;
  /** Breaths taken so far. */
  phase = 0;

  constructor(spec: LandSpec) {
    this.spec = spec;
    for (const _ of this.build()) {
      // Run it all at once.
    }
  }

  /** The heights, a few rows at a time. */
  private *build() {
    const { style, seed } = this.spec;
    const tall = this.spec.tall ?? 1;
    const tight = this.spec.tight ?? 1;
    const broad = lattice(8, seed);
    const mid = lattice(16, seed + 1);
    const small = lattice(64, seed + 2);
    const tiny = lattice(128, seed + 3);
    // Whole waves across the world, so dunes meet themselves at the edge.
    const big = Math.max(4, Math.round(8 * tight));
    const lesser = Math.max(8, Math.round(21 * tight));
    for (let j = 0; j < GRID; j++) {
      const v = j / GRID;
      for (let i = 0; i < GRID; i++) {
        const u = i / GRID;
        const x = i * CELL;
        const z = j * CELL;
        const b = spline(broad, 8, u * 8, v * 8);
        const m = spline(mid, 16, u * 16, v * 16);
        const s = spline(small, 64, u * 64, v * 64);
        const f = spline(tiny, 128, u * 128, v * 128);
        // Two winds: the big dunes run across x, the lesser ones at a slant.
        const p1 = u * big + v + b * 1.15 + m * 0.42;
        const p2 = u * lesser - v * Math.round(lesser * 0.4) + b * 1.9 + m * 0.9;
        const swellUp = clamp(0.72 + b * 0.75 + m * 0.35, 0.12, 1.35);
        let h = dune(p1, 0.68) * 25 * swellUp + dune(p2, 0.62) * 5.2 * clamp(0.8 - m, 0.2, 1.4);
        h += s * 1.5 + f * 0.35 + b * 5;
        let g = SAND;
        if (style === "glass") {
          h =
            dune(p1, 0.62) * 29 * swellUp +
            dune(p2, 0.6) * 5 * clamp(0.8 - m, 0.2, 1.4) +
            s * 1.3 +
            b * 5;
          if (m + s * 0.9 > 0.42) g = GLASS;
        } else if (style === "night") {
          h = h * 0.62 + b * 6;
        } else if (style === "canyon") {
          const off = z - WORLD / 2 - wayAt(style, x);
          const wall = smooth(40, 118, Math.abs(off));
          h =
            h * lerp(0.2, 0.55, wall) +
            wall * (46 + 26 * b) -
            4 +
            (off / 40) ** 2 * 1.6 * (1 - wall);
        } else if (style === "storm") {
          const d = Math.hypot(x - EYE.x, z - EYE.z);
          const ring = smooth(EYE.r * 1.35, EYE.r * 2.1, d);
          const mouth = 1 - smooth(40, EYE.r * 1.1, d);
          h = h * lerp(0.42, 1, ring) + ring * 22 - mouth * 11;
        } else if (style === "sleeper") {
          h = h * 0.5 + spline(broad, 8, u * 8 + 3.3, v * 8 + 1.7) * 13;
        } else if (style === "city") {
          h = h * 0.6;
        } else if (style === "camp") {
          const d = Math.hypot(x - WORLD / 2, z - WORLD / 2);
          h = h * smooth(34, 190, d) + smooth(24, 130, d) * 5 - (1 - smooth(6, 17, d)) * 2.2;
        }
        // Crossings keep their way a little lower and clearer than the land round it.
        for (const band of this.spec.bands ?? []) {
          const inside =
            smooth(band.from - 34, band.from + 10, x) * (1 - smooth(band.to - 10, band.to + 34, x));
          if (style === "sinks") {
            h = lerp(h, 1.2 + s * 0.9 + b * 2, inside);
            if (x > band.from && x < band.to) g = SINK;
          } else if (style === "chasms") {
            const cut =
              smooth(band.from - 3, band.from + 5, x) * (1 - smooth(band.to - 5, band.to + 3, x));
            const lip =
              smooth(band.from - 70, band.from - 5, x) * (1 - smooth(band.to + 5, band.to + 70, x));
            h = lerp(h, 12 + b * 2, lip) - cut * 60;
            if (cut > 0.02) g = ROCK;
          } else if (style === "city") {
            h = lerp(h, 2 + b * 3 + s * 0.8, inside);
          }
        }
        this.grid[j * GRID + i] = h * tall;
        this.ground[j * GRID + i] = g;
      }
      yield j;
    }
  }

  // --- Reading it ----------------------------------------------------------------

  /** Height of the sand, with the breathing. */
  height(x: number, z: number): number {
    return spline(this.grid, GRID, x / CELL, z / CELL) + this.lift(x, z);
  }

  /** How far the breathing lifts this spot just now. */
  lift(x: number, z: number): number {
    const s = this.swell;
    if (!s) return 0;
    const a = ((x * s.nx + z * s.nz) / WORLD - this.phase) * Math.PI * 2;
    return Math.sin(a) * s.height;
  }

  /** Which way is up here. */
  normal(o: V3, x: number, z: number): V3 {
    const e = 0.7;
    const dx = (this.height(x + e, z) - this.height(x - e, z)) / (2 * e);
    const dz = (this.height(x, z + e) - this.height(x, z - e)) / (2 * e);
    const l = 1 / Math.sqrt(dx * dx + dz * dz + 1);
    o.x = -dx * l;
    o.y = l;
    o.z = -dz * l;
    return o;
  }

  /** Height averaged over a patch, which is all a big animal feels. */
  broad(x: number, z: number, r = 7): number {
    return (
      (this.height(x, z) * 2 +
        this.height(x + r, z) +
        this.height(x - r, z) +
        this.height(x, z + r) +
        this.height(x, z - r)) /
      6
    );
  }

  under(x: number, z: number): number {
    return this.ground[
      (Math.floor(z / CELL + 0.5) & MASK) * GRID + (Math.floor(x / CELL + 0.5) & MASK)
    ];
  }

  // --- Things standing in it ---------------------------------------------------

  private key(x: number, z: number) {
    return (Math.floor(z / 32) & 63) * 64 + (Math.floor(x / 32) & 63);
  }

  addPost(p: Post) {
    this.posts.push(p);
    const reach = Math.ceil(p.r / 32);
    for (let i = -reach; i <= reach; i++) {
      for (let j = -reach; j <= reach; j++) {
        const k = this.key(p.x + i * 32, p.z + j * 32);
        const list = this.near.get(k);
        if (list) {
          if (!list.includes(p)) list.push(p);
        } else this.near.set(k, [p]);
      }
    }
  }

  /** The first solid thing within r of a spot, below its top. */
  hit(x: number, y: number, z: number, r: number): Post | null {
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const list = this.near.get(this.key(x + i * r, z + j * r));
        if (!list) continue;
        for (const p of list) {
          if (p.gone) continue;
          const dx = apart(x, p.x);
          const dz = apart(z, p.z);
          const reach = r + p.r;
          if (dx * dx + dz * dz < reach * reach && y < this.height(p.x, p.z) + p.top) return p;
        }
      }
    }
    return null;
  }
}

/** The short way from b to a in a world that repeats. */
export function apart(a: number, b: number): number {
  const d = (a - b) % WORLD;
  return d > WORLD / 2 ? d - WORLD : d < -WORLD / 2 ? d + WORLD : d;
}
