import { describe, expect, it } from "vitest";
import {
  BASE,
  COLUMN_CELLS,
  COLUMN_START,
  type Corner,
  cellOf,
  ENTRY,
  GRID,
  HOME,
  isSafeSquare,
  isStarSquare,
  LOOP_END,
  squareOf,
  startSquare,
  TRACK,
  TRACK_CELLS,
  YARD_SPOTS,
} from "./board";

const adjacent = (a: readonly number[], b: readonly number[]) =>
  Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
const key = (c: readonly number[]) => `${c[0]},${c[1]}`;

describe("the Ludo board", () => {
  it("has a closed loop of 52 different squares, each next to the one before", () => {
    expect(TRACK_CELLS).toHaveLength(TRACK);
    expect(new Set(TRACK_CELLS.map(key)).size).toBe(TRACK);
    let diagonals = 0;
    for (let i = 0; i < TRACK; i++) {
      const a = TRACK_CELLS[i];
      const b = TRACK_CELLS[(i + 1) % TRACK];
      if (adjacent(a, b)) continue;
      // The loop cuts across the four inner corners of the cross, as on every Ludo board.
      expect(Math.abs(a[0] - b[0])).toBe(1);
      expect(Math.abs(a[1] - b[1])).toBe(1);
      diagonals++;
    }
    expect(diagonals).toBe(4);
    for (const [x, y] of TRACK_CELLS) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(GRID);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(GRID);
      // Only the arms of the cross, never a yard or the centre.
      const inArm = (x >= 6 && x <= 8) || (y >= 6 && y <= 8);
      expect(inArm).toBe(true);
      expect(x >= 6 && x <= 8 && y >= 6 && y <= 8).toBe(false);
    }
  });

  it("puts the start squares one arm apart, clockwise from the top left", () => {
    expect(TRACK_CELLS[startSquare(0)]).toEqual([1, 6]);
    expect(TRACK_CELLS[startSquare(1)]).toEqual([8, 1]);
    expect(TRACK_CELLS[startSquare(2)]).toEqual([13, 8]);
    expect(TRACK_CELLS[startSquare(3)]).toEqual([6, 13]);
  });

  it("joins each home column to its side's last loop square and runs it to the centre", () => {
    for (const corner of [0, 1, 2, 3] as Corner[]) {
      const col = COLUMN_CELLS[corner];
      expect(col).toHaveLength(5);
      expect(adjacent(cellOf(corner, ENTRY)!, col[0])).toBe(true);
      for (let i = 1; i < 5; i++) expect(adjacent(col[i - 1], col[i])).toBe(true);
      // The last column square touches the 3 x 3 centre (home).
      const [x, y] = col[4];
      const nextIn = [x + Math.sign(7 - x), y + Math.sign(7 - y)];
      expect(nextIn[0] >= 6 && nextIn[0] <= 8 && nextIn[1] >= 6 && nextIn[1] <= 8).toBe(true);
      // Column squares are not on the loop.
      for (const c of col) expect(TRACK_CELLS.map(key)).not.toContain(key(c));
      // The square before the start (only used going round again) is next to the start.
      expect(adjacent(cellOf(corner, LOOP_END)!, cellOf(corner, 0)!)).toBe(true);
    }
  });

  it("maps positions to squares from each side's own start", () => {
    expect(squareOf(0, 0)).toBe(0);
    expect(squareOf(1, 0)).toBe(13);
    expect(squareOf(3, 20)).toBe((39 + 20) % 52);
    expect(squareOf(2, LOOP_END)).toBe(25);
    expect(squareOf(0, BASE)).toBeNull();
    expect(squareOf(0, COLUMN_START)).toBeNull();
    expect(squareOf(0, HOME)).toBeNull();
    expect(cellOf(0, BASE)).toBeNull();
    expect(cellOf(0, HOME)).toBeNull();
    expect(cellOf(1, COLUMN_START)).toEqual(COLUMN_CELLS[1][0]);
  });

  it("has 8 safe squares: the starts and a star 8 after each", () => {
    const safe = Array.from({ length: TRACK }, (_, i) => i).filter(isSafeSquare);
    expect(safe).toEqual([0, 8, 13, 21, 26, 34, 39, 47]);
    expect(isStarSquare(8)).toBe(true);
    expect(isStarSquare(0)).toBe(false);
  });

  it("puts four yard spots inside each corner yard", () => {
    for (const corner of [0, 1, 2, 3] as Corner[]) {
      const spots = YARD_SPOTS[corner];
      expect(spots).toHaveLength(4);
      const xs = spots.map((s) => s[0]);
      const ys = spots.map((s) => s[1]);
      const left = corner === 0 || corner === 3;
      const top = corner === 0 || corner === 1;
      for (const x of xs) expect(left ? x < 6 : x > 9).toBe(true);
      for (const y of ys) expect(top ? y < 6 : y > 9).toBe(true);
    }
  });
});
