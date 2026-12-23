/** Seeded random numbers (mulberry32): the same seed gives the same numbers on every device. */
export type Rng = () => number;

export function makeRng(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable number from some text, for seeds. */
export function hashText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Sine of a turn (1 = a full circle), from plain arithmetic. Browsers may
 * round Math.sin differently, and one last digit is enough to change a race.
 */
export function sinTurn(turn: number): number {
  let t = turn - Math.floor(turn);
  const neg = t > 0.5;
  if (neg) t -= 0.5;
  if (t > 0.25) t = 0.5 - t;
  const x = t * 6.283185307179586;
  const x2 = x * x;
  const s =
    x * (1 + x2 * (-1 / 6 + x2 * (1 / 120 + x2 * (-1 / 5040 + x2 * (1 / 362880 - x2 / 39916800)))));
  return neg ? -s : s;
}
export const cosTurn = (turn: number) => sinTurn(turn + 0.25);
