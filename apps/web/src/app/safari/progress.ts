/** Your safari bests on this device (localStorage). */
const KEY = "khelghar-safari";

export interface SafariProgress {
  /** Best album per daily safari, by Nepal date. */
  daily: Record<string, { score: number; species: number }>;
  /** Best album on a free ride. */
  bestFree: number;
  /** Every animal you've ever photographed (for the spotter's list). */
  spotted: string[];
}

const EMPTY: SafariProgress = { daily: {}, bestFree: 0, spotted: [] };

export function loadProgress(): SafariProgress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...EMPTY };
    const p = JSON.parse(raw) as Partial<SafariProgress>;
    return {
      daily: p.daily && typeof p.daily === "object" ? p.daily : {},
      bestFree: typeof p.bestFree === "number" ? p.bestFree : 0,
      spotted: Array.isArray(p.spotted) ? p.spotted.filter((s) => typeof s === "string") : [],
    };
  } catch {
    return { ...EMPTY };
  }
}

export function saveProgress(p: SafariProgress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    // Private mode or full storage: bests just aren't kept.
  }
}
