/**
 * How the sheet lies on the table. Each cell knows where it is, which way it
 * is turned and how deep it lies in the pile at its spot. A fold takes the
 * paper you pinch, everything joined to it on that side of the line and
 * everything lying on top, and turns it over the line. Opening a fold is the
 * same move the other way.
 */

import { type Dir, E, type FoldMap, N, S, type Side, sheetNeighbour, W } from "./map";

export interface Paper {
  x: Int8Array;
  y: Int8Array;
  /** Place in the pile at (x, y); 0 lies on the table. */
  z: Int8Array;
  /** 1: turned over left to right, 2: top to bottom. */
  turn: Uint8Array;
}

export interface Fold {
  /** A cell of the paper being pulled, at the edge it is pulled from. */
  pinch: number;
  /** The way the flap travels. */
  dir: Dir;
  /** Grid line it turns over: x for east and west, y for north and south. */
  line: number;
}

/** Paper this thick won't fold again. */
export const MAX_LAYERS = 8;

type Size = Pick<FoldMap, "w" | "h">;

export const sideUp = (p: Paper, cell: number): Side =>
  p.turn[cell] === 1 || p.turn[cell] === 2 ? 1 : 0;

/** The whole sheet spread flat, showing one side. The back shows as if turned over like a page. */
export function flatPaper({ w, h }: Size, side: Side): Paper {
  const n = w * h;
  const p: Paper = {
    x: new Int8Array(n),
    y: new Int8Array(n),
    z: new Int8Array(n),
    turn: new Uint8Array(n),
  };
  for (let i = 0; i < n; i++) {
    const c = i % w;
    p.x[i] = side ? w - 1 - c : c;
    p.y[i] = Math.floor(i / w);
    p.turn[i] = side;
  }
  return p;
}

export function isFlat(p: Paper): boolean {
  return p.turn.every((t) => t === p.turn[0]) && p.z.every((z) => z === 0);
}

/** A direction on the sheet, as it points on the table (or back: it is its own opposite). */
export function turned(mask: number, turn: number): number {
  let m = mask;
  if (turn & 1) m = (m & (N | S)) | (m & E ? W : 0) | (m & W ? E : 0);
  if (turn & 2) m = (m & (E | W)) | (m & N ? S : 0) | (m & S ? N : 0);
  return m;
}

const spot = (x: number, y: number) => (x + 64) * 128 + y + 64;

/** The cell on top of the pile at each spot, keyed by spotKey. */
export function topCells(p: Paper): Map<number, number> {
  const top = new Map<number, number>();
  for (let i = 0; i < p.x.length; i++) {
    const k = spot(p.x[i], p.y[i]);
    const t = top.get(k);
    if (t === undefined || p.z[i] > p.z[t]) top.set(k, i);
  }
  return top;
}
export const spotKey = spot;

export const isOnTop = (p: Paper, cell: number): boolean => {
  for (let i = 0; i < p.x.length; i++)
    if (p.x[i] === p.x[cell] && p.y[i] === p.y[cell] && p.z[i] > p.z[cell]) return false;
  return true;
};

/** Is the cell on the side of the line that would lift? */
function lifts(p: Paper, cell: number, dir: Dir, line: number) {
  if (dir === E) return p.x[cell] < line;
  if (dir === W) return p.x[cell] >= line;
  if (dir === S) return p.y[cell] < line;
  return p.y[cell] >= line;
}

/** Follow the pulled sheet from a cell back to the edge that trails behind. */
export function trailingEdge(size: Size, p: Paper, cell: number, dir: Dir): number {
  const back = dir === E ? W : dir === W ? E : dir === N ? S : N;
  let at = cell;
  for (;;) {
    const next = sheetNeighbour(size, at, turned(back, p.turn[at]) as Dir);
    // Past the sheet's edge, or round a crease (the neighbour lies in the same pile).
    if (next < 0 || p.turn[next] !== p.turn[at]) return at;
    at = next;
  }
}

/** Is the edge between two joined cells a crease that lies right on the line? Then it is a hinge, and either side can move alone. */
function hinges(p: Paper, cell: number, next: number, d: Dir, dir: Dir, line: number): boolean {
  if (p.turn[cell] === p.turn[next]) return false;
  const out = turned(d, p.turn[cell]);
  const across = dir === E || dir === W;
  if (across !== (out === E || out === W)) return false;
  return (across ? p.x[cell] + (out === E ? 1 : 0) : p.y[cell] + (out === S ? 1 : 0)) === line;
}

/** Every cell that would lift: joined to the pinch on this side of the line, or lying on such a cell. */
export function flapOf(size: Size, p: Paper, { pinch, dir, line }: Fold): number[] {
  if (!lifts(p, pinch, dir, line)) return [];
  const inFlap = new Uint8Array(p.x.length);
  const queue = [pinch];
  inFlap[pinch] = 1;
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q];
    for (const d of [N, E, S, W] as const) {
      const n = sheetNeighbour(size, c, d);
      if (n >= 0 && !inFlap[n] && lifts(p, n, dir, line) && !hinges(p, c, n, d, dir, line)) {
        inFlap[n] = 1;
        queue.push(n);
      }
    }
    for (let i = 0; i < p.x.length; i++)
      if (!inFlap[i] && p.x[i] === p.x[c] && p.y[i] === p.y[c] && p.z[i] > p.z[c]) {
        inFlap[i] = 1;
        queue.push(i);
      }
  }
  return queue;
}

/** Where a spot lands when it turns over the line. */
export const mirrored = (v: number, line: number) => 2 * line - 1 - v;

/** Turn a flap over. Null when the paper would get too thick. */
export function foldPaper(p: Paper, flap: readonly number[], { dir, line }: Fold): Paper | null {
  const next: Paper = {
    x: p.x.slice(),
    y: p.y.slice(),
    z: p.z.slice(),
    turn: p.turn.slice(),
  };
  const across = dir === E || dir === W;
  const moving = new Uint8Array(p.x.length);
  for (const c of flap) moving[c] = 1;
  const height = new Map<number, number>();
  for (let i = 0; i < p.x.length; i++) {
    if (moving[i]) continue;
    const k = spot(p.x[i], p.y[i]);
    height.set(k, Math.max(height.get(k) ?? 0, p.z[i] + 1));
  }
  // The top of the flap lands first, so the pile order turns over too.
  for (const c of [...flap].sort((a, b) => p.z[b] - p.z[a])) {
    if (across) next.x[c] = mirrored(p.x[c], line);
    else next.y[c] = mirrored(p.y[c], line);
    next.turn[c] = p.turn[c] ^ (across ? 1 : 2);
    const k = spot(next.x[c], next.y[c]);
    const z = height.get(k) ?? 0;
    if (z >= MAX_LAYERS) return null;
    next.z[c] = z;
    height.set(k, z + 1);
  }
  return next;
}

/** Short text that is equal exactly when two sheets lie the same way (wherever on the table). */
export function paperKey(p: Paper): string {
  let mx = 127;
  let my = 127;
  for (let i = 0; i < p.x.length; i++) {
    mx = Math.min(mx, p.x[i]);
    my = Math.min(my, p.y[i]);
  }
  let s = "";
  for (let i = 0; i < p.x.length; i++)
    s += String.fromCharCode(
      (p.x[i] - mx) | ((p.y[i] - my) << 5) | (p.turn[i] << 10) | (p.z[i] << 12),
    );
  return s;
}
