/**
 * The planet as a grid of cells, made a block at a time when something first
 * looks at it. Each cell knows how deep in the ground it is and what the
 * ground is; loose water, lava and sand live in the same cells.
 */
import { MAT, type Mat } from "./materials";
import { clamp, type Noise, noiseFrom, type V3 } from "./math";
import { reach, type Shape, sdf, skin } from "./shapes";

/** Cell size in metres. */
export const CELL = 1.25;
export const BLOCK = 16;
const B2 = BLOCK * BLOCK;
const B3 = B2 * BLOCK;
/** Blocks along each side of the world. */
export const SIDE = 30;
/** Cells along each side. */
export const SPAN = SIDE * BLOCK;
const HALF = SPAN / 2;
/** Depth is kept in whole steps: 127 is 2.5 m in. */
const STEP = 127 / 2.5;

export const LOOSE = { none: 0, water: 1, lava: 2, sand: 3 } as const;
export type Loose = (typeof LOOSE)[keyof typeof LOOSE];

export type Feature =
  | { op: "cave"; s: Shape; mat?: Mat; skin?: number }
  | { op: "add"; s: Shape; mat: Mat }
  | { op: "mat"; s: Shape; mat: Mat }
  /** Fill open space inside the shape up to `level` metres from the middle of the planet. */
  | { op: "pool"; s: Shape; kind: Loose; level: number };

export interface Plan {
  seed: number;
  radius: number;
  /** Height of the land above `radius`. */
  land(x: number, y: number, z: number, noise: Noise): number;
  /** Ground by depth, before features. `r` is the distance from the middle. */
  layer(r: number, x: number, y: number, z: number, noise: Noise, land: number): Mat;
  features: Feature[];
}

export interface Block {
  key: number;
  /** Depth in the ground, positive inside. */
  d: Int8Array;
  m: Uint8Array;
  /** Loose stuff: how full, and of what. */
  w: Float32Array | null;
  t: Uint8Array | null;
  /** Differs from what the plan makes. */
  changed: boolean;
  /** Cells the current is working on: 0 asleep, else beats it has been still, plus one. */
  live?: Uint8Array;
}

/** Extra cells round a block that its surface is worked out from. */
export const MARGIN = 4;
export const WINDOW = BLOCK + 2 * MARGIN;
export interface Window {
  key: number;
  d: Int8Array;
  m: Uint8Array;
  w: Uint8Array;
  /** 1 when there is water about, 2 lava, 3 both. */
  loose: number;
}

export const blockKey = (x: number, y: number, z: number) => x + SIDE * (y + SIDE * z);
export const blockAt = (key: number): V3 => [
  key % SIDE,
  Math.floor(key / SIDE) % SIDE,
  Math.floor(key / (SIDE * SIDE)),
];
/** World position of a block's first cell. */
export const blockOrigin = (key: number): V3 => {
  const [x, y, z] = blockAt(key);
  return [(x * BLOCK - HALF) * CELL, (y * BLOCK - HALF) * CELL, (z * BLOCK - HALF) * CELL];
};
export const cellPos = (i: number): V3 => [
  ((i % SPAN) - HALF) * CELL,
  ((Math.floor(i / SPAN) % SPAN) - HALF) * CELL,
  (Math.floor(i / (SPAN * SPAN)) - HALF) * CELL,
];

export class Maker {
  private readonly noise: Noise;
  private readonly spots: { f: Feature; c: V3; r: number }[];
  constructor(readonly plan: Plan) {
    this.noise = noiseFrom(plan.seed);
    this.spots = plan.features.map((f) => ({ f, ...reach(f.s) }));
  }

  make(key: number): Block {
    const o = blockOrigin(key);
    const size = (BLOCK - 1) * CELL;
    const c: V3 = [o[0] + size / 2, o[1] + size / 2, o[2] + size / 2];
    const half = (size / 2) * Math.sqrt(3) + 0.1;
    const near = this.spots
      .filter(
        (s) =>
          Math.hypot(s.c[0] - c[0], s.c[1] - c[1], s.c[2] - c[2]) < s.r + half &&
          // Closer look: a long thin shape can be far off inside a big ball.
          sdf(s.f.s, c[0], c[1], c[2]) < half + (s.f.s.rough ?? 0) * 1.4 + 3,
      )
      .map((s) => s.f);
    const { plan, noise } = this;
    const d = new Int8Array(B3);
    const m = new Uint8Array(B3);
    let w: Float32Array | null = null;
    let t: Uint8Array | null = null;
    let i = 0;
    const plain = near.length === 0 && Math.hypot(c[0], c[1], c[2]) < plan.radius - 14 - half;
    for (let zi = 0; zi < BLOCK; zi++) {
      const z = o[2] + zi * CELL;
      for (let yi = 0; yi < BLOCK; yi++) {
        const y = o[1] + yi * CELL;
        for (let xi = 0; xi < BLOCK; xi++, i++) {
          const x = o[0] + xi * CELL;
          const r = Math.sqrt(x * x + y * y + z * z);
          if (plain) {
            d[i] = 127;
            m[i] = plan.layer(r, x, y, z, noise, plan.radius);
            continue;
          }
          let deep = 99;
          let land = plan.radius;
          if (r > plan.radius - 14) {
            land = plan.radius + plan.land(x, y, z, noise);
            deep = land - r;
          }
          if (deep < -4 && near.length === 0) {
            d[i] = -127;
            m[i] = plan.layer(r, x, y, z, noise, land);
            continue;
          }
          let mat = plan.layer(r, x, y, z, noise, land);
          for (const f of near) {
            if (f.op === "pool") continue;
            const e = skin(f.s, noise, x, y, z);
            if (f.op === "cave") {
              if (e < deep) deep = e;
              if (f.mat !== undefined && e < (f.skin ?? 2)) mat = f.mat;
            } else if (f.op === "add") {
              if (-e > deep) deep = -e;
              if (e < 0.9) mat = f.mat;
            } else if (e < 0) mat = f.mat;
          }
          d[i] = Math.round(clamp(deep * STEP, -127, 127));
          m[i] = mat;
          if (deep < CELL / 2) {
            for (const f of near) {
              if (f.op !== "pool" || r > f.level + CELL / 2 || sdf(f.s, x, y, z) > 0) continue;
              if (!w || !t) {
                w = new Float32Array(B3);
                t = new Uint8Array(B3);
              }
              w[i] = clamp(0.5 - deep / CELL, 0, 1) * clamp((f.level - r) / CELL + 0.5, 0, 1);
              t[i] = f.kind;
            }
          }
        }
      }
    }
    return { key, d, m, w, t, changed: false };
  }
}

export class Ground {
  readonly blocks: (Block | undefined)[] = new Array(SIDE ** 3);
  readonly maker: Maker;
  /** Blocks whose surface needs drawing again. */
  readonly dirty = new Set<number>();
  /** Told about every cell that changed, so loose stuff there wakes up. */
  onChange: ((cell: number) => void) | null = null;
  constructor(readonly plan: Plan) {
    this.maker = new Maker(plan);
  }

  get radius() {
    return this.plan.radius;
  }

  block(key: number): Block {
    let b = this.blocks[key];
    if (!b) {
      b = this.maker.make(key);
      this.blocks[key] = b;
    }
    return b;
  }
  /** Take in a block another thread made. */
  put(b: Block) {
    if (!this.blocks[b.key]) this.blocks[b.key] = b;
  }
  has(key: number) {
    return !!this.blocks[key];
  }

  /** The cell at whole-number grid coordinates. */
  static cell = (x: number, y: number, z: number) => x + SPAN * (y + SPAN * z);
  static inside = (x: number, y: number, z: number) =>
    x >= 1 && y >= 1 && z >= 1 && x < SPAN - 1 && y < SPAN - 1 && z < SPAN - 1;

  /** Depth in the ground of one cell, in metres, counting loose sand as ground. */
  depth(x: number, y: number, z: number): number {
    if (!Ground.inside(x, y, z)) return -2.5;
    const b = this.block(blockKey(x >> 4, y >> 4, z >> 4));
    const i = (x & 15) + BLOCK * ((y & 15) + BLOCK * (z & 15));
    const d = b.d[i] / STEP;
    if (b.t && b.w && b.t[i] === LOOSE.sand) return Math.max(d, (b.w[i] - 0.5) * CELL);
    return d;
  }

  /** Smooth depth in the ground anywhere: positive inside. */
  sample(px: number, py: number, pz: number): number {
    const gx = px / CELL + HALF;
    const gy = py / CELL + HALF;
    const gz = pz / CELL + HALF;
    const x = Math.floor(gx);
    const y = Math.floor(gy);
    const z = Math.floor(gz);
    const u = gx - x;
    const v = gy - y;
    const w = gz - z;
    if ((x & 15) < 15 && (y & 15) < 15 && (z & 15) < 15 && Ground.inside(x, y, z)) {
      // All eight corners in one block: the usual, quick way.
      const b = this.block(blockKey(x >> 4, y >> 4, z >> 4));
      if (!b.t) {
        const i = (x & 15) + BLOCK * ((y & 15) + BLOCK * (z & 15));
        const d = b.d;
        const a0 = d[i] + (d[i + 1] - d[i]) * u;
        const a1 = d[i + 16] + (d[i + 17] - d[i + 16]) * u;
        const a2 = d[i + 256] + (d[i + 257] - d[i + 256]) * u;
        const a3 = d[i + 272] + (d[i + 273] - d[i + 272]) * u;
        const c0 = a0 + (a1 - a0) * v;
        const c1 = a2 + (a3 - a2) * v;
        return (c0 + (c1 - c0) * w) / STEP;
      }
    }
    const l = (a: number, b: number, k: number) => a + (b - a) * k;
    return l(
      l(
        l(this.depth(x, y, z), this.depth(x + 1, y, z), u),
        l(this.depth(x, y + 1, z), this.depth(x + 1, y + 1, z), u),
        v,
      ),
      l(
        l(this.depth(x, y, z + 1), this.depth(x + 1, y, z + 1), u),
        l(this.depth(x, y + 1, z + 1), this.depth(x + 1, y + 1, z + 1), u),
        v,
      ),
      w,
    );
  }
  solid(p: V3) {
    return this.sample(p[0], p[1], p[2]);
  }

  /** Points out of the ground, into open space. */
  outward(p: V3, e = 0.7): V3 {
    const gx = this.sample(p[0] - e, p[1], p[2]) - this.sample(p[0] + e, p[1], p[2]);
    const gy = this.sample(p[0], p[1] - e, p[2]) - this.sample(p[0], p[1] + e, p[2]);
    const gz = this.sample(p[0], p[1], p[2] - e) - this.sample(p[0], p[1], p[2] + e);
    const l = Math.hypot(gx, gy, gz);
    if (l < 1e-6) {
      const r = Math.hypot(p[0], p[1], p[2]) || 1;
      return [p[0] / r, p[1] / r, p[2] / r];
    }
    return [gx / l, gy / l, gz / l];
  }

  private index(p: V3): [Block, number] | null {
    const x = Math.round(p[0] / CELL + HALF);
    const y = Math.round(p[1] / CELL + HALF);
    const z = Math.round(p[2] / CELL + HALF);
    if (!Ground.inside(x, y, z)) return null;
    return [
      this.block(blockKey(x >> 4, y >> 4, z >> 4)),
      (x & 15) + BLOCK * ((y & 15) + BLOCK * (z & 15)),
    ];
  }
  matAt(p: V3): Mat {
    const c = this.index(p);
    if (!c) return MAT.loam;
    if (c[0].t?.[c[1]] === LOOSE.sand) return MAT.sand;
    return c[0].m[c[1]] as Mat;
  }
  looseAt(p: V3): { kind: Loose; fill: number } {
    const c = this.index(p);
    if (!c?.[0].t || !c[0].w) return { kind: 0, fill: 0 };
    return { kind: c[0].t[c[1]] as Loose, fill: c[0].w[c[1]] };
  }

  /** First ground along a line, or -1. */
  ray(from: V3, dir: V3, far: number): number {
    let t = 0;
    for (let i = 0; i < 160 && t < far; i++) {
      const s = this.sample(from[0] + dir[0] * t, from[1] + dir[1] * t, from[2] + dir[2] * t);
      if (s > -0.05) return t;
      t += Math.max(0.2, Math.min(2, -s * 0.85));
    }
    return -1;
  }

  markCell(x: number, y: number, z: number, b: Block) {
    b.changed = true;
    this.dirty.add(b.key);
    // The surface of a block leans on its neighbours' first cells.
    const lx = x & 15;
    const ly = y & 15;
    const lz = z & 15;
    if (lx < 2 || ly < 2 || lz < 2 || lx > 14 || ly > 14 || lz > 14) {
      for (let k = lz < 2 ? -1 : 0; k <= (lz > 14 ? 1 : 0); k++)
        for (let j = ly < 2 ? -1 : 0; j <= (ly > 14 ? 1 : 0); j++)
          for (let i = lx < 2 ? -1 : 0; i <= (lx > 14 ? 1 : 0); i++) {
            const bx = (x >> 4) + i;
            const by = (y >> 4) + j;
            const bz = (z >> 4) + k;
            if (bx >= 0 && by >= 0 && bz >= 0 && bx < SIDE && by < SIDE && bz < SIDE)
              this.dirty.add(blockKey(bx, by, bz));
          }
    }
  }

  /** Go over every cell within r of the line a-b with its distance to it. */
  private around(
    a: V3,
    b: V3,
    r: number,
    fn: (b: Block, i: number, dist: number, x: number, y: number, z: number) => void,
  ) {
    const lo = [0, 1, 2].map((k) => Math.floor((Math.min(a[k], b[k]) - r) / CELL + HALF));
    const hi = [0, 1, 2].map((k) => Math.ceil((Math.max(a[k], b[k]) + r) / CELL + HALF));
    const bx = b[0] - a[0];
    const by = b[1] - a[1];
    const bz = b[2] - a[2];
    const l = bx * bx + by * by + bz * bz;
    for (let z = lo[2]; z <= hi[2]; z++)
      for (let y = lo[1]; y <= hi[1]; y++)
        for (let x = lo[0]; x <= hi[0]; x++) {
          if (!Ground.inside(x, y, z)) continue;
          const px = (x - HALF) * CELL - a[0];
          const py = (y - HALF) * CELL - a[1];
          const pz = (z - HALF) * CELL - a[2];
          let t = l > 0 ? (px * bx + py * by + pz * bz) / l : 0;
          t = t < 0 ? 0 : Math.min(t , 1);
          const e = Math.hypot(px - bx * t, py - by * t, pz - bz * t);
          if (e > r) continue;
          fn(
            this.block(blockKey(x >> 4, y >> 4, z >> 4)),
            (x & 15) + BLOCK * ((y & 15) + BLOCK * (z & 15)),
            e,
            x,
            y,
            z,
          );
        }
  }

  /** Cut a round-ended hole along a-b. Returns how much ground came out, in cells. */
  carve(a: V3, b: V3, r: number, force = false): number {
    let out = 0;
    this.around(a, b, r + 2.6, (k, i, e, x, y, z) => {
      if (k.m[i] === MAT.plate && !force) return;
      const want = Math.round(clamp((e - r) * STEP, -127, 127));
      let touched = false;
      if (want < k.d[i]) {
        if (k.d[i] > 0) out += (k.d[i] - Math.max(0, want)) / 127;
        k.d[i] = want;
        touched = true;
      }
      if (k.t && k.w && k.t[i] === LOOSE.sand && e < r) {
        out += k.w[i];
        k.w[i] = 0;
        k.t[i] = 0;
        touched = true;
      }
      if (touched) {
        this.markCell(x, y, z, k);
        this.onChange?.(Ground.cell(x, y, z));
      }
    });
    return out;
  }

  /** Pack ground into a ball. Pushes loose stuff out of the way by removing it. */
  fill(c: V3, r: number, mat: Mat, only?: Loose) {
    this.around(c, c, r + 1.8, (k, i, e, x, y, z) => {
      if (only !== undefined && !(k.t?.[i] === only && (k.w?.[i] ?? 0) > 0.05)) return;
      const want = Math.round(clamp((r - e) * STEP, -127, 127));
      if (want > k.d[i]) {
        k.d[i] = want;
        if (want > -30) k.m[i] = mat;
        if (k.w && k.t && want > 0) {
          k.w[i] = 0;
          k.t[i] = 0;
        }
        this.markCell(x, y, z, k);
        this.onChange?.(Ground.cell(x, y, z));
      }
    });
  }

  /** Fill the open cells of a ball with loose stuff. `still`: it stays put until something stirs it. */
  pour(c: V3, r: number, kind: Loose, still = false) {
    this.around(c, c, r, (k, i, _e, x, y, z) => {
      if (k.d[i] > -10) return;
      if (!k.w || !k.t) {
        k.w = new Float32Array(B3);
        k.t = new Uint8Array(B3);
      }
      if (k.t[i] && k.t[i] !== kind) return;
      k.t[i] = kind;
      k.w[i] = 1;
      this.markCell(x, y, z, k);
      if (!still) this.onChange?.(Ground.cell(x, y, z));
    });
  }

  /** Turn the loose stuff in one cell to stone. */
  harden(cell: number, mat: Mat) {
    const x = cell % SPAN;
    const y = Math.floor(cell / SPAN) % SPAN;
    const z = Math.floor(cell / (SPAN * SPAN));
    const b = this.block(blockKey(x >> 4, y >> 4, z >> 4));
    const i = (x & 15) + BLOCK * ((y & 15) + BLOCK * (z & 15));
    b.d[i] = Math.max(b.d[i], Math.round(CELL * 0.62 * STEP));
    b.m[i] = mat;
    if (b.w && b.t) {
      b.w[i] = 0;
      b.t[i] = 0;
    }
    this.markCell(x, y, z, b);
    this.onChange?.(cell);
  }
  touch(cell: number) {
    const x = cell % SPAN;
    const y = Math.floor(cell / SPAN) % SPAN;
    const z = Math.floor(cell / (SPAN * SPAN));
    this.markCell(x, y, z, this.block(blockKey(x >> 4, y >> 4, z >> 4)));
  }

  /** How much of a ball is ground, 0 to 1. */
  fullness(c: V3, r: number): number {
    let n = 0;
    let s = 0;
    this.around(c, c, r, (b, i) => {
      n++;
      if (b.d[i] > 0) s++;
    });
    return n ? s / n : 0;
  }

  /**
   * One block with a margin round it, for the surface maker. Cells run x
   * first, then y, then z. Empty when there can be no surface at all.
   */
  window(key: number): Window | null {
    const [bx, by, bz] = blockAt(key);
    const n = WINDOW;
    const d = new Int8Array(n ** 3);
    const m = new Uint8Array(n ** 3);
    const w = new Uint8Array(n ** 3);
    const x0 = bx * BLOCK - MARGIN;
    const y0 = by * BLOCK - MARGIN;
    const z0 = bz * BLOCK - MARGIN;
    let open = false;
    let shut = false;
    let loose = 0;
    for (let qz = Math.max(0, z0 >> 4); qz <= Math.min(SIDE - 1, (z0 + n - 1) >> 4); qz++)
      for (let qy = Math.max(0, y0 >> 4); qy <= Math.min(SIDE - 1, (y0 + n - 1) >> 4); qy++)
        for (let qx = Math.max(0, x0 >> 4); qx <= Math.min(SIDE - 1, (x0 + n - 1) >> 4); qx++) {
          const b = this.block(blockKey(qx, qy, qz));
          const z1 = Math.min(z0 + n, qz * 16 + 16);
          const y1 = Math.min(y0 + n, qy * 16 + 16);
          const x1 = Math.min(x0 + n, qx * 16 + 16);
          for (let z = Math.max(z0, qz * 16); z < z1; z++)
            for (let y = Math.max(y0, qy * 16); y < y1; y++) {
              const xs = Math.max(x0, qx * 16);
              let i = (xs & 15) + BLOCK * ((y & 15) + BLOCK * (z & 15));
              let o = xs - x0 + n * (y - y0 + n * (z - z0));
              for (let x = xs; x < x1; x++, i++, o++) {
                let e = b.d[i];
                m[o] = b.m[i];
                const k = b.t ? b.t[i] : 0;
                if (k && b.w) {
                  if (k === LOOSE.sand) {
                    e = Math.max(e, Math.round((Math.min(1, b.w[i]) - 0.5) * CELL * STEP));
                    if (e > -40) m[o] = MAT.sand;
                  } else {
                    loose |= k;
                    // The top bit says lava, the rest how full.
                    w[o] = Math.min(127, Math.round(b.w[i] * 100)) | (k === LOOSE.lava ? 128 : 0);
                  }
                }
                d[o] = e;
                if (e > 0) shut = true;
                else open = true;
              }
            }
        }
    if (!open || !shut) if (!loose) return null;
    return { key, d, m, w, loose };
  }

  /** Keep a copy of every changed block, to come back to. */
  snapshot(): Block[] {
    const out: Block[] = [];
    for (const b of this.blocks) {
      if (b?.changed)
        out.push({
          key: b.key,
          d: b.d.slice(),
          m: b.m.slice(),
          w: b.w?.slice() ?? null,
          t: b.t?.slice() ?? null,
          changed: true,
        });
    }
    return out;
  }
  restore(from: Block[]) {
    const keep = new Map(from.map((b) => [b.key, b]));
    for (let k = 0; k < this.blocks.length; k++) {
      const b = this.blocks[k];
      if (!b?.changed) continue;
      const old = keep.get(k);
      const src = old ?? this.maker.make(k);
      b.d.set(src.d);
      b.m.set(src.m);
      b.w = src.w?.slice() ?? null;
      b.t = src.t?.slice() ?? null;
      b.changed = !!old;
      const [x, y, z] = blockAt(k);
      for (let q = Math.max(0, z - 1); q <= Math.min(SIDE - 1, z + 1); q++)
        for (let j = Math.max(0, y - 1); j <= Math.min(SIDE - 1, y + 1); j++)
          for (let i = Math.max(0, x - 1); i <= Math.min(SIDE - 1, x + 1); i++)
            this.dirty.add(blockKey(i, j, q));
    }
  }
}
