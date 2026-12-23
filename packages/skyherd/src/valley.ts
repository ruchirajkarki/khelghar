/**
 * The valley: x runs east 0..2048 m, z south 0..4096 m, y is up. Heights are
 * baked by `apps/web/scripts/art/skyherd/valley.py` into `valley.bin`, which the
 * rules and the picture both read, so what you see is what you bump into.
 */
import type { Point, Spot } from "./maths";

export const COLS = 513;
export const ROWS = 1025;
export const CELL = 4;
export const WIDTH = 2048;
export const LENGTH = 4096;
/** The sea of clouds the valley stands in. */
export const SEA = -60;
const LOW = -120;
const STEP = 1 / 48;

export type LakeName = "tarn" | "mirror" | "pan";

export interface Lake extends Spot {
  name: LakeName;
  rx: number;
  rz: number;
  level: number;
}

/** Same numbers as LAKES in valley.py. */
export const LAKES: readonly Lake[] = [
  { name: "tarn", x: 1010, z: 430, rx: 92, rz: 74, level: 480 },
  { name: "mirror", x: 900, z: 1630, rx: 150, rz: 118, level: 362 },
  { name: "pan", x: 985, z: 3470, rx: 250, rz: 190, level: 209 },
];

/** The unpacked bytes of valley.bin as metres. */
export function readHeights(raw: Uint8Array): Float32Array {
  const n = COLS * ROWS;
  if (raw.length !== n * 2) throw new Error(`valley.bin holds ${raw.length} bytes`);
  const q = new Int32Array(n);
  const out = new Float32Array(n);
  for (let j = 0, k = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++, k++) {
      const zig = raw[k] | (raw[k + n] << 8);
      const miss = (zig >>> 1) ^ -(zig & 1);
      let guess = 0;
      if (i && j) guess = q[k - 1] + q[k - COLS] - q[k - COLS - 1];
      else if (i) guess = q[k - 1];
      else if (j) guess = q[k - COLS];
      q[k] = (guess + miss) & 65535;
      out[k] = q[k] * STEP + LOW;
    }
  }
  return out;
}

export class Valley {
  constructor(readonly heights: Float32Array) {}

  /** Height of the ground, whatever water lies on it. */
  ground(x: number, z: number): number {
    const u = x / CELL;
    const v = z / CELL;
    if (!(u >= 0 && v >= 0 && u < COLS - 1 && v < ROWS - 1)) return LOW;
    const i = u | 0;
    const j = v | 0;
    const a = u - i;
    const b = v - j;
    const h = this.heights;
    const k = j * COLS + i;
    return (
      (h[k] * (1 - a) + h[k + 1] * a) * (1 - b) + (h[k + COLS] * (1 - a) + h[k + COLS + 1] * a) * b
    );
  }

  /** Which way the ground faces, into `out`. */
  normal(x: number, z: number, out: Point): Point {
    const e = 6;
    const dx = this.ground(x + e, z) - this.ground(x - e, z);
    const dz = this.ground(x, z + e) - this.ground(x, z - e);
    const l = Math.hypot(dx, 2 * e, dz);
    out.x = -dx / l;
    out.y = (2 * e) / l;
    out.z = -dz / l;
    return out;
  }

  /** The highest ground on the way from one spot to another. */
  crest(a: Spot, b: Spot, step = 24): number {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / step));
    let top = Number.NEGATIVE_INFINITY;
    for (let i = 0; i <= n; i++)
      top = Math.max(top, this.ground(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n));
    return top;
  }
}

/** Which lake's water covers this spot, if it had any. */
export function lakeAt(valley: Valley, x: number, z: number): Lake | null {
  for (const l of LAKES) {
    const dx = (x - l.x) / l.rx;
    const dz = (z - l.z) / l.rz;
    if (dx * dx + dz * dz < 1.5 && valley.ground(x, z) < l.level) return l;
  }
  return null;
}
