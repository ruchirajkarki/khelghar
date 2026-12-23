/**
 * The courier on the sheet. Roads join wherever two pieces of paper lie side by
 * side with their roads meeting at the shared edge, whichever side of the sheet
 * each piece shows. The courier only moves on top of the paper and holds down
 * whatever is underfoot: that paper can't be lifted, and nothing can land on it.
 */

import { DIRS, type Dir, dx, dy, type FoldMap, housesOf, opposite, type Side } from "./map";
import {
  type Fold,
  flapOf,
  flatPaper,
  foldPaper,
  isFlat,
  isOnTop,
  mirrored,
  type Paper,
  sideUp,
  spotKey,
  topCells,
  trailingEdge,
  turned,
} from "./paper";

export interface Journey {
  paper: Paper;
  /** The cell the courier stands on; always on top of its pile. */
  at: number;
  /** Bit per rock (order of rocksOf): pressed flat, for good. */
  pressed: number;
  /** Bit per house (order of housesOf): letter delivered. */
  delivered: number;
  folds: number;
}

export type FoldResult =
  | { ok: true; journey: Journey; flap: number[] }
  /** standing: the courier is on the flap · covered: it would land on the courier · thick: too many layers */
  | { ok: false; why: "standing" | "covered" | "thick" | "nothing" };

const rockCache = new WeakMap<FoldMap, { cell: number; side: Side }[]>();
export function rocksOf(map: FoldMap): readonly { cell: number; side: Side }[] {
  let rocks = rockCache.get(map);
  if (!rocks) {
    rocks = ([0, 1] as const).flatMap((side) =>
      map.faces[side].flatMap((f, cell) => (f.thing === "rock" ? [{ cell, side }] : [])),
    );
    rockCache.set(map, rocks);
  }
  return rocks;
}

const houseCache = new WeakMap<FoldMap, ReturnType<typeof housesOf>>();
export function houses(map: FoldMap) {
  let list = houseCache.get(map);
  if (!list) {
    list = housesOf(map);
    houseCache.set(map, list);
  }
  return list;
}

/** Rocks lying face to paper get pressed flat. The table doesn't press them: only paper does. */
export function pressRocks(map: FoldMap, p: Paper, pressed: number): number {
  let out = pressed;
  rocksOf(map).forEach(({ cell, side }, i) => {
    if (out & (1 << i)) return;
    const touched = sideUp(p, cell) === side ? !isOnTop(p, cell) : p.z[cell] > 0;
    if (touched) out |= 1 << i;
  });
  return out;
}

/** Does a lamp shine through to this cell from the paper right under it, or deeper? */
export function isLit(map: FoldMap, p: Paper, cell: number): boolean {
  for (let i = 0; i < p.x.length; i++)
    if (
      p.x[i] === p.x[cell] &&
      p.y[i] === p.y[cell] &&
      p.z[i] < p.z[cell] &&
      (map.faces[0][i].thing === "lamp" || map.faces[1][i].thing === "lamp")
    )
      return true;
  return false;
}

export function canEnter(map: FoldMap, p: Paper, cell: number, pressed: number): boolean {
  const side = sideUp(p, cell);
  const { thing } = map.faces[side][cell];
  if (thing === "rock")
    return (
      (pressed & (1 << rocksOf(map).findIndex((r) => r.cell === cell && r.side === side))) !== 0
    );
  if (thing === "dark") return isLit(map, p, cell);
  return true;
}

/** The cells the courier could step to from here, with the way they lie on the table. */
export function steps(
  map: FoldMap,
  p: Paper,
  top: Map<number, number>,
  cell: number,
  pressed: number,
): { to: number; dir: Dir }[] {
  const out: { to: number; dir: Dir }[] = [];
  const face = map.faces[sideUp(p, cell)][cell];
  const road = turned(face.road, p.turn[cell]);
  const river = turned(face.river, p.turn[cell]);
  for (const dir of DIRS) {
    if (!((road | river) & dir)) continue;
    const to = top.get(spotKey(p.x[cell] + dx(dir), p.y[cell] + dy(dir)));
    if (to === undefined) continue;
    const other = map.faces[sideUp(p, to)][to];
    const back = opposite(dir);
    const meets =
      (road & dir && turned(other.road, p.turn[to]) & back) ||
      (river & dir && turned(other.river, p.turn[to]) & back);
    if (meets && canEnter(map, p, to, pressed)) out.push({ to, dir });
  }
  return out;
}

/** Shortest walks from a cell: every reachable cell, with the one before it. */
export function walks(map: FoldMap, p: Paper, from: number, pressed: number): Map<number, number> {
  const top = topCells(p);
  const before = new Map([[from, from]]);
  for (const cell of before.keys())
    for (const { to } of steps(map, p, top, cell, pressed))
      if (!before.has(to)) before.set(to, cell);
  return before;
}

/** The cells to walk through to get there, the first one after `from`. Null if no road goes there. */
export function pathTo(map: FoldMap, j: Journey, to: number): number[] | null {
  const before = walks(map, j.paper, j.at, j.pressed);
  if (!before.has(to)) return null;
  const path: number[] = [];
  for (let c = to; c !== j.at; c = before.get(c) as number) path.unshift(c);
  return path;
}

export function begin(map: FoldMap): Journey {
  return {
    paper: flatPaper(map, map.start.side),
    at: map.start.cell,
    pressed: 0,
    delivered: 0,
    folds: 0,
  };
}

function houseBit(map: FoldMap, p: Paper, cell: number): number {
  const side = sideUp(p, cell);
  const i = houses(map).findIndex((h) => h.cell === cell && h.side === side);
  return i < 0 ? 0 : 1 << i;
}

/** Take one step along a walk. The caller checks it is a real step (pathTo gives them). */
export function step(map: FoldMap, j: Journey, to: number): Journey {
  return { ...j, at: to, delivered: j.delivered | houseBit(map, j.paper, to) };
}

export const isDelivered = (map: FoldMap, j: Journey): boolean =>
  j.delivered === (1 << houses(map).length) - 1;

/** On the last map both houses must be joined at once, so moving the paper starts the visit over. */
const keepDelivered = (map: FoldMap, j: Journey) =>
  map.meet ? houseBit(map, j.paper, j.at) : j.delivered;

export function fold(map: FoldMap, j: Journey, move: Fold): FoldResult {
  const flap = flapOf(map, j.paper, move);
  if (!flap.length) return { ok: false, why: "nothing" };
  if (flap.includes(j.at)) return { ok: false, why: "standing" };
  if (landsOn(j.paper, flap, move, j.at)) return { ok: false, why: "covered" };
  const paper = foldPaper(j.paper, flap, move);
  if (!paper) return { ok: false, why: "thick" };
  return {
    ok: true,
    flap,
    journey: {
      ...j,
      paper,
      pressed: pressRocks(map, paper, j.pressed),
      delivered: keepDelivered(map, j),
      folds: j.folds + 1,
    },
  };
}

/** Would the flap come down on this cell? */
export function landsOn(p: Paper, flap: readonly number[], { dir, line }: Fold, cell: number) {
  const across = dir === 2 || dir === 8;
  return flap.some((c) =>
    across
      ? p.y[c] === p.y[cell] && mirrored(p.x[c], line) === p.x[cell]
      : p.x[c] === p.x[cell] && mirrored(p.y[c], line) === p.y[cell],
  );
}

/** Spread the sheet flat again, whichever side the courier is on facing up. Costs nothing. */
export function open(map: FoldMap, j: Journey): Journey {
  if (isFlat(j.paper)) return j;
  return {
    ...j,
    paper: flatPaper(map, sideUp(j.paper, j.at)),
    delivered: keepDelivered(map, j),
  };
}

/** Every different fold the paper allows, before asking where the courier stands. */
export function possibleFolds(map: FoldMap, p: Paper): { move: Fold; flap: number[] }[] {
  const out: { move: Fold; flap: number[] }[] = [];
  const top = [...topCells(p).values()];
  let x0 = 127;
  let x1 = -127;
  let y0 = 127;
  let y1 = -127;
  for (const c of top) {
    x0 = Math.min(x0, p.x[c]);
    x1 = Math.max(x1, p.x[c]);
    y0 = Math.min(y0, p.y[c]);
    y1 = Math.max(y1, p.y[c]);
  }
  for (const dir of DIRS) {
    const across = dir === 2 || dir === 8;
    const pinches = new Set(top.map((c) => trailingEdge(map, p, c, dir)));
    for (let line = (across ? x0 : y0) + 1; line <= (across ? x1 : y1); line++) {
      const seen = new Set<string>();
      for (const pinch of pinches) {
        const move = { pinch, dir, line };
        const flap = flapOf(map, p, move);
        if (!flap.length) continue;
        const key = String.fromCharCode(...flap.slice().sort((a, b) => a - b));
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ move, flap });
      }
    }
  }
  return out;
}

/** The folds the courier's place allows right now. */
export function allowedFolds(map: FoldMap, j: Journey): { move: Fold; flap: number[] }[] {
  return possibleFolds(map, j.paper).filter(({ move }) => fold(map, j, move).ok);
}
