/**
 * A map is one sheet of paper cut into square cells, printed on both sides:
 * the front is the land by day, the back the land by night. Everything about a
 * cell is stored as seen from the front, so a cell's east is the same edge of
 * the paper on both sides; folding turns it to face wherever it lands.
 */

export const N = 1;
export const E = 2;
export const S = 4;
export const W = 8;
export const DIRS = [N, E, S, W] as const;
export type Dir = (typeof DIRS)[number];

/** 0 is the day side (front), 1 the night side (back). */
export type Side = 0 | 1;

/**
 * house: a letter goes here · rock: blocks the road until paper has pressed it
 * flat · dark: too dark to enter unless a lamp shines through from below ·
 * lamp: shines through any paper lying on it.
 */
export type Thing = "none" | "house" | "rock" | "dark" | "lamp";

const THING_CHAR: Record<Thing, string> = {
  none: ".",
  house: "h",
  rock: "r",
  dark: "d",
  lamp: "l",
};
const CHAR_THING = Object.fromEntries(
  Object.entries(THING_CHAR).map(([thing, char]) => [char, thing]),
) as Record<string, Thing>;

export interface Face {
  /** Edges a road leaves by, as a mask of N, E, S, W. */
  road: number;
  /** Edges a river leaves by. A cell with both is a harbour: the only place to board. */
  river: number;
  thing: Thing;
}

export interface FoldMap {
  w: number;
  h: number;
  /** faces[side][cell], where cell = row * w + column. */
  faces: readonly [readonly Face[], readonly Face[]];
  start: { cell: number; side: Side };
  /** Only on the last map: the houses must be joined by road at the same time. */
  meet?: boolean;
}

/** The same map as short text: one row per line of cells, three characters each (road, river, thing). */
export interface MapText {
  day: readonly string[];
  night: readonly string[];
  start: readonly [col: number, row: number, side: Side];
  meet?: boolean;
}

export const opposite = (d: Dir): Dir => (d === N ? S : d === S ? N : d === E ? W : E);
export const dx = (d: Dir) => (d === E ? 1 : d === W ? -1 : 0);
/** Rows count downwards (south). */
export const dy = (d: Dir) => (d === S ? 1 : d === N ? -1 : 0);

export const emptyFace = (): Face => ({ road: 0, river: 0, thing: "none" });

/** The next cell over on the sheet itself, or -1 past its edge. */
export function sheetNeighbour(map: Pick<FoldMap, "w" | "h">, cell: number, d: Dir): number {
  const c = (cell % map.w) + dx(d);
  const r = Math.floor(cell / map.w) + dy(d);
  return c < 0 || r < 0 || c >= map.w || r >= map.h ? -1 : r * map.w + c;
}

function parseSide(rows: readonly string[]): Face[] {
  return rows.flatMap((row) =>
    row
      .trim()
      .split(/\s+/)
      .map((t) => {
        const thing = CHAR_THING[t[2]];
        if (t.length !== 3 || !thing) throw new Error(`Bad map cell "${t}"`);
        return { road: Number.parseInt(t[0], 16), river: Number.parseInt(t[1], 16), thing };
      }),
  );
}

export function parseMap(text: MapText): FoldMap {
  const h = text.day.length;
  const day = parseSide(text.day);
  const night = parseSide(text.night);
  const w = day.length / h;
  if (night.length !== day.length || !Number.isInteger(w)) throw new Error("Map sides differ");
  const [c, r, side] = text.start;
  return {
    w,
    h,
    faces: [day, night],
    start: { cell: r * w + c, side },
    ...(text.meet && { meet: true }),
  };
}

export function printMap(map: FoldMap): MapText {
  const rows = (side: Side) =>
    Array.from({ length: map.h }, (_, r) =>
      map.faces[side]
        .slice(r * map.w, (r + 1) * map.w)
        .map((f) => f.road.toString(16) + f.river.toString(16) + THING_CHAR[f.thing])
        .join(" "),
    );
  return {
    day: rows(0),
    night: rows(1),
    start: [map.start.cell % map.w, Math.floor(map.start.cell / map.w), map.start.side],
    ...(map.meet && { meet: true }),
  };
}

export interface HouseRef {
  cell: number;
  side: Side;
}

export function housesOf(map: FoldMap): HouseRef[] {
  const out: HouseRef[] = [];
  for (const side of [0, 1] as const)
    map.faces[side].forEach((f, cell) => {
      if (f.thing === "house") out.push({ cell, side });
    });
  return out;
}
