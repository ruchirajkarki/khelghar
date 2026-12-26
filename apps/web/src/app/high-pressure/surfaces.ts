import type { Mat } from "@khelghar/high-pressure";

/** Layers of the two texture arrays, in the order surfaces.py packs them. */
export const LAYERS = [
  "brick",
  "stone",
  "plaster",
  "cobble",
  "asphalt",
  "paving",
  "planks",
  "parquet",
  "painted",
  "crate",
  "tiles",
  "slate",
  "steel",
  "rust",
  "tin",
  "concrete",
  "velvet",
  "canvas",
  "marble",
  "forest",
  "gravel",
  "bark",
  "checker",
  "leather",
] as const;
export type Layer = (typeof LAYERS)[number];

/** Metres one repeat covers. Same numbers as TILE in forge.py. */
export const TILE: Record<Layer, number> = {
  brick: 1.7,
  stone: 2.6,
  plaster: 2.2,
  cobble: 2.2,
  asphalt: 3,
  paving: 2.4,
  planks: 1.7,
  parquet: 1.5,
  painted: 1.5,
  crate: 1.5,
  tiles: 1,
  slate: 1.9,
  steel: 2,
  rust: 1.8,
  tin: 1.6,
  concrete: 3,
  velvet: 0.6,
  canvas: 0.5,
  marble: 2.4,
  forest: 2.6,
  gravel: 1.8,
  bark: 1.4,
  checker: 2.2,
  leather: 0.9,
};

/** What a surface's code bits mean. */
export const METAL = 1;
export const PAINT = 2;
export const GLOW = 4;
/** Drawn over the wall in front of it: never melts away for the camera. */
export const KEEP = 8;

export function layerOf(mat: Mat): { layer: number; code: number } {
  if (mat === "paper") return { layer: LAYERS.indexOf("plaster"), code: 0 };
  if (mat === "brass") return { layer: LAYERS.indexOf("steel"), code: METAL };
  return { layer: LAYERS.indexOf(mat), code: 0 };
}

export function tileOf(mat: Mat): number {
  return TILE[LAYERS[layerOf(mat).layer]];
}

/** "#rrggbb" as linear light. */
export function linear(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  const f = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
}
