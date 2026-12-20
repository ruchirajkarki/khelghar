/**
 * The square where the battle happens: a brick-paved Durbar-style square
 * with a temple plinth in the middle, four stone chaityas, four market
 * stalls and four stone water spouts (dhunge dhara) where tanks refill fast.
 *
 * World units: the square is ARENA_W x ARENA_H. The layout is point-symmetric
 * around the centre, so both teams get exactly the same ground.
 * Team 0 starts on the west side, team 1 on the east side.
 */

export const ARENA_W = 48;
export const ARENA_H = 30;

/** Paint grid: one cell is CELL x CELL world units. */
export const CELL = 0.5;
export const GRID_W = ARENA_W / CELL;
export const GRID_H = ARENA_H / CELL;

export interface RectObstacle {
  kind: "temple" | "stall";
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CircleObstacle {
  kind: "chaitya";
  x: number;
  y: number;
  r: number;
}

export type Obstacle = RectObstacle | CircleObstacle;

/** Mirror a point through the centre of the square. */
const mirror = (x: number, y: number) => [ARENA_W - x, ARENA_H - y] as const;

function mirroredRect(
  kind: RectObstacle["kind"],
  x: number,
  y: number,
  w: number,
  h: number,
): RectObstacle[] {
  const [mx, my] = mirror(x + w, y + h);
  return [
    { kind, x, y, w, h },
    { kind, x: mx, y: my, w, h },
  ];
}

function mirroredCircle(x: number, y: number, r: number): CircleObstacle[] {
  const [mx, my] = mirror(x, y);
  return [
    { kind: "chaitya", x, y, r },
    { kind: "chaitya", x: mx, y: my, r },
  ];
}

export const OBSTACLES: readonly Obstacle[] = [
  // The temple plinth in the middle.
  { kind: "temple", x: 20, y: 11.5, w: 8, h: 7 },
  // Market stalls along the top and bottom edges.
  ...mirroredRect("stall", 14, 3, 4.5, 2.2),
  ...mirroredRect("stall", 29.5, 3, 4.5, 2.2),
  // Stone chaityas.
  ...mirroredCircle(11, 8, 1.3),
  ...mirroredCircle(11, 22, 1.3),
];

export interface Spout {
  x: number;
  y: number;
  r: number;
}

/** Stone water spouts: standing here fills your tank fast. */
export const SPOUTS: readonly Spout[] = [
  { x: 24, y: 1.6, r: 1.4 },
  { x: 24, y: ARENA_H - 1.6, r: 1.4 },
  { x: 4, y: 3, r: 1.4 },
  { x: ARENA_W - 4, y: ARENA_H - 3, r: 1.4 },
];

/** Where each team starts: spread down its own side. */
export function spawnPoint(team: 0 | 1, slot: number, teamSize: number): { x: number; y: number } {
  const gap = ARENA_H / (teamSize + 1);
  const y = gap * (slot + 1);
  const x = 3;
  return team === 0 ? { x, y } : { x: ARENA_W - x, y: ARENA_H - y };
}

export function insideObstacle(x: number, y: number, pad = 0): boolean {
  for (const o of OBSTACLES) {
    if (o.kind === "chaitya") {
      const dx = x - o.x,
        dy = y - o.y;
      if (dx * dx + dy * dy < (o.r + pad) ** 2) return true;
    } else if (x > o.x - pad && x < o.x + o.w + pad && y > o.y - pad && y < o.y + o.h + pad) {
      return true;
    }
  }
  return false;
}

export function inSpout(x: number, y: number): boolean {
  return SPOUTS.some((s) => (x - s.x) ** 2 + (y - s.y) ** 2 < s.r * s.r);
}

/** Cells you can paint: the ground, not under a temple, stall or chaitya. */
export const PAINTABLE: Uint8Array = (() => {
  const out = new Uint8Array(GRID_W * GRID_H);
  for (let gy = 0; gy < GRID_H; gy++) {
    for (let gx = 0; gx < GRID_W; gx++) {
      out[gy * GRID_W + gx] = insideObstacle((gx + 0.5) * CELL, (gy + 0.5) * CELL) ? 0 : 1;
    }
  }
  return out;
})();

export const PAINTABLE_COUNT = PAINTABLE.reduce((n, v) => n + v, 0);

/**
 * Push a round body of radius r out of every obstacle and keep it inside
 * the square. Returns the corrected position.
 */
export function collide(x: number, y: number, r: number): { x: number; y: number } {
  for (let pass = 0; pass < 2; pass++) {
    for (const o of OBSTACLES) {
      if (o.kind === "chaitya") {
        const dx = x - o.x,
          dy = y - o.y;
        const d = Math.hypot(dx, dy);
        const min = o.r + r;
        if (d < min) {
          const nx = d > 1e-6 ? dx / d : 1,
            ny = d > 1e-6 ? dy / d : 0;
          x = o.x + nx * min;
          y = o.y + ny * min;
        }
      } else {
        const cx = Math.max(o.x, Math.min(x, o.x + o.w));
        const cy = Math.max(o.y, Math.min(y, o.y + o.h));
        const dx = x - cx,
          dy = y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < r * r) {
          if (d2 > 1e-9) {
            const d = Math.sqrt(d2);
            x = cx + (dx / d) * r;
            y = cy + (dy / d) * r;
          } else {
            // Centre is inside the rectangle: leave by the nearest side.
            const left = x - o.x,
              right = o.x + o.w - x,
              top = y - o.y,
              bottom = o.y + o.h - y;
            const m = Math.min(left, right, top, bottom);
            if (m === left) x = o.x - r;
            else if (m === right) x = o.x + o.w + r;
            else if (m === top) y = o.y - r;
            else y = o.y + o.h + r;
          }
        }
      }
    }
    x = Math.max(r, Math.min(ARENA_W - r, x));
    y = Math.max(r, Math.min(ARENA_H - r, y));
  }
  return { x, y };
}
