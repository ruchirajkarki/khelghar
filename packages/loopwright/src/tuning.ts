/** Every number that decides how the ride feels. Re-run the tests after touching one. */

export const G = 9.81;
/** Simulation step, seconds. */
export const DT = 1 / 60;
/** Distance between stored track samples, metres. */
export const DS = 0.5;

export const TUNING = {
  /** Track laid ahead of the wheels, in seconds of travel, and its limits in metres. */
  leadTime: 1.75,
  leadMin: 24,
  leadMax: 72,
  /** Tightest bends, metres. */
  radiusUp: 9,
  radiusDown: 11,
  radiusSide: 10,
  /** Hardest pushes the rails will give, in g on top of gravity. */
  pushUp: 4.4,
  pushDown: 2.3,
  pushSide: 3.6,
  /** How far the rails take to answer the thumb, metres. */
  answer: 2.6,
  /** Room the train needs round the rails. */
  clearance: 1.7,
  /** Lowest the rails go above the ground. */
  skim: 1.1,
  /** Rolling and air resistance, m/s2 and 1/m. */
  roll: 0.1,
  drag: 0.00028,
  /** The tyre drive under the rails: it holds this speed while there is some left. */
  driveSpeed: 6.5,
  driveMetres: 90,
  /** Track torn back when the rails hit something solid. */
  tearBack: 26,
  /** How strongly rings and doorways draw the rails in, 0 to 1. */
  magnet: 0.75,
  carLength: 2.9,
  topSpeed: 46,
} as const;
