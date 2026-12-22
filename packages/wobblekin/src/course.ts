/** The ground a wobblekin runs on. Everything is a function of x, the way forward. */

export type Piece =
  | { kind: "flat"; long: number }
  /** A round log lying across the path. */
  | { kind: "log"; high: number }
  /** Up one side and down the other, in loose sand. */
  | { kind: "dune"; high: number; long: number }
  | { kind: "stream"; long: number; deep: number }
  /** A roof this far above the ground. */
  | { kind: "tunnel"; long: number; roof: number }
  | { kind: "gap"; wide: number }
  /** A steady blow in the face. */
  | { kind: "wind"; long: number; force: number }
  /** Small uneven stones. */
  | { kind: "rubble"; long: number; high: number };

export interface Zone {
  kind: Exclude<Piece["kind"], "flat">;
  from: number;
  to: number;
  /** The piece's main number: height, depth, roof, width or force. */
  size: number;
  /** Ground height where it starts. */
  base: number;
}

export interface Course {
  /** Where the finish is. */
  length: number;
  zones: readonly Zone[];
  /** Ground heights every STEP metres, from START. */
  heights: Float64Array;
  /** The slope at each of those points. */
  slopes: Float64Array;
  tunnels: readonly Zone[];
  /** Carry an egg on your back. */
  egg: boolean;
}

export const STEP = 0.05;
export const START = -8;
const TAIL_ROOM = 14;
export const LEAD_IN = 2.5;
export const GAP_DEPTH = 1.1;
const LIP = 0.45;
const BANK = 2.2;

const smooth = (t: number) => t * t * (3 - 2 * t);

export function buildCourse(pieces: readonly Piece[], egg = false): Course {
  const zones: Zone[] = [];
  let x = LEAD_IN;
  for (const p of pieces) {
    const long =
      p.kind === "log" ? p.high * 3.4 : p.kind === "gap" ? p.wide : "long" in p ? p.long : 0;
    if (p.kind !== "flat") {
      const size =
        p.kind === "stream"
          ? p.deep
          : p.kind === "tunnel"
            ? p.roof
            : p.kind === "gap"
              ? p.wide
              : p.kind === "wind"
                ? p.force
                : p.high;
      zones.push({ kind: p.kind, from: x, to: x + long, size, base: 0 });
    }
    x += long;
  }
  const length = x + 1;
  const heights = new Float64Array(Math.ceil((length + TAIL_ROOM - START) / STEP) + 1);
  for (let i = 0; i < heights.length; i++) heights[i] = shape(zones, START + i * STEP);
  const slopes = new Float64Array(heights.length);
  for (let i = 1; i < slopes.length - 1; i++)
    slopes[i] = (heights[i + 1] - heights[i - 1]) / (2 * STEP);
  return {
    length,
    zones,
    heights,
    slopes,
    tunnels: zones.filter((z) => z.kind === "tunnel"),
    egg,
  };
}

function shape(zones: readonly Zone[], x: number): number {
  for (const z of zones) {
    if (x < z.from || x > z.to) continue;
    const t = (x - z.from) / (z.to - z.from);
    const edge = Math.min(x - z.from, z.to - x);
    switch (z.kind) {
      case "log": {
        // A half-sunk log, with earth banked up against it.
        const u = t * 2 - 1;
        return z.size * (1 - u * u);
      }
      case "dune":
        // Steep up, gentle down.
        return z.size * (t < 0.6 ? smooth(t / 0.6) : smooth((1 - t) / 0.4));
      case "stream":
        return -z.size * smooth(Math.min(1, edge / BANK));
      case "gap":
        // Worn, rounded lips, so a toe that dips in slides out again.
        return -GAP_DEPTH * smooth(Math.min(1, edge / LIP));
      case "rubble": {
        const k = Math.floor((x - z.from) / 0.7);
        const u = ((x - z.from) / 0.7 - k) * 2 - 1;
        const high = z.size * (0.45 + 0.55 * (((k * 7 + 3) % 5) / 4));
        return high * (1 - u * u) * Math.min(1, edge / 0.4);
      }
      default:
        return 0;
    }
  }
  return 0;
}

export function groundAt(c: Course, x: number): number {
  const f = (x - START) / STEP;
  if (f <= 0) return c.heights[0];
  const i = Math.floor(f);
  if (i >= c.heights.length - 1) return c.heights[c.heights.length - 1];
  const t = f - i;
  return c.heights[i] * (1 - t) + c.heights[i + 1] * t;
}

/** Streams fill to just below their banks. */
export const WATER_LEVEL = -0.12;

export function zoneAt(c: Course, x: number): Zone | undefined {
  for (const z of c.zones) if (x >= z.from && x <= z.to) return z;
  return undefined;
}
