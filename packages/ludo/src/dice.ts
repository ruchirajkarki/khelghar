/**
 * Seeded randomness for tests, all-bot games and replays. Real games roll
 * with a secure source instead: the game server (crypto.randomInt) online,
 * the browser (crypto.getRandomValues) in a solo game.
 */

/** mulberry32: a small, fast, seeded generator giving numbers in [0, 1). */
export function seededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A die from a seed: the same seed gives the same rolls on every device. */
export function seededDice(seed: number): () => number {
  const rng = seededRng(seed);
  return () => 1 + Math.floor(rng() * 6);
}
