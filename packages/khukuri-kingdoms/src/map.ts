/**
 * The map: a seeded grid of tiles with three heights (valley, hill, ridge).
 * The hill village sits on a plateau on the west; a ridge runs north to
 * south in front of it with one lower pass; a river with fords runs down
 * the eastern valley, where the Company camp is (skirmish) or where its
 * columns march in from (mission).
 */
import { TILE_AMOUNT } from "./data";
import { mulberry32 } from "./rng";

export type Terrain = "grass" | "forest" | "rock" | "water";
export type Elev = 0 | 1 | 2;

export interface Tile {
  elev: Elev;
  terrain: Terrain;
  /** Timber or stone left on a forest or rock tile. */
  amount: number;
}

export interface Pt {
  x: number;
  y: number;
}

export interface GameMap {
  w: number;
  h: number;
  seed: number;
  tiles: Tile[];
  /** Top-left tile of each side's village hall (3x3). */
  starts: [Pt, Pt];
  /** Where the Company's attack columns enter in the mission. */
  spawn: Pt;
  /** The low pass in the ridge, a good place for a fort. */
  pass: Pt;
}

export const MAP_W = 48;
export const MAP_H = 36;

export const tileAt = (m: GameMap, x: number, y: number): Tile | undefined =>
  x < 0 || y < 0 || x >= m.w || y >= m.h ? undefined : m.tiles[y * m.w + x];

/** Smooth seeded value noise in [0, 1). */
function valueNoise(seed: number, scale: number) {
  const rnd = mulberry32(seed);
  const grid: number[] = [];
  const gw = Math.ceil(MAP_W / scale) + 2;
  const gh = Math.ceil(MAP_H / scale) + 2;
  for (let i = 0; i < gw * gh; i++) grid.push(rnd());
  const at = (gx: number, gy: number) => grid[gy * gw + gx];
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x: number, y: number) => {
    const fx = x / scale;
    const fy = y / scale;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = ease(fx - x0);
    const ty = ease(fy - y0);
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
    return a + (b - a) * ty;
  };
}

/** Where the ridge line runs at row y. */
export const ridgeX = (y: number, seed: number) =>
  22 + Math.round(1.6 * Math.sin(y / 4.5 + (seed % 7)));
const riverX = (y: number, seed: number) => 34 + Math.round(1.5 * Math.sin(y / 6 + (seed % 5)));

export function makeMap(seed: number): GameMap {
  const w = MAP_W;
  const h = MAP_H;
  const n1 = valueNoise(seed * 7 + 1, 6);
  const n2 = valueNoise(seed * 13 + 5, 4);
  const n3 = valueNoise(seed * 31 + 9, 5);
  const rnd = mulberry32(seed * 101 + 3);
  const passY = 16 + Math.floor(rnd() * 5);
  const fordYs = [
    6 + Math.floor(rnd() * 4),
    passY + Math.floor(rnd() * 3) - 1,
    27 + Math.floor(rnd() * 4),
  ];

  const tiles: Tile[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const rx = ridgeX(y, seed);
      // Hill country west of the ridge, with a noisy edge into a few valley dips.
      let elev: Elev = x < rx + 1 ? 1 : 0;
      if (elev === 1 && x < rx - 3 && n1(x, y) < 0.18) elev = 0;
      if (Math.abs(x - rx) <= 1) elev = Math.abs(y - passY) <= 1 ? 1 : 2;
      // A second, lower ridge spur in the north-west.
      if (x < 14 && y < 7 && n2(x, y) > 0.62) elev = 2;
      let terrain: Terrain = "grass";
      const rv = riverX(y, seed);
      if ((x === rv || x === rv + 1) && !fordYs.some((fy) => Math.abs(y - fy) <= 1))
        terrain = "water";
      else if (n3(x, y) > 0.64) terrain = "forest";
      else if (n2(x + 50, y + 50) > (elev >= 1 ? 0.74 : 0.8)) terrain = "rock";
      tiles.push({ elev, terrain, amount: 0 });
    }
  }

  const map: GameMap = {
    w,
    h,
    seed,
    tiles,
    starts: [
      { x: 7, y: Math.max(4, Math.min(h - 8, passY - 1)) },
      { x: 40, y: 24 },
    ],
    spawn: { x: w - 1, y: passY },
    pass: { x: ridgeX(passY, seed), y: passY },
  };

  // Clear room around each village and the pass, then make sure each village
  // has a forest and a rock patch within easy reach.
  for (const s of map.starts) clearAround(map, s.x + 1, s.y + 1, 5);
  clearAround(map, map.pass.x, map.pass.y, 2);
  clearAround(map, map.spawn.x - 1, map.spawn.y, 2);
  for (const [i, s] of map.starts.entries()) {
    const dir = i === 0 ? -1 : 1;
    patch(map, s.x + 1 + dir * 1, s.y - 5, "forest", 3, 2);
    patch(map, s.x + 1 + dir * -2, s.y + 7, "forest", 3, 2);
    patch(map, s.x + 1 + dir * 5, s.y + 5, "rock", 2, 2);
    patch(map, s.x + 1 + dir * 6, s.y - 3, "rock", 2, 2);
  }
  for (const t of map.tiles)
    t.amount =
      t.terrain === "forest" ? TILE_AMOUNT.forest : t.terrain === "rock" ? TILE_AMOUNT.rock : 0;
  return map;
}

function clearAround(m: GameMap, cx: number, cy: number, r: number) {
  for (let y = cy - r; y <= cy + r; y++)
    for (let x = cx - r; x <= cx + r; x++) {
      const t = tileAt(m, x, y);
      if (t && t.terrain !== "water") t.terrain = "grass";
    }
}

function patch(m: GameMap, x0: number, y0: number, terrain: Terrain, w: number, h: number) {
  for (let y = y0; y < y0 + h; y++)
    for (let x = x0; x < x0 + w; x++) {
      const t = tileAt(m, x, y);
      if (t && t.terrain === "grass") t.terrain = terrain;
    }
}
