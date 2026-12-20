/** Small seeded random numbers, so the same seed gives the same sky everywhere. */

/** mulberry32: a fast 32-bit generator. Returns numbers in [0, 1). */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A 32-bit hash of a string (FNV-1a). */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Today's date in Kathmandu (UTC+5:45) as YYYY-MM-DD. */
export function kathmanduDateKey(now: Date = new Date()): string {
  const shifted = new Date(now.getTime() + (5 * 60 + 45) * 60_000);
  return shifted.toISOString().slice(0, 10);
}

/** The same sky for everyone on a given Kathmandu day. */
export function dailySeed(dateKey: string): number {
  return hashString(`khelghar:paragliding:${dateKey}`);
}
