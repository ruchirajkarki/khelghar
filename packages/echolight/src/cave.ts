/**
 * A cave: drawn as text, then rounded into rock you can fly past.
 *
 * Every character is a square TILE units wide. `#` is rock, everything else is
 * open. The text is melted into a smooth distance field (`sdf`, positive in
 * the open), and that one field is what the bat bumps into, what sound flows
 * through, what the pilot in the tests flies, and what the page draws.
 * World y points up, and row 0 is the top of the text.
 */
import { noise2 } from "./random";

export const TILE = 2;
/** Spacing of the field's nodes. */
export const STEP = 0.5;
const PER = TILE / STEP;
/** Tiles of rock added around every map. */
const PAD = 1;

export interface Point {
  x: number;
  y: number;
}

export type HunterKind = "snag" | "stalker" | "eel";

export interface Pool {
  /** Water surface height, and how far it stretches. */
  y: number;
  left: number;
  right: number;
  bottom: number;
}

export interface CavePlan {
  id: string;
  name: string;
  /** Shown once, while flying. */
  hint?: string;
  /** Loud calls allowed for the "soft voice" mark. */
  par: number;
  /** Which rock this is made of: changes only how it looks. */
  rock: "chalk" | "slate" | "rust" | "deep";
  map: readonly string[];
}

export interface Cave extends CavePlan {
  cols: number;
  rows: number;
  /** Size in world units. */
  width: number;
  height: number;
  /** Field nodes across and down. */
  nx: number;
  ny: number;
  /** Distance to the nearest rock, positive in the open. */
  sdf: Float32Array;
  /** 0 to 1: how mossy the walls here are. */
  moss: Float32Array;
  start: Point;
  exit: Point;
  pups: Point[];
  moths: Point[];
  perches: Point[];
  crystals: Point[];
  /** Loose stones, where they hang, and how far they fall. */
  stones: (Point & { floor: number; wet: boolean })[];
  drips: (Point & { floor: number; every: number; offset: number })[];
  hunters: (Point & { kind: HunterKind; pool: number })[];
  pools: Pool[];
}

const idle = (ch: string) => ch === "#";

/** Squared distance transform of one line (Felzenszwalb and Huttenlocher). */
function transform(f: Float64Array, n: number, out: Float64Array, v: Int32Array, z: Float64Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  for (let q = 1; q < n; q++) {
    let s = 0;
    do {
      const r = v[k];
      s = (f[q] + q * q - (f[r] + r * r)) / (2 * q - 2 * r);
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    out[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}

/** Distance, in nodes, from every node to the nearest one where `mask` is 1. */
function distances(mask: Uint8Array, w: number, h: number): Float64Array {
  const big = 1e9;
  const d = Float64Array.from(mask, (m) => (m ? 0 : big));
  const n = Math.max(w, h);
  const line = new Float64Array(n);
  const out = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) line[y] = d[y * w + x];
    transform(line, h, out, v, z);
    for (let y = 0; y < h; y++) d[y * w + x] = out[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) line[x] = d[y * w + x];
    transform(line, w, out, v, z);
    for (let x = 0; x < w; x++) d[y * w + x] = Math.sqrt(out[x]);
  }
  return d;
}

function blur(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const pass = (from: Float32Array, step: number, stride: number, n: number, lines: number) => {
    const to = new Float32Array(from.length);
    for (let l = 0; l < lines; l++) {
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let k = -r; k <= r; k++) {
          const at = Math.min(n - 1, Math.max(0, i + k));
          sum += from[l * stride + at * step];
        }
        to[l * stride + i * step] = sum / (2 * r + 1);
      }
    }
    return to;
  };
  let a = src;
  for (let i = 0; i < 2; i++) a = pass(pass(a, 1, w, w, h), w, 1, h, w);
  return a;
}

/** Bilinear lookup in one of the cave's fields. */
export function sample(cave: Cave, field: Float32Array, x: number, y: number): number {
  const fx = Math.min(cave.nx - 1.001, Math.max(0, x / STEP));
  const fy = Math.min(cave.ny - 1.001, Math.max(0, y / STEP));
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const u = fx - i;
  const v = fy - j;
  const at = j * cave.nx + i;
  return (
    (field[at] * (1 - u) + field[at + 1] * u) * (1 - v) +
    (field[at + cave.nx] * (1 - u) + field[at + cave.nx + 1] * u) * v
  );
}

export const clearance = (cave: Cave, x: number, y: number) => sample(cave, cave.sdf, x, y);

/** Which way is away from the rock. */
export function normalAt(cave: Cave, x: number, y: number): Point {
  const e = 0.4;
  const dx = clearance(cave, x + e, y) - clearance(cave, x - e, y);
  const dy = clearance(cave, x, y + e) - clearance(cave, x, y - e);
  const l = Math.hypot(dx, dy) || 1;
  return { x: dx / l, y: dy / l };
}

/** The pool whose water covers this spot, or -1. */
export function poolAt(cave: Cave, x: number, y: number): number {
  return cave.pools.findIndex(
    (p) => x >= p.left && x <= p.right && y <= p.y && y >= p.bottom - 0.5,
  );
}

/** Nothing but air in a straight line between two spots. */
export function clearLine(cave: Cave, a: Point, b: Point, radius = 0.1): boolean {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const n = Math.ceil(d / 0.3);
  for (let i = 0; i <= n; i++) {
    const t = n ? i / n : 0;
    if (clearance(cave, a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t) < radius) return false;
  }
  return true;
}

function drop(cave: Cave, x: number, y: number): { floor: number; wet: boolean } {
  let floor = y;
  while (floor > 0 && clearance(cave, x, floor) > 0.15) {
    floor -= 0.1;
    const pool = cave.pools.find((p) => x >= p.left && x <= p.right && Math.abs(p.y - floor) < 0.1);
    if (pool) return { floor: pool.y, wet: true };
  }
  return { floor, wet: false };
}

export function makeCave(plan: CavePlan): Cave {
  // A border of extra rock keeps every roof as rough as the rest.
  const side = "#".repeat(PAD);
  const wide = "#".repeat(plan.map[0].length + PAD * 2);
  const border = Array<string>(PAD).fill(wide);
  const map = [...border, ...plan.map.map((row) => side + row + side), ...border];
  const rows = map.length;
  const cols = Math.max(...map.map((r) => r.length));
  const charAt = (c: number, r: number) => map[r]?.[c] ?? "#";
  const nx = cols * PER + 1;
  const ny = rows * PER + 1;

  // Melt the squares at twice the field's detail, with a little wobble.
  const w = (nx - 1) * 2 + 1;
  const h = (ny - 1) * 2 + 1;
  const half = STEP / 2;
  const raw = new Float32Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const c = Math.floor((i * half + 0.001) / TILE);
      const r = rows - 1 - Math.floor((j * half + 0.001) / TILE);
      raw[j * w + i] = idle(charAt(c, r)) ? 1 : 0;
    }
  }
  const soft = blur(raw, w, h, 3);
  const solid = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = i * half;
      const y = j * half;
      const wobble = 0.2 * noise2(x * 0.42, y * 0.42, 7) + 0.1 * noise2(x * 1.1, y * 1.1, 3);
      const edge = i < 4 || j < 4 || i > w - 5 || j > h - 5;
      solid[j * w + i] = edge || soft[j * w + i] + wobble > 0.55 ? 1 : 0;
    }
  }
  const toRock = distances(solid, w, h);
  const toAir = distances(
    solid.map((s) => 1 - s),
    w,
    h,
  );
  const fine = new Float32Array(w * h);
  for (let i = 0; i < fine.length; i++) {
    fine[i] = (solid[i] ? 0.5 - toAir[i] : toRock[i] - 0.5) * half;
  }
  const smooth = blur(fine, w, h, 1);
  const sdf = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) sdf[j * nx + i] = smooth[j * 2 * w + i * 2];
  }

  const mossy = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const c = Math.floor((i * STEP + 0.001) / TILE);
      const r = rows - 1 - Math.floor((j * STEP + 0.001) / TILE);
      if (charAt(c, r) === "m") {
        // Moss grows on the rock around it too, so the walls show it.
        for (let dj = -2; dj <= 2; dj++) {
          for (let di = -2; di <= 2; di++) {
            const at = (j + dj) * nx + i + di;
            if (at >= 0 && at < mossy.length) mossy[at] = 1;
          }
        }
      }
    }
  }

  const cave: Cave = {
    ...plan,
    cols,
    rows,
    width: cols * TILE,
    height: rows * TILE,
    nx,
    ny,
    sdf,
    moss: blur(mossy, nx, ny, 1),
    start: { x: 0, y: 0 },
    exit: { x: 0, y: 0 },
    pups: [],
    moths: [],
    perches: [],
    crystals: [],
    stones: [],
    drips: [],
    hunters: [],
    pools: [],
  };

  // Water: runs of ~ side by side on the same row are one pool.
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wet = (cc: number, rr: number) => "~E".includes(charAt(cc, rr));
      if (!wet(c, r) || wet(c - 1, r) || wet(c, r - 1)) continue;
      let end = c;
      while (wet(end + 1, r)) end++;
      let deep = r;
      while (Array.from({ length: end - c + 1 }, (_, k) => c + k).some((cc) => wet(cc, deep + 1))) {
        deep++;
      }
      cave.pools.push({
        y: (rows - r) * TILE - 0.35,
        left: c * TILE - 0.6,
        right: (end + 1) * TILE + 0.6,
        bottom: (rows - 1 - deep) * TILE,
      });
    }
  }

  /** Slide a spot from its square's middle towards the rock (or out of it). */
  const settle = (x: number, y: number, gap: number, dir?: Point): Point => {
    let px = x;
    let py = y;
    for (let i = 0; i < 60; i++) {
      const d = clearance(cave, px, py) - gap;
      if (Math.abs(d) < 0.05) break;
      const n = normalAt(cave, px, py);
      const to = dir && d > 0 ? { x: -dir.x, y: -dir.y } : n;
      const s = Math.max(-0.3, Math.min(0.3, d));
      px -= to.x * s;
      py -= to.y * s;
    }
    return { x: px, y: py };
  };
  const up = { x: 0, y: 1 };

  let exit: Point | null = null;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = (c + 0.5) * TILE;
      const y = (rows - r - 0.5) * TILE;
      switch (charAt(c, r)) {
        case "M":
          cave.start = { x, y };
          break;
        case "X":
          exit = { x, y };
          break;
        case "P":
          cave.pups.push(settle(x, y, 0.55, up));
          break;
        case "o":
          cave.moths.push({ x, y });
          break;
        case "H":
          cave.perches.push(settle(x, y, 0.5, up));
          break;
        case "c":
          cave.crystals.push(settle(x, y, 0.3));
          break;
        case "S":
          cave.hunters.push({ ...settle(x, y, 0.35), kind: "snag", pool: -1 });
          break;
        case "L":
          cave.hunters.push({ x, y, kind: "stalker", pool: -1 });
          break;
        case "E": {
          const pool = poolAt(cave, x, y - 0.4);
          cave.hunters.push({ x, y: cave.pools[pool].y - 1.1, kind: "eel", pool });
          break;
        }
        case "r": {
          const at = settle(x, y, 0.45, up);
          cave.stones.push({ ...at, ...drop(cave, at.x, at.y - 0.6) });
          break;
        }
        case "d": {
          const at = settle(x, y, 0.2, up);
          cave.drips.push({
            ...at,
            floor: drop(cave, at.x, at.y - 0.4).floor,
            every: 4.5,
            offset: (cave.drips.length * 1.7) % 4.5,
          });
          break;
        }
      }
    }
  }
  cave.exit = exit ?? cave.start;
  return cave;
}
