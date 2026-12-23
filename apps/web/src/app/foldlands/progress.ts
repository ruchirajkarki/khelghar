/** Progress kept on this device. Anything odd in storage is dropped, never trusted. */

import { STORY } from "@khelghar/foldlands";

const KEY = "khelghar-foldlands";

export interface Best {
  folds: number;
  /** Solved without a hint. */
  own: boolean;
}

export interface Progress {
  /** Best result for each story map, by its place in the story (0 is the first). */
  story: Record<number, Best>;
  daily: Record<string, Best>;
  /** Tips already shown. */
  seen: string[];
}

const empty = (): Progress => ({ story: {}, daily: {}, seen: [] });

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function readBests(raw: unknown, isKey: (key: string) => boolean): Record<string, Best> {
  const out: Record<string, Best> = {};
  if (!isRecord(raw)) return out;
  for (const [key, best] of Object.entries(raw)) {
    if (!isKey(key) || !isRecord(best)) continue;
    const { folds, own } = best;
    if (typeof folds === "number" && Number.isInteger(folds) && folds >= 0 && folds < 1000)
      out[key] = { folds, own: own === true };
  }
  return out;
}

export function readProgress(text: string | null): Progress {
  if (!text) return empty();
  try {
    const raw: unknown = JSON.parse(text);
    if (!isRecord(raw)) return empty();
    return {
      story: readBests(raw.story, (k) => /^\d{1,3}$/.test(k) && Number(k) < STORY.length),
      daily: readBests(raw.daily, (k) => /^\d{4}-\d{2}-\d{2}$/.test(k)),
      seen: Array.isArray(raw.seen)
        ? raw.seen.filter((s) => typeof s === "string").slice(0, 50)
        : [],
    };
  } catch {
    return empty();
  }
}

export function loadProgress(): Progress {
  try {
    return readProgress(localStorage.getItem(KEY));
  } catch {
    return empty();
  }
}

export function saveProgress(progress: Progress) {
  try {
    localStorage.setItem(KEY, JSON.stringify(progress));
  } catch {
    // Storage is full or blocked: play on without saving.
  }
}

export function better(old: Best | undefined, now: Best): Best {
  if (!old) return now;
  if (now.own !== old.own) return now.own ? now : old;
  return now.folds < old.folds ? now : old;
}

/** The first map not delivered yet: maps open one after another. */
export function firstOpen(progress: Progress): number {
  let n = 0;
  while (n < STORY.length && progress.story[n]) n++;
  return n;
}

/** Days in a row with the daily map delivered, counting back from today (or yesterday). */
export function streak(progress: Progress, today: string): number {
  const day = new Date(`${today}T00:00:00Z`);
  if (!progress.daily[today]) day.setUTCDate(day.getUTCDate() - 1);
  let n = 0;
  while (progress.daily[day.toISOString().slice(0, 10)]) {
    n++;
    day.setUTCDate(day.getUTCDate() - 1);
  }
  return n;
}
