/** Every number that decides how swinging feels. Units: a hanging gibbon is about 2.4 long. */
export const TUNING = {
  /** Steps a second. */
  hz: 120,
  gravity: 15,
  /** From the hand to the middle of the body, hanging. */
  arm: 2.4,
  /** How far off a hand can still catch. */
  reach: 3.7,
  /** How fast a stretched catch is pulled in to arm's length. */
  reel: 9,
  /** Speed at the bottom of a swing the gibbon pumps up to, and what full flow adds. */
  pumpTo: 9.6,
  flowSpeed: 3.4,
  pump: 16,
  /** How quickly the swing turns to where you steer. */
  turn: 4.2,
  /** How far steering turns the swing, in radians. */
  steer: 0.85,
  /** Letting go: a kick of the legs, and more for a well-timed one. */
  kick: 1.5,
  sweet: 1.1,
  /** The weakest a launch can be, and a hop from hanging still. */
  least: 7.8,
  hop: 6.3,
  /** Best launch angles, in radians. */
  low: 0.5,
  high: 0.92,
  /** Sideways push in the air. */
  airSteer: 9,
  /** Help toward the hold being reached for. */
  help: 11,
  helpUp: 10,
  /** Fastest ever. */
  top: 18,
  /** Leaf: how slowly it falls, how fast it glides. */
  leafFall: 3.2,
  leafGlide: 8.5,
  leafTime: 2.4,
  /** Below the line of holds, this far down is a fall. */
  depth: 11,
  /** A fall: lying there, then the toss back. */
  lie: 0.5,
  toss: 0.8,
  wallTime: 1.8,
  wallSpeed: 10.5,
  slideLow: 8,
  slideTop: 19,
} as const;

export const DT = 1 / TUNING.hz;
