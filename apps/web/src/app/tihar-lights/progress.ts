/** Puzzle progress kept on this device (localStorage). Saving it on the account comes later. */

const KEY = "khelghar-tihar-lights";

export interface Finish {
  seconds: number;
  hints: number;
}

export interface Progress {
  /** Highest level finished on the level path. */
  levelsDone: number;
  /** Finished dailies by Nepal date. */
  daily: Record<string, Finish>;
  /** Best finish per level. */
  levels: Record<string, Finish>;
  /** Strings laid on puzzles not yet finished, so a reload keeps your work. */
  inProgress: Record<string, { strings: number[]; seconds: number; hints: number }>;
}

const EMPTY: Progress = { levelsDone: 0, daily: {}, levels: {}, inProgress: {} };

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(EMPTY);
    return { ...structuredClone(EMPTY), ...JSON.parse(raw) };
  } catch {
    return structuredClone(EMPTY);
  }
}

export function saveProgress(p: Progress) {
  try {
    // Keep only a few unfinished puzzles.
    const keys = Object.keys(p.inProgress);
    if (keys.length > 12) for (const k of keys.slice(0, keys.length - 12)) delete p.inProgress[k];
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked: play on without saving */
  }
}

/** Days in a row with a finished daily, counting back from the given date. */
export function streak(p: Progress, today: string): number {
  let n = 0;
  const d = new Date(`${today}T00:00:00Z`);
  if (!p.daily[today]) d.setUTCDate(d.getUTCDate() - 1);
  while (p.daily[d.toISOString().slice(0, 10)]) {
    n++;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return n;
}

export function formatTime(seconds: number) {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
