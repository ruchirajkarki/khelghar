/**
 * The festival streets, as tile maps seen from above.
 *
 * Each map is a grid of TILE-unit squares written as text:
 *
 *   #  house (solid; drawn as tiled roofs)
 *   T  temple (solid; a block of T is one pagoda)
 *   P  pati, a rest house (solid)
 *   H  hiti, a sunken stone water spout (solid)
 *   C  chaitya, a small white stupa (solid)
 *   .  brick street
 *   ,  stone courtyard
 *   a  low passage through a house (walkable, drawn as an archway)
 *   L  where the Lakhe starts (a courtyard tile)
 *
 * Outside the grid counts as solid.
 */

export const TILE = 32;

export type MapId = "square" | "bazaar" | "courtyards";

export interface MapDef {
  id: MapId;
  name: string;
  blurb: string;
  rows: readonly string[];
}

const SQUARE: MapDef = {
  id: "square",
  name: "Temple square",
  blurb: "An open square round a pagoda, with lanes looping round the houses.",
  rows: [
    "##############################",
    "#.......#####......#####.....#",
    "#.######.####.,,,,.####.####.#",
    "#.######......,,,,......####.#",
    "#.######.##.,,,,,,,,.##.####.#",
    "#........##,,,,,,,,,,##......#",
    "####.#####,,,TTTT,,,,,#####.##",
    "####.#####,,,TTTT,,P,,#####.##",
    "#......,,,,,,TTTT,,P,,,,.....#",
    "#.####.,,,,,,TTTT,,,,,,,.###.#",
    "#.####.,,H,,,,,,,,,,C,,,.###.#",
    "#......,,,,,,,,,,,,,,,,,.....#",
    "####.#####,,,,,,L,,,,,#####.##",
    "####.#####,,,,,,,,,,,,#####.##",
    "#........##,,,,,,,,,,##......#",
    "#.######.##.,,,,,,,,.##.####.#",
    "#.######......,,,,......####.#",
    "#.######.####.,,,,.####.####.#",
    "#.......#####......#####.....#",
    "##############################",
  ],
};

const BAZAAR: MapDef = {
  id: "bazaar",
  name: "Bazaar lanes",
  blurb: "Narrow market lanes between tall houses. Easy to lose the Lakhe, easy to get cornered.",
  rows: [
    "##############################",
    "#............................#",
    "#.###.####.####.####.####.##.#",
    "#.###.####.####.####.####.##.#",
    "#.......,,,.........,,,......#",
    "#.###.#.,,,.##.##.#.,,,.#.##.#",
    "#.###.#.....##.##.#.....#.##.#",
    "#.....#.###.......###.#......#",
    "###.#.#.###.#P#.#.###.#.#.####",
    "#...#.......#.#.#.......#....#",
    "#.#.#####.#...L...#.#####.#.##",
    "#.#.......#.#.#.#.#.......#..#",
    "#.#.###.#.#.#.#.#.#.#.###.##.#",
    "#.....#.#.....H.....#.#......#",
    "#.###.#.#####.#.#####.#.####.#",
    "#.###.....,,,.#.,,,.....####.#",
    "#.###.###.,C,...,,,.###......#",
    "#.....###.,,,.#.....###.####.#",
    "#.#######.....#.#########....#",
    "##############################",
  ],
};

const COURTYARDS: MapDef = {
  id: "courtyards",
  name: "Hidden courtyards",
  blurb: "Old chowks joined by low passages through the houses. Know your shortcuts.",
  rows: [
    "##############################",
    "#,,,,,,,,#######,,,,,,,,,,,,,#",
    "#,,,,,,,,a.....a,,,,,,,,,,,,,#",
    "#,,C,,,,,#.###.#,,,,,TT,,,,,,#",
    "#,,,,,,,,#.###.#,,,,,TT,,,,,,#",
    "#,,,,,,,,#.....#,,,,,,,,,,,,,#",
    "####a#####.###.######a########",
    "#....................,,,,....#",
    "#.#####a#####.#######,,,,###.#",
    "#.#,,,,,,,,,#.#,,,,,,,,,,#.#.#",
    "#.#,,,,,,,,,a.a,,,,L,,,,,a.#.#",
    "#.#,,H,,,,,,#.#,,,,,,,,,,#.#.#",
    "#.#,,,,,,,,,#.#,,,,,,P,,,#.#.#",
    "#.####a######.#######a####.#.#",
    "#............................#",
    "####a######.#####.#####a######",
    "#,,,,,,,,,,a.....#.,,,,,,,,,,#",
    "#,,,,,C,,,,#.###.a,,,,,H,,,,,#",
    "#,,,,,,,,,,#.....#,,,,,,,,,,,#",
    "##############################",
  ],
};

export const MAPS: readonly MapDef[] = [SQUARE, BAZAAR, COURTYARDS];
export const MAP_IDS: readonly MapId[] = MAPS.map((m) => m.id);
export const DEFAULT_MAP: MapId = "square";

export function isMapId(x: unknown): x is MapId {
  return typeof x === "string" && (MAP_IDS as readonly string[]).includes(x);
}

const SOLID = new Set(["#", "T", "P", "H", "C"]);

/** A parsed map, ready for movement and bots. */
export interface Grid {
  id: MapId;
  cols: number;
  rows: number;
  /** Width and height in world units. */
  width: number;
  height: number;
  /** One character per tile, row by row. */
  cells: string[];
  solid: boolean[];
  /** Indexes of every walkable tile. */
  open: number[];
  /** Where the Lakhe starts (a tile index). */
  lakheStart: number;
}

const cache = new Map<MapId, Grid>();

export function getMap(id: MapId): MapDef {
  return MAPS.find((m) => m.id === id) ?? SQUARE;
}

export function getGrid(id: MapId): Grid {
  const hit = cache.get(id);
  if (hit) return hit;
  const def = getMap(id);
  const rows = def.rows.length;
  const cols = def.rows[0]!.length;
  const cells: string[] = [];
  for (const row of def.rows) {
    if (row.length !== cols) throw new Error(`Map ${id}: every row needs ${cols} tiles.`);
    for (const ch of row) cells.push(ch);
  }
  const solid = cells.map((c) => SOLID.has(c));
  const open: number[] = [];
  solid.forEach((s, i) => {
    if (!s) open.push(i);
  });
  const lakheStart = cells.indexOf("L");
  if (lakheStart < 0) throw new Error(`Map ${id} has no Lakhe start.`);
  const grid: Grid = {
    id: def.id,
    cols,
    rows,
    width: cols * TILE,
    height: rows * TILE,
    cells,
    solid,
    open,
    lakheStart,
  };
  cache.set(id, grid);
  return grid;
}

export const tileCol = (g: Grid, i: number) => i % g.cols;
export const tileRow = (g: Grid, i: number) => Math.floor(i / g.cols);

/** Centre of a tile in world units. */
export function tileCentre(g: Grid, i: number) {
  return { x: (tileCol(g, i) + 0.5) * TILE, y: (tileRow(g, i) + 0.5) * TILE };
}

/** The tile a point is on, or -1 outside the map. */
export function tileAt(g: Grid, x: number, y: number) {
  const c = Math.floor(x / TILE);
  const r = Math.floor(y / TILE);
  if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return -1;
  return r * g.cols + c;
}

export function isSolidAt(g: Grid, c: number, r: number) {
  if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return true;
  return g.solid[r * g.cols + c]!;
}

/** Walkable neighbours (up, down, left, right). */
export function neighbours(g: Grid, i: number): number[] {
  const c = tileCol(g, i);
  const r = tileRow(g, i);
  const out: number[] = [];
  if (!isSolidAt(g, c, r - 1)) out.push(i - g.cols);
  if (!isSolidAt(g, c, r + 1)) out.push(i + g.cols);
  if (!isSolidAt(g, c - 1, r)) out.push(i - 1);
  if (!isSolidAt(g, c + 1, r)) out.push(i + 1);
  return out;
}

/**
 * Steps from the nearest source tile to every tile (Infinity where it
 * can't be reached, and for solid tiles).
 */
export function distanceField(g: Grid, sources: readonly number[]): Float64Array {
  const dist = new Float64Array(g.cells.length).fill(Infinity);
  const queue: number[] = [];
  for (const s of sources) {
    if (s < 0 || g.solid[s] || dist[s] === 0) continue;
    dist[s] = 0;
    queue.push(s);
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    const d = dist[i]! + 1;
    for (const n of neighbours(g, i)) {
      if (dist[n]! > d) {
        dist[n] = d;
        queue.push(n);
      }
    }
  }
  return dist;
}

/** Number of walkable neighbours: 1 means a dead end. */
export function exits(g: Grid, i: number) {
  return neighbours(g, i).length;
}

/** Connected blocks of one tile kind, as rectangles in tiles (for drawing temples). */
export function blocksOf(g: Grid, ch: string): { c: number; r: number; w: number; h: number }[] {
  const seen = new Set<number>();
  const out: { c: number; r: number; w: number; h: number }[] = [];
  g.cells.forEach((cell, i) => {
    if (cell !== ch || seen.has(i)) return;
    let minC = Infinity,
      minR = Infinity,
      maxC = -Infinity,
      maxR = -Infinity;
    const stack = [i];
    seen.add(i);
    while (stack.length) {
      const j = stack.pop()!;
      const c = tileCol(g, j),
        r = tileRow(g, j);
      minC = Math.min(minC, c);
      maxC = Math.max(maxC, c);
      minR = Math.min(minR, r);
      maxR = Math.max(maxR, r);
      for (const [dc, dr] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nc = c + dc,
          nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows) continue;
        const n = nr * g.cols + nc;
        if (!seen.has(n) && g.cells[n] === ch) {
          seen.add(n);
          stack.push(n);
        }
      }
    }
    out.push({ c: minC, r: minR, w: maxC - minC + 1, h: maxR - minR + 1 });
  });
  return out;
}
