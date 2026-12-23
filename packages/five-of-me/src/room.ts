import { DECK, SLOTS, TILE } from "./constants";

/** Signals that must all be on; "!a" means a must be off. */
export type When = string[];

/** What a letter on a room's map stands for. Touching equal letters are one part. */
export type PartDef =
  /** Down while something stands on it. `need`: how many bodies or cogs it takes. */
  | { kind: "plate"; signal: string; need?: number }
  /** Each new footfall turns its signal over: on, off, on. */
  | { kind: "flip"; signal: string }
  /** Pull it and it ticks back to rest after `ticks`. */
  | { kind: "lever"; signal: string; ticks: number }
  /** Fills the tiles drawn; slides up out of the way when its signals are on. */
  | { kind: "gate"; when: When }
  /** A deck on top of the tiles drawn; travels by `to` (tiles, up is positive) while on. */
  | { kind: "lift"; to: [number, number]; when: When; speed: number }
  /** Two decks on one chain: the heavier goes down by `drop`, the other up. */
  | { kind: "pan"; pair: string; drop: number }
  /** Holds one crossing, then falls. */
  | { kind: "slab" }
  /** Takes a cog and keeps its signal on. */
  | { kind: "socket"; signal: string }
  | { kind: "cog" }
  | { kind: "exit"; when: When };

export interface RoomDef {
  id: string;
  name: string;
  /** Rows from top to bottom. "#" stone, "." air, "|" bars (a cog fits through, you don't), "S" where you start, other letters are parts. */
  map: string[];
  parts: Record<string, PartDef>;
  /** Length of the loop. */
  seconds: number;
  /** Fewest of you that can finish it (proved in the tests). */
  needs: number;
  /** A quick finish, in seconds. */
  par: number;
  /** One short line, shown when the room opens. {grab} becomes the name of the grab key. */
  hint?: string;
}

/** A part placed in the room, in tiles. y counts up from the bottom row. */
export interface Placed<D extends PartDef = PartDef> {
  letter: string;
  def: D;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Room {
  def: RoomDef;
  w: number;
  h: number;
  /** solid[y][x], y up. */
  solid: boolean[][];
  /** Bars stop caretakers, not cogs. */
  bars: boolean[][];
  start: { x: number; y: number };
  parts: Placed[];
  ticks: number;
}

const cache = new WeakMap<RoomDef, Room>();

/** Read a room's drawing. Throws on a drawing that makes no sense. */
export function parseRoom(def: RoomDef): Room {
  const known = cache.get(def);
  if (known) return known;
  const h = def.map.length;
  const w = def.map[0].length;
  const at = (x: number, y: number) => def.map[h - 1 - y][x];
  const solid: boolean[][] = [];
  const bars: boolean[][] = [];
  const parts: Placed[] = [];
  let start: Room["start"] | null = null;
  const used = new Set<string>();
  for (let y = 0; y < h; y++) {
    if (def.map[y].length !== w)
      throw new Error(`${def.id}: row ${y} is ${def.map[y].length} wide`);
    solid.push([]);
    bars.push([]);
    for (let x = 0; x < w; x++) {
      solid[y].push(at(x, y) === "#");
      bars[y].push(at(x, y) === "|");
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = at(x, y);
      if ("#.|".includes(c) || used.has(`${x},${y}`)) continue;
      if (c === "S") {
        start = { x, y };
        continue;
      }
      const part = def.parts[c];
      if (!part) throw new Error(`${def.id}: nothing called "${c}"`);
      let pw = 1;
      let ph = 1;
      while (x + pw < w && at(x + pw, y) === c) pw++;
      while (y + ph < h && at(x, y + ph) === c) ph++;
      for (let j = 0; j < ph; j++)
        for (let i = 0; i < pw; i++) {
          if (at(x + i, y + j) !== c) throw new Error(`${def.id}: "${c}" is not a rectangle`);
          used.add(`${x + i},${y + j}`);
        }
      parts.push({ letter: c, def: part, x, y, w: pw, h: ph });
    }
  }
  if (!start) throw new Error(`${def.id}: no start`);
  for (const c of Object.keys(def.parts))
    if (!parts.some((p) => p.letter === c)) throw new Error(`${def.id}: "${c}" is not on the map`);
  if (def.needs < 1 || def.needs > SLOTS) throw new Error(`${def.id}: needs ${def.needs}`);
  const room = { def, w, h, solid, bars, start, parts, ticks: def.seconds * 60 };
  cache.set(def, room);
  return room;
}

export type Def<K extends PartDef["kind"]> = Extract<PartDef, { kind: K }>;

export const ofKind = <K extends PartDef["kind"]>(room: Room, kind: K) =>
  room.parts.filter((p) => p.def.kind === kind) as Placed<Def<K>>[];

/** A deck sits at the top of the tile it is drawn in, so its top is level with the next row. */
export const deckY = (y: number) => (y + 1) * TILE - DECK;

export const isOn = (when: When, on: (signal: string) => boolean) =>
  when.every((s) => (s[0] === "!" ? !on(s.slice(1)) : on(s)));
