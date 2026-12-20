/**
 * The Ludo board: a 15 x 15 cross. Four yards in the corners, a loop of 52
 * squares around the arms, a home column of 5 squares up the middle of each
 * arm, and home in the centre.
 *
 * Positions are counted from each side's own start square, so the rules
 * never need to know where a side sits:
 *
 *   BASE (-1)        in the yard
 *   0 .. 50          the loop, 0 is the side's start square
 *   51               the square just before the start; only reached when a
 *                    token may not turn into its home column yet and goes
 *                    round again (the "capture to enter" house rule)
 *   52 .. 56         the home column
 *   HOME (57)        home, finished
 *
 * Grid cells are [x, y] with y down. Corner 0 is the top-left yard, then
 * clockwise: 1 top right, 2 bottom right, 3 bottom left.
 */

export type Corner = 0 | 1 | 2 | 3;
export type Cell = readonly [number, number];

export const GRID = 15;
/** Squares in the loop. */
export const TRACK = 52;
/** Squares between two sides' start squares. */
export const ARM = 13;
export const BASE = -1;
/** The last loop square before a side turns into its home column. */
export const ENTRY = 50;
/** The square before the start, only used when going round again. */
export const LOOP_END = 51;
export const COLUMN_START = 52;
export const HOME = 57;
/** Steps from the start square to home. */
export const STEPS_TO_HOME = HOME - 1;

/** Which corners play, by number of players: two players sit opposite. */
export const CORNERS_FOR: Record<2 | 3 | 4, readonly Corner[]> = {
  2: [0, 2],
  3: [0, 1, 2],
  4: [0, 1, 2, 3],
};

/** Quarter turn clockwise around the board's centre, in cell units. */
const turnCell = ([x, y]: Cell): Cell => [GRID - 1 - y, x];
/** Same for a point (cell centres are at +0.5). */
const turnPoint = ([x, y]: Cell): Cell => [GRID - y, x];

function turned<T>(v: T, times: number, f: (v: T) => T): T {
  let out = v;
  for (let i = 0; i < times; i++) out = f(out);
  return out;
}

/** Corner 0's stretch of the loop: its start square and the 12 after it. */
const FIRST_ARM: Cell[] = [
  [1, 6],
  [2, 6],
  [3, 6],
  [4, 6],
  [5, 6],
  [6, 5],
  [6, 4],
  [6, 3],
  [6, 2],
  [6, 1],
  [6, 0],
  [7, 0],
  [8, 0],
];

/** The loop's cells by absolute square 0..51 (square 0 is corner 0's start). */
export const TRACK_CELLS: readonly Cell[] = [0, 1, 2, 3].flatMap((k) =>
  FIRST_ARM.map((c) => turned(c, k, turnCell)),
);

/** Each corner's home column, from the arm's end inwards. */
export const COLUMN_CELLS: readonly (readonly Cell[])[] = [0, 1, 2, 3].map((k) =>
  [1, 2, 3, 4, 5].map((x) => turned([x, 7] as Cell, k, turnCell)),
);

/** The four spots in each yard where waiting tokens stand (points, cell units). */
export const YARD_SPOTS: readonly (readonly Cell[])[] = [0, 1, 2, 3].map((k) =>
  (
    [
      [2, 2],
      [4, 2],
      [2, 4],
      [4, 4],
    ] as Cell[]
  ).map((p) => turned(p, k, turnPoint)),
);

/** The centre of home (a point, cell units). */
export const HOME_POINT: Cell = [GRID / 2, GRID / 2];

/** The absolute loop square of a corner's start. */
export const startSquare = (corner: Corner) => corner * ARM;

/** Absolute loop square for a position on the loop, or null off the loop. */
export function squareOf(corner: Corner, pos: number): number | null {
  if (pos < 0 || pos > LOOP_END) return null;
  return (startSquare(corner) + pos) % TRACK;
}

/** Start squares and the star square 8 after each start. */
export function isStarSquare(square: number) {
  return square % ARM === 8;
}
export function isStartSquare(square: number) {
  return square % ARM === 0;
}
export function isSafeSquare(square: number) {
  return isStartSquare(square) || isStarSquare(square);
}

/**
 * Where a position is on the grid, as a cell, or null for the yard and home
 * (they have their own spots). For drawing and tests.
 */
export function cellOf(corner: Corner, pos: number): Cell | null {
  const sq = squareOf(corner, pos);
  if (sq !== null) return TRACK_CELLS[sq];
  if (pos >= COLUMN_START && pos < HOME) return COLUMN_CELLS[corner][pos - COLUMN_START];
  return null;
}
