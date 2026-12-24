/** Small things that grow or hang on the ground: worked out once from the land as it was made. */
import {
  BLOCK,
  type Block,
  type BlockSkin,
  blockOrigin,
  buildSkin,
  Ground,
  MAT,
  type Plan,
} from "@khelghar/burrowbound";

export const SCATTER = [
  "s_grass",
  "s_flower",
  "s_pebble",
  "s_stalactite",
  "s_icicle",
  "s_crystal",
  "s_mushroom",
  "tree",
  "tree_b",
  "pine",
] as const;
export type ScatterKind = (typeof SCATTER)[number];
/** x, y, z, nx, ny, nz, size, turn */
export const STRIDE = 8;
export type Scatter = Partial<Record<ScatterKind, Float32Array>>;

const hash = (a: number, b: number, c: number) => {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
};

export function scatterFrom(skin: BlockSkin, radius: number): Scatter {
  const g = skin.ground;
  if (!g) return {};
  const out: Partial<Record<ScatterKind, number[]>> = {};
  const n = g.position.length / 3;
  const [ox, oy, oz] = skin.origin;
  for (let i = 0; i < n; i++) {
    const x = ox + g.position[i * 3];
    const y = oy + g.position[i * 3 + 1];
    const z = oz + g.position[i * 3 + 2];
    const lx = g.position[i * 3];
    const ly = g.position[i * 3 + 1];
    const lz = g.position[i * 3 + 2];
    // Only this block's own corners, or neighbours would grow the same thing twice.
    const max = BLOCK * 1.25;
    if (lx < 0 || ly < 0 || lz < 0 || lx >= max || ly >= max || lz >= max) continue;
    const nx = g.normal[i * 4] / 127;
    const ny = g.normal[i * 4 + 1] / 127;
    const nz = g.normal[i * 4 + 2] / 127;
    const r = Math.sqrt(x * x + y * y + z * z);
    const up = (nx * x + ny * y + nz * z) / r;
    let best = 0;
    for (let k = 1; k < 4; k++) if (g.mix[i * 4 + k] > g.mix[i * 4 + best]) best = k;
    const mat = g.kinds[best];
    const a = hash(Math.round(x * 9), Math.round(y * 9), Math.round(z * 9));
    const b = hash(Math.round(z * 7), Math.round(x * 7), Math.round(y * 7));
    const out_ = r > radius - 13;
    const wet = g.shade[i * 4 + 1] > 40 || g.shade[i * 4 + 2] > 20;
    let kind: ScatterKind | null = null;
    let size = 0.7 + b * 0.6;
    if (wet) continue;
    if (mat === MAT.turf && out_ && up > 0.75) {
      if (a < 0.0045 && up > 0.9) kind = b < 0.55 ? "tree" : "tree_b";
      else if (a < 0.42) kind = "s_grass";
      else if (a < 0.475) kind = "s_flower";
      else if (a < 0.49) kind = "s_pebble";
      if (kind?.startsWith("tree")) size = 0.8 + b * 0.5;
    } else if (mat === MAT.snow && out_ && up > 0.7) {
      if (a < 0.008) kind = "pine";
      else if (a < 0.02) kind = "s_pebble";
    } else if (!out_) {
      if (up < -0.72) {
        if (mat === MAT.ice || mat === MAT.snow) {
          if (a < 0.075) kind = "s_icicle";
        } else if (mat === MAT.crystal) {
          if (a < 0.09) kind = "s_crystal";
        } else if (mat !== MAT.loam && mat !== MAT.bone && mat !== MAT.plate && a < 0.055) {
          kind = "s_stalactite";
          size = 0.6 + b * b * 1.3;
        }
      } else if (up > 0.6) {
        if (mat === MAT.loam && a < 0.035) kind = "s_mushroom";
        else if (mat === MAT.crystal && a < 0.08) kind = "s_crystal";
        else if (mat !== MAT.plate && mat !== MAT.brick && a < 0.06) kind = "s_pebble";
      } else if (mat === MAT.crystal && a < 0.07) kind = "s_crystal";
    }
    if (!kind) continue;
    let list = out[kind];
    if (!list) {
      list = [];
      out[kind] = list;
    }
    list.push(x, y, z, nx, ny, nz, size, b * 6.283);
  }
  const done: Scatter = {};
  for (const k of SCATTER) {
    const l = out[k];
    if (l) done[k] = new Float32Array(l);
  }
  return done;
}

/** The land as it was before anyone dug, with what grows on it. */
export class Untouched {
  private ground: Ground;
  constructor(plan: Plan) {
    this.ground = new Ground(plan);
  }
  block(key: number): Block {
    const b = this.ground.block(key);
    // Hand over a copy: these are about to be dug up.
    return {
      ...b,
      d: b.d.slice(),
      m: b.m.slice(),
      w: b.w?.slice() ?? null,
      t: b.t?.slice() ?? null,
    };
  }
  scatter(key: number): Scatter {
    const w = this.ground.window(key);
    if (!w) return {};
    return scatterFrom(buildSkin(w), this.ground.radius);
  }
  /** Keep memory down: forget blocks far from here. */
  forget(keep: Set<number>) {
    for (let i = 0; i < this.ground.blocks.length; i++)
      if (this.ground.blocks[i] && !keep.has(i)) this.ground.blocks[i] = undefined;
  }
}
export const originOf = blockOrigin;
