/**
 * Moving a round body through the streets without passing through houses.
 * Shared by the server (the authority) and the browser (which predicts its
 * own runner so controls feel instant). Pure: same input, same result.
 */
import { type Grid, isSolidAt, TILE } from "./map";

export interface Point {
  x: number;
  y: number;
}

/** Push a circle out of every solid tile it overlaps. */
function resolve(g: Grid, p: Point, r: number) {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    const c0 = Math.floor((p.x - r) / TILE),
      c1 = Math.floor((p.x + r) / TILE);
    const r0 = Math.floor((p.y - r) / TILE),
      r1 = Math.floor((p.y + r) / TILE);
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        if (!isSolidAt(g, col, row)) continue;
        const left = col * TILE,
          top = row * TILE;
        const cx = Math.max(left, Math.min(p.x, left + TILE));
        const cy = Math.max(top, Math.min(p.y, top + TILE));
        const dx = p.x - cx,
          dy = p.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r * r) continue;
        if (d2 > 1e-9) {
          const d = Math.sqrt(d2);
          p.x += (dx / d) * (r - d);
          p.y += (dy / d) * (r - d);
        } else {
          // Centre inside the tile: leave by the nearest side.
          const outs = [
            { d: p.x - left, x: left - r, y: p.y },
            { d: left + TILE - p.x, x: left + TILE + r, y: p.y },
            { d: p.y - top, x: p.x, y: top - r },
            { d: top + TILE - p.y, x: p.x, y: top + TILE + r },
          ].sort((a, b) => a.d - b.d);
          p.x = outs[0]!.x;
          p.y = outs[0]!.y;
        }
        moved = true;
      }
    }
    if (!moved) return;
  }
}

/**
 * Move a body of radius `r` by (vx, vy) units per second for `dtMs`.
 * It slides along walls and round corners, so a runner who clips a corner
 * slips into the lane instead of stopping dead.
 */
export function moveBody(
  g: Grid,
  from: Point,
  vx: number,
  vy: number,
  dtMs: number,
  r: number,
): Point {
  const p = { x: from.x, y: from.y };
  const dx = (vx * dtMs) / 1000;
  const dy = (vy * dtMs) / 1000;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (r * 0.5)));
  for (let s = 0; s < steps; s++) {
    p.x += dx / steps;
    resolve(g, p, r);
    p.y += dy / steps;
    resolve(g, p, r);
  }
  // Never leave the map.
  p.x = Math.max(r, Math.min(g.width - r, p.x));
  p.y = Math.max(r, Math.min(g.height - r, p.y));
  return p;
}

/** Clamp a stick direction to length 1 at most (tiny pushes count as none). */
export function clampStick(x: unknown, y: unknown): Point {
  let sx = typeof x === "number" && Number.isFinite(x) ? x : 0;
  let sy = typeof y === "number" && Number.isFinite(y) ? y : 0;
  const len = Math.hypot(sx, sy);
  if (len < 0.08) return { x: 0, y: 0 };
  if (len > 1) {
    sx /= len;
    sy /= len;
  }
  return { x: sx, y: sy };
}

export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
