/** Every number that decides how moving feels, one column per size. Metres and seconds. */

export type Size = 0 | 1 | 2;
export const TINY: Size = 0;
export const NORMAL: Size = 1;
export const HUGE: Size = 2;

export const STEP = 1 / 60;

export interface Body {
  /** Height and radius. */
  h: number;
  r: number;
  run: number;
  /** How fast she gets to full speed, stops, and turns in the air. */
  accel: number;
  brake: number;
  air: number;
  /** Speed above a run fades at this rate, per second. */
  fade: number;
  /** Straight up, for a held jump. */
  jump: number;
  rise: number;
  fall: number;
  /** Fastest fall. */
  sink: number;
  /** Highest thing she simply walks up. */
  step: number;
  climb: number;
  /** Air drag, which stops the smallest from flying away. */
  drag: number;
}

const speed = (height: number, gravity: number) => Math.sqrt(2 * height * gravity);

export const BODY: readonly [Body, Body, Body] = [
  {
    h: 0.07,
    r: 0.015,
    run: 0.85,
    accel: 11,
    brake: 9,
    air: 5,
    fade: 1.1,
    jump: speed(0.2, 4.6),
    rise: 4.6,
    fall: 6.4,
    sink: 1.7,
    step: 0.016,
    climb: 0.46,
    drag: 0.12,
  },
  {
    h: 1.4,
    r: 0.27,
    run: 6.2,
    accel: 62,
    brake: 52,
    air: 26,
    fade: 1.5,
    jump: speed(1.65, 23),
    rise: 23,
    fall: 33,
    sink: 19,
    step: 0.42,
    climb: 2.6,
    drag: 0,
  },
  {
    h: 11.2,
    r: 1.75,
    run: 14,
    accel: 40,
    brake: 34,
    air: 13,
    fade: 1.6,
    jump: speed(6.4, 32),
    rise: 32,
    fall: 46,
    sink: 40,
    step: 2.6,
    climb: 0,
    drag: 0,
  },
];

export const TUNING = {
  /** A jump still counts this long after leaving a ledge, or this early before landing. */
  coyote: 0.11,
  buffer: 0.14,
  /** Letting go of jump early keeps this much of the rise. */
  cut: 0.45,
  /** How long a change of size takes. */
  growTime: 0.24,
  shrinkTime: 0.1,
  /** Shortest time between changes. */
  changeGap: 0.12,
  /** Going up faster than this doesn't carry over to the smaller body. */
  carryUp: [2.6, 12.5, 99] as const,
  /** After shrinking at speed she shoots along, hardly slowing, for this long. */
  dart: 0.75,
  dartFrom: 2.4,
  dartFade: 0.35,
  /** Holding jump while tiny: her coat catches the air. */
  glideSink: 0.34,
  glideRun: 1.25,
  /** Growing in the air makes her drop like a boulder. */
  heavy: 1.55,
  /** ...after a hop, this much of a jump. */
  pop: 0.6,
  /** Pushed back when there is no room to grow. */
  blockedPause: 0.35,
  mantle: 0.24,
  tumble: 0.62,
  /** Swimming: how deep before she floats, as a share of her height. */
  float: 0.62,
  swim: [0.42, 2.7, 9] as const,
} as const;
