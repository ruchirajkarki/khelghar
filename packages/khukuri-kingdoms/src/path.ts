/**
 * A* on the tile grid, 8 directions, no corner cutting. Walking uphill costs
 * more, so units prefer passes when they can. The goal is a set of tiles
 * (all walkable tiles touching a building or resource), so units can walk
 * up to something they can't stand on.
 */
import { HIGH } from "./data";
import type { GameMap, Pt } from "./map";

export interface Grid {
  w: number;
  h: number;
  /** 1 where units can't stand. */
  blocked: Uint8Array;
  elev: Uint8Array;
}

const DIRS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
] as const;

export function makeGrid(m: GameMap): Grid {
  const blocked = new Uint8Array(m.w * m.h);
  const elev = new Uint8Array(m.w * m.h);
  m.tiles.forEach((t, i) => {
    blocked[i] = t.terrain === "grass" ? 0 : 1;
    elev[i] = t.elev;
  });
  return { w: m.w, h: m.h, blocked, elev };
}

export const free = (g: Grid, x: number, y: number) =>
  x >= 0 && y >= 0 && x < g.w && y < g.h && g.blocked[y * g.w + x] === 0;

/** Small binary heap keyed by f. */
class Heap {
  private items: number[] = [];
  private keys: number[] = [];
  get size() {
    return this.items.length;
  }
  push(item: number, key: number) {
    this.items.push(item);
    this.keys.push(key);
    let i = this.items.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.keys[p] <= this.keys[i]) break;
      this.swap(i, p);
      i = p;
    }
  }
  pop(): number {
    const top = this.items[0];
    const lastI = this.items.pop()!;
    const lastK = this.keys.pop()!;
    if (this.items.length) {
      this.items[0] = lastI;
      this.keys[0] = lastK;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.keys.length && this.keys[l] < this.keys[m]) m = l;
        if (r < this.keys.length && this.keys[r] < this.keys[m]) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }
  private swap(a: number, b: number) {
    [this.items[a], this.items[b]] = [this.items[b], this.items[a]];
    [this.keys[a], this.keys[b]] = [this.keys[b], this.keys[a]];
  }
}

const MAX_EXPANDED = 6000;

/**
 * Path from tile `from` to any tile in `goals`. Returns tile centres to walk
 * through (not including the start), or null when no goal can be reached.
 * If the search runs long it returns the path to the closest tile it found.
 */
export function findPath(g: Grid, from: Pt, goals: Pt[]): Pt[] | null {
  const goalSet = new Set<number>();
  for (const p of goals) if (free(g, p.x, p.y)) goalSet.add(p.y * g.w + p.x);
  if (!goalSet.size) return null;
  const start = from.y * g.w + from.x;
  if (goalSet.has(start)) return [];
  let cx = 0;
  let cy = 0;
  for (const p of goals) {
    cx += p.x;
    cy += p.y;
  }
  cx /= goals.length;
  cy /= goals.length;
  const hfn = (i: number) => {
    const x = i % g.w;
    const y = (i / g.w) | 0;
    let best = Infinity;
    for (const p of goals) best = Math.min(best, Math.max(Math.abs(p.x - x), Math.abs(p.y - y)));
    return goals.length > 12 ? Math.hypot(cx - x, cy - y) * 0.5 : best;
  };
  const gScore = new Map<number, number>([[start, 0]]);
  const came = new Map<number, number>();
  const open = new Heap();
  open.push(start, hfn(start));
  let bestNode = start;
  let bestH = hfn(start);
  let expanded = 0;
  const closed = new Set<number>();
  while (open.size) {
    const cur = open.pop();
    if (closed.has(cur)) continue;
    closed.add(cur);
    if (goalSet.has(cur)) return rebuild(g, came, cur);
    if (++expanded > MAX_EXPANDED) break;
    const x = cur % g.w;
    const y = (cur / g.w) | 0;
    const gc = gScore.get(cur)!;
    for (const [dx, dy, cost] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (!free(g, nx, ny)) continue;
      if (dx && dy && (!free(g, x + dx, y) || !free(g, x, y + dy))) continue;
      const ni = ny * g.w + nx;
      if (closed.has(ni)) continue;
      const climb = g.elev[ni] > g.elev[cur] ? 1 / HIGH.climbSlow : 1;
      const ng = gc + cost * climb;
      if (ng < (gScore.get(ni) ?? Infinity)) {
        gScore.set(ni, ng);
        came.set(ni, cur);
        const hh = hfn(ni);
        if (hh < bestH) {
          bestH = hh;
          bestNode = ni;
        }
        open.push(ni, ng + hh);
      }
    }
  }
  return bestNode === start ? null : rebuild(g, came, bestNode);
}

function rebuild(g: Grid, came: Map<number, number>, end: number): Pt[] {
  const out: Pt[] = [];
  let cur: number | undefined = end;
  while (cur !== undefined && came.has(cur)) {
    out.push({ x: (cur % g.w) + 0.5, y: ((cur / g.w) | 0) + 0.5 });
    cur = came.get(cur);
  }
  return out.reverse();
}

/** Walkable tiles touching the rectangle (x, y, w, h), plus walkable tiles inside it. */
export function ringAround(g: Grid, x: number, y: number, w: number, h: number): Pt[] {
  const out: Pt[] = [];
  for (let ty = y - 1; ty <= y + h; ty++)
    for (let tx = x - 1; tx <= x + w; tx++) if (free(g, tx, ty)) out.push({ x: tx, y: ty });
  return out;
}

/** The nearest walkable tile to (x, y), searching outward. */
export function nearestFree(g: Grid, x: number, y: number, maxR = 8): Pt | null {
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  if (free(g, fx, fy)) return { x: fx, y: fy };
  let best: Pt | null = null;
  let bd = Infinity;
  for (let r = 1; r <= maxR; r++) {
    for (let ty = fy - r; ty <= fy + r; ty++)
      for (let tx = fx - r; tx <= fx + r; tx++) {
        if (Math.max(Math.abs(tx - fx), Math.abs(ty - fy)) !== r || !free(g, tx, ty)) continue;
        const d = Math.hypot(tx + 0.5 - x, ty + 0.5 - y);
        if (d < bd) {
          bd = d;
          best = { x: tx, y: ty };
        }
      }
    if (best) return best;
  }
  return null;
}
