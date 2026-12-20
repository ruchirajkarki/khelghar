/**
 * Board geometry, in millimetres, close to a tournament board.
 * Origin is the top-left corner of the playing surface, y grows downwards.
 *
 * Every seat plays from one of four sides. Side 0 is the bottom edge, then
 * 1 right, 2 top, 3 left, so turns go round the board. Positions for any
 * side are worked out by turning the bottom side's numbers by whole
 * quarter turns, which is exact arithmetic (no sin/cos), so the browser
 * and the server always agree.
 */

/** Playing surface, inside the frame. */
export const BOARD = 740;
export const CENTER = BOARD / 2;
export const POCKET_RADIUS = 22.25;
/** Pocket centres sit this far in from each edge. */
export const POCKET_INSET = 22.25;
export const COIN_RADIUS = 15.9;
export const STRIKER_RADIUS = 20.6;
/** Masses in grams: the striker is heavier than a coin. */
export const COIN_MASS = 5.5;
export const STRIKER_MASS = 15;
/** Striker centre: this far from the player's edge, between the two base lines. */
export const BASELINE_FROM_EDGE = 118;
/** Half the base line length (striker centre may sit anywhere on it). */
export const BASELINE_HALF = 235;
/** Inner circle (queen spot) and outer centre circle. */
export const CENTER_CIRCLE = 15.9;
export const OUTER_CIRCLE = 85;

export type Side = 0 | 1 | 2 | 3;

export interface Vec {
  x: number;
  y: number;
}

export const POCKETS: readonly Vec[] = [
  { x: POCKET_INSET, y: POCKET_INSET },
  { x: BOARD - POCKET_INSET, y: POCKET_INSET },
  { x: BOARD - POCKET_INSET, y: BOARD - POCKET_INSET },
  { x: POCKET_INSET, y: BOARD - POCKET_INSET },
];

/** Turn a point given for the bottom side so it belongs to `side`. */
export function rotatePoint(p: Vec, side: Side): Vec {
  switch (side) {
    case 0:
      return { x: p.x, y: p.y };
    case 1: // right edge: bottom -> right is a quarter turn anticlockwise on screen
      return { x: p.y, y: BOARD - p.x };
    case 2:
      return { x: BOARD - p.x, y: BOARD - p.y };
    case 3:
      return { x: BOARD - p.y, y: p.x };
  }
}

/** Turn a direction given for the bottom side so it belongs to `side`. */
export function rotateDir(d: Vec, side: Side): Vec {
  switch (side) {
    case 0:
      return { x: d.x, y: d.y };
    case 1:
      return { x: d.y, y: -d.x };
    case 2:
      return { x: -d.x, y: -d.y };
    case 3:
      return { x: -d.y, y: d.x };
  }
}

/** The reverse of rotatePoint: board point -> as seen from the bottom side. */
export function toLocalPoint(p: Vec, side: Side): Vec {
  return rotatePoint(p, ((4 - side) % 4) as Side);
}

export function toLocalDir(d: Vec, side: Side): Vec {
  return rotateDir(d, ((4 - side) % 4) as Side);
}

/**
 * Where the striker sits for a side. `t` runs 0..1 along the base line,
 * left to right as that player looks at the board.
 */
export function strikerSpot(side: Side, t: number): Vec {
  const tt = Math.min(1, Math.max(0, t));
  const local = {
    x: CENTER - BASELINE_HALF + tt * 2 * BASELINE_HALF,
    y: BOARD - BASELINE_FROM_EDGE,
  };
  return rotatePoint(local, side);
}

/** Which side a seat plays from: 2 players face each other, 4 go round. */
export function sideOfSeat(seat: number, seats: number): Side {
  if (seats === 2) return (seat === 0 ? 0 : 2) as Side;
  return (seat % 4) as Side;
}
