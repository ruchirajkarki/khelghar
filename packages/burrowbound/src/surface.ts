/**
 * Turns a block of cells into something to draw: a smooth skin over the ground
 * and another over water and lava (naive surface nets). Runs in a worker in
 * the browser and straight in the tests.
 */
import { BLOCK, blockOrigin, CELL, MARGIN, WINDOW, type Window } from "./ground";

export interface Skin {
  /** Metres from the block's first cell. */
  position: Float32Array;
  normal: Int8Array;
  index: Uint16Array | Uint32Array;
}
export interface GroundSkin extends Skin {
  /** The up to four kinds of ground this block shows. */
  kinds: [number, number, number, number];
  /** How much of each kind, 0 to 255. */
  mix: Uint8Array;
  /** Shade from nearby ground, wetness, warmth, spare. */
  shade: Uint8Array;
}
export interface LiquidSkin extends Skin {
  lava: boolean;
}
export interface BlockSkin {
  key: number;
  origin: [number, number, number];
  ground: GroundSkin | null;
  water: LiquidSkin | null;
  lava: LiquidSkin | null;
}

const W = WINDOW;
const W2 = W * W;
const EDGE: [number, number][] = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];
const CORNER = [0, 1, W, W + 1, W2, W2 + 1, W2 + W, W2 + W + 1];
const slot = new Int32Array(W * W2);

interface Net {
  pos: number[];
  idx: number[];
  /** Window cell of each corner point. */
  cell: number[];
}

/** f is positive inside. Quads are made for edges whose first end lies in the block. */
function net(f: Float32Array | Int8Array): Net {
  const pos: number[] = [];
  const idx: number[] = [];
  const cell: number[] = [];
  const v = new Float32Array(8);
  const lo = MARGIN - 1;
  const hi = MARGIN + BLOCK;
  for (let z = lo; z < hi; z++)
    for (let y = lo; y < hi; y++)
      for (let x = lo; x < hi; x++) {
        const o = x + W * (y + W * z);
        let mask = 0;
        for (let k = 0; k < 8; k++) {
          v[k] = f[o + CORNER[k]];
          if (v[k] > 0) mask |= 1 << k;
        }
        if (mask === 0 || mask === 255) {
          slot[o] = -1;
          continue;
        }
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [a, b] of EDGE) {
          const va = v[a];
          const vb = v[b];
          if (va > 0 === vb > 0) continue;
          const t = va / (va - vb);
          sx += (a & 1) + ((b & 1) - (a & 1)) * t;
          sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          sz += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        slot[o] = cell.length;
        cell.push(o);
        pos.push(x - MARGIN + sx / n, y - MARGIN + sy / n, z - MARGIN + sz / n);
      }
  const step = [1, W, W2];
  for (let z = MARGIN; z < hi; z++)
    for (let y = MARGIN; y < hi; y++)
      for (let x = MARGIN; x < hi; x++) {
        const o = x + W * (y + W * z);
        const here = f[o] > 0;
        for (let a = 0; a < 3; a++) {
          if (here === f[o + step[a]] > 0) continue;
          const p = step[(a + 1) % 3];
          const q = step[(a + 2) % 3];
          const s0 = slot[o];
          const s1 = slot[o - p];
          const s2 = slot[o - p - q];
          const s3 = slot[o - q];
          if (s0 < 0 || s1 < 0 || s2 < 0 || s3 < 0) continue;
          // Split along the shorter way across, so ridges stay ridges.
          const d02 = far(pos, s0, s2);
          const d13 = far(pos, s1, s3);
          if (d02 <= d13) {
            if (here) idx.push(s0, s1, s2, s0, s2, s3);
            else idx.push(s0, s2, s1, s0, s3, s2);
          } else if (here) idx.push(s0, s1, s3, s1, s2, s3);
          else idx.push(s0, s3, s1, s1, s3, s2);
        }
      }
  return { pos, idx, cell };
}
const far = (p: number[], a: number, b: number) =>
  (p[a * 3] - p[b * 3]) ** 2 +
  (p[a * 3 + 1] - p[b * 3 + 1]) ** 2 +
  (p[a * 3 + 2] - p[b * 3 + 2]) ** 2;

/** Read the window between cells. Coordinates in cells from the block's first. */
function read(f: Float32Array | Int8Array, x: number, y: number, z: number): number {
  const gx = Math.min(W - 1.001, Math.max(0, x + MARGIN));
  const gy = Math.min(W - 1.001, Math.max(0, y + MARGIN));
  const gz = Math.min(W - 1.001, Math.max(0, z + MARGIN));
  const X = gx | 0;
  const Y = gy | 0;
  const Z = gz | 0;
  const u = gx - X;
  const v = gy - Y;
  const w = gz - Z;
  const o = X + W * (Y + W * Z);
  const a = f[o] + (f[o + 1] - f[o]) * u;
  const b = f[o + W] + (f[o + W + 1] - f[o + W]) * u;
  const c = f[o + W2] + (f[o + W2 + 1] - f[o + W2]) * u;
  const d = f[o + W2 + W] + (f[o + W2 + W + 1] - f[o + W2 + W]) * u;
  const e = a + (b - a) * v;
  const g = c + (d - c) * v;
  return e + (g - e) * w;
}

function finish(n: Net, f: Float32Array | Int8Array) {
  const count = n.cell.length;
  const position = new Float32Array(count * 3);
  const normal = new Int8Array(count * 4);
  for (let i = 0; i < count; i++) {
    const x = n.pos[i * 3];
    const y = n.pos[i * 3 + 1];
    const z = n.pos[i * 3 + 2];
    position[i * 3] = x * CELL;
    position[i * 3 + 1] = y * CELL;
    position[i * 3 + 2] = z * CELL;
    const e = 0.9;
    const a = read(f, x - e, y, z) - read(f, x + e, y, z);
    const b = read(f, x, y - e, z) - read(f, x, y + e, z);
    const c = read(f, x, y, z - e) - read(f, x, y, z + e);
    const l = Math.sqrt(a * a + b * b + c * c) || 1;
    normal[i * 4] = Math.round((a / l) * 127);
    normal[i * 4 + 1] = Math.round((b / l) * 127);
    normal[i * 4 + 2] = Math.round((c / l) * 127);
  }
  const index = count > 65535 ? new Uint32Array(n.idx) : new Uint16Array(n.idx);
  return { position, normal, index };
}

function liquid(win: Window, lava: boolean): LiquidSkin | null {
  const f = new Float32Array(W * W2);
  let any = false;
  const mine = (i: number) => win.w[i] !== 0 && win.w[i] >= 128 === lava;
  for (let i = 0; i < f.length; i++) {
    if (mine(i)) {
      f[i] = (win.w[i] & 127) / 100;
      any = true;
    }
  }
  if (!any) return null;
  // Let it run on into the walls, so no gap shows at the edge.
  const out = f.slice();
  const step = [1, -1, W, -W, W2, -W2];
  for (let i = W2; i < f.length - W2; i++) {
    if (f[i] > 0 || win.d[i] < -20) continue;
    let best = 0;
    for (const s of step) if (f[i + s] > best) best = f[i + s];
    out[i] = best;
  }
  for (let i = 0; i < out.length; i++) out[i] -= 0.3;
  const n = net(out);
  if (n.idx.length === 0) return null;
  return { ...finish(n, out), lava };
}

export function buildSkin(win: Window): BlockSkin {
  const origin = blockOrigin(win.key);
  let ground: GroundSkin | null = null;
  const n = net(win.d);
  if (n.idx.length > 0) {
    const base = finish(n, win.d);
    const count = n.cell.length;
    const tally = new Map<number, number>();
    const own: number[][] = [];
    for (let i = 0; i < count; i++) {
      const o = n.cell[i];
      const list: number[] = [];
      for (let k = 0; k < 8; k++) {
        const c = o + CORNER[k];
        if (win.d[c] > 0) {
          list.push(win.m[c]);
          tally.set(win.m[c], (tally.get(win.m[c]) ?? 0) + 1);
        }
      }
      own.push(list);
    }
    const top = [...tally.entries()].sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    const kinds: [number, number, number, number] = [
      top[0] ?? 0,
      top[1] ?? top[0] ?? 0,
      top[2] ?? top[0] ?? 0,
      top[3] ?? top[0] ?? 0,
    ];
    const mix = new Uint8Array(count * 4);
    const shade = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      const list = own[i];
      let known = 0;
      for (const m of list) {
        const k = top.indexOf(m);
        if (k < 4) {
          known++;
          mix[i * 4 + k] += 31;
        }
      }
      if (known === 0) mix[i * 4] = 255;
      const x = n.pos[i * 3];
      const y = n.pos[i * 3 + 1];
      const z = n.pos[i * 3 + 2];
      const a = base.normal[i * 4] / 127;
      const b = base.normal[i * 4 + 1] / 127;
      const c = base.normal[i * 4 + 2] / 127;
      // Open ground ahead of the surface should be as deep as it is far; what's missing is shade.
      let dark = 0;
      for (const [t, w] of [
        [1.1, 0.5],
        [2.2, 0.3],
        [3.4, 0.2],
      ]) {
        const open = (-read(win.d, x + a * t, y + b * t, z + c * t) * 2.5) / 127;
        dark += w * Math.max(0, Math.min(1, 1 - open / Math.min(2.4, t * CELL)));
      }
      shade[i * 4] = Math.round(255 * (1 - dark * 0.92));
      if (win.loose) {
        const o = n.cell[i];
        let wet = 0;
        let warm = 0;
        for (const s of [0, 1, W, W2, W + W2 + 1, -W2 * 2, W2 * 3, -W * 2, W * 3, -2, 3]) {
          const q = win.w[o + s];
          if (!q) continue;
          if (q >= 128) warm += 0.25;
          else wet += 0.34;
        }
        shade[i * 4 + 1] = Math.min(255, wet * 255);
        shade[i * 4 + 2] = Math.min(255, warm * 255);
      }
    }
    ground = { ...base, kinds, mix, shade };
  }
  return {
    key: win.key,
    origin,
    ground,
    water: win.loose & 1 ? liquid(win, false) : null,
    lava: win.loose & 2 ? liquid(win, true) : null,
  };
}
