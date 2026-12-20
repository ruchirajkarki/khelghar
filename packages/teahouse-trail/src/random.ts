/** Small seeded random numbers, so the same save and day always play out the same way. */

/** mulberry32: returns numbers in [0, 1). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The random stream for one day of one game. */
export function dayRandom(seed: number, day: number): () => number {
  return seededRandom(
    (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(day + 1, 0xc2b2ae35)) >>> 0,
  );
}

export function randInt(rand: () => number, min: number, max: number): number {
  return min + Math.floor(rand() * (max - min + 1));
}

export function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length)];
}

/** Pick from weighted options. */
export function weighted<T>(rand: () => number, options: readonly (readonly [T, number])[]): T {
  const total = options.reduce((s, [, w]) => s + w, 0);
  let r = rand() * total;
  for (const [value, w] of options) {
    r -= w;
    if (r < 0) return value;
  }
  return options[options.length - 1][0];
}

/** A whole number near `mean`, with a little noise (rounded, never below 0). */
export function around(rand: () => number, mean: number, spread = 0.2): number {
  if (mean <= 0) return 0;
  const v = mean * (1 - spread + rand() * spread * 2);
  const whole = Math.floor(v);
  return whole + (rand() < v - whole ? 1 : 0);
}
