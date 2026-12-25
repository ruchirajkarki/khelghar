import { PLACES } from "./places";

/** What the game remembers. */
export interface Best {
  score: number;
  stars: number;
  /** The coaster itself, as a share code. */
  code: string;
}
export interface Save {
  version: 1;
  /** Best ride of each place, by its number. */
  best: (Best | null)[];
  /** Best score of each daily ride, by day. */
  daily: Record<string, number>;
  /** Seen the ending. */
  home: boolean;
}

export const newSave = (): Save => ({
  version: 1,
  best: PLACES.map(() => null),
  daily: {},
  home: false,
});

const count = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x) && x >= 0;

export function isSave(x: unknown): x is Save {
  if (typeof x !== "object" || x === null) return false;
  const s = x as Save;
  return (
    s.version === 1 &&
    Array.isArray(s.best) &&
    s.best.length === PLACES.length &&
    s.best.every(
      (b) =>
        b === null ||
        (typeof b === "object" && count(b.score) && count(b.stars) && typeof b.code === "string"),
    ) &&
    typeof s.daily === "object" &&
    s.daily !== null &&
    Object.values(s.daily).every(count) &&
    typeof s.home === "boolean"
  );
}

/** Places that can be ridden: each one opens the next. */
export const opened = (s: Save) => {
  let n = 0;
  while (n < s.best.length && s.best[n]) n++;
  return Math.min(PLACES.length, n + 1);
};

export function record(s: Save, place: number, ride: Best): Save {
  const old = s.best[place];
  if (old && old.score >= ride.score && old.stars >= ride.stars) return s;
  const better = !old || ride.score >= old.score;
  const best = [...s.best];
  best[place] = {
    score: Math.max(ride.score, old?.score ?? 0),
    stars: Math.max(ride.stars, old?.stars ?? 0),
    code: better ? ride.code : (old as Best).code,
  };
  return { ...s, best, home: s.home || place === PLACES.length - 1 };
}

export function recordDaily(s: Save, day: number, score: number): Save {
  if ((s.daily[day] ?? 0) >= score) return s;
  const daily: Record<string, number> = { ...s.daily, [day]: score };
  // Keep the last two months.
  for (const k of Object.keys(daily)) if (+k < day - 60) delete daily[k];
  return { ...s, daily };
}

/** Days in a row up to today. */
export function streak(s: Save, day: number): number {
  let n = 0;
  let d = s.daily[day] ? day : day - 1;
  while (s.daily[d]) {
    n++;
    d--;
  }
  return n;
}
