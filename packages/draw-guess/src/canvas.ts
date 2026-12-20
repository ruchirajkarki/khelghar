/**
 * The shared drawing: a list of strokes on a fixed 1000 x 750 board.
 *
 * The drawer sends small ops (start a stroke, add points, undo, clear); the
 * server checks them with `applyOp` and passes them on, and every browser
 * applies the same ops to draw the same picture. Coordinates are whole
 * numbers in board units, so the picture scales to any screen size.
 */
export const BOARD_W = 1000;
export const BOARD_H = 750;

/**
 * Colour slots, not colours: the theme decides what each slot looks like.
 * Slot 0 is the eraser (paints the board's own colour).
 */
export const COLOR_SLOTS = 12;
export const ERASER = 0;
export const BRUSH_SIZES = [4, 10, 20, 40] as const;

/** Limits so one drawer can't flood the room. */
export const MAX_POINTS_PER_OP = 64;
export const MAX_POINTS_PER_TURN = 30_000;
export const MAX_STROKES_PER_TURN = 2_000;

export interface Stroke {
  id: number;
  color: number;
  size: number;
  /** Flat list: x0, y0, x1, y1, ... */
  points: number[];
}

export type DrawOp =
  | { t: "start"; id: number; color: number; size: number; x: number; y: number }
  | { t: "add"; id: number; pts: number[] }
  | { t: "undo" }
  | { t: "clear" };

export interface Drawing {
  strokes: Stroke[];
  /** Points across all strokes this turn, including undone ones. */
  pointBudgetUsed: number;
}

export const emptyDrawing = (): Drawing => ({ strokes: [], pointBudgetUsed: 0 });

const int = (v: unknown, lo: number, hi: number) => {
  const n = typeof v === "number" && Number.isFinite(v) ? Math.round(v) : NaN;
  return Number.isNaN(n) ? null : Math.min(hi, Math.max(lo, n));
};

/**
 * Check an op from the network and turn it into a clean one, or null to drop
 * it. Points are clamped to the board.
 */
export function cleanOp(raw: unknown): DrawOp | null {
  if (!raw || typeof raw !== "object") return null;
  const op = raw as Record<string, unknown>;
  switch (op.t) {
    case "start": {
      const id = int(op.id, 0, 1e9);
      const color = int(op.color, 0, COLOR_SLOTS - 1);
      const size = int(op.size, 1, 1000);
      const x = int(op.x, 0, BOARD_W);
      const y = int(op.y, 0, BOARD_H);
      if (id === null || color === null || size === null || x === null || y === null) return null;
      if (!(BRUSH_SIZES as readonly number[]).includes(size)) return null;
      return { t: "start", id, color, size, x, y };
    }
    case "add": {
      const id = int(op.id, 0, 1e9);
      if (id === null || !Array.isArray(op.pts)) return null;
      if (op.pts.length === 0 || op.pts.length % 2 || op.pts.length > MAX_POINTS_PER_OP * 2) {
        return null;
      }
      const pts: number[] = [];
      for (let i = 0; i < op.pts.length; i += 2) {
        const x = int(op.pts[i], 0, BOARD_W);
        const y = int(op.pts[i + 1], 0, BOARD_H);
        if (x === null || y === null) return null;
        pts.push(x, y);
      }
      return { t: "add", id, pts };
    }
    case "undo":
      return { t: "undo" };
    case "clear":
      return { t: "clear" };
    default:
      return null;
  }
}

/**
 * Apply a clean op. Returns the new drawing, or null if the op doesn't fit
 * (unknown stroke, over the limits), in which case it shouldn't be sent on.
 */
export function applyOp(d: Drawing, op: DrawOp): Drawing | null {
  switch (op.t) {
    case "start": {
      if (d.strokes.length >= MAX_STROKES_PER_TURN) return null;
      if (d.pointBudgetUsed + 1 > MAX_POINTS_PER_TURN) return null;
      if (d.strokes.some((s) => s.id === op.id)) return null;
      return {
        strokes: [
          ...d.strokes,
          { id: op.id, color: op.color, size: op.size, points: [op.x, op.y] },
        ],
        pointBudgetUsed: d.pointBudgetUsed + 1,
      };
    }
    case "add": {
      const last = d.strokes.at(-1);
      // Points only go on the stroke being drawn right now.
      if (!last || last.id !== op.id) return null;
      const n = op.pts.length / 2;
      if (d.pointBudgetUsed + n > MAX_POINTS_PER_TURN) return null;
      return {
        strokes: [...d.strokes.slice(0, -1), { ...last, points: [...last.points, ...op.pts] }],
        pointBudgetUsed: d.pointBudgetUsed + n,
      };
    }
    case "undo":
      if (d.strokes.length === 0) return null;
      return { ...d, strokes: d.strokes.slice(0, -1) };
    case "clear":
      if (d.strokes.length === 0) return null;
      return { ...d, strokes: [] };
  }
}
