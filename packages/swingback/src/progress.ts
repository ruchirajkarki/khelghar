/** What's kept between visits: best runs, found sun figs, settings. A broken save reads as whatever still makes sense in it. */
import type { Vec } from "./vec";

export interface Best {
  score: number;
  seconds: number;
  falls: number;
  suns: number[];
}

export interface Progress {
  v: 1;
  places: Record<string, Best>;
  /** A run left part way: which place, and the last rest passed. */
  resting: { place: string; rest: number } | null;
  daily: { key: string; score: number; streak: number; days: number } | null;
  ended: boolean;
  quality: "auto" | "low" | "medium" | "high";
  calm: boolean;
  ghost: boolean;
}

export const newProgress = (): Progress => ({
  v: 1,
  places: {},
  resting: null,
  daily: null,
  ended: false,
  quality: "auto",
  calm: false,
  ghost: true,
});

const num = (x: unknown, hi = 1e7) =>
  typeof x === "number" && Number.isFinite(x) ? Math.max(0, Math.min(hi, x)) : 0;

export function readProgress(raw: unknown, ids: readonly string[]): Progress {
  const p = newProgress();
  if (!raw || typeof raw !== "object") return p;
  const o = raw as Record<string, unknown>;
  const places = (o.places && typeof o.places === "object" ? o.places : {}) as Record<
    string,
    unknown
  >;
  for (const id of ids) {
    const b = places[id] as Record<string, unknown> | undefined;
    if (!b || typeof b !== "object" || !num(b.score)) continue;
    p.places[id] = {
      score: Math.round(num(b.score)),
      seconds: num(b.seconds),
      falls: Math.round(num(b.falls)),
      suns: Array.isArray(b.suns)
        ? ([...new Set(b.suns.filter((x) => x === 0 || x === 1 || x === 2))].sort() as number[])
        : [],
    };
  }
  const r = o.resting as { place?: unknown; rest?: unknown } | null;
  if (r && typeof r === "object" && ids.includes(r.place as string) && num(r.rest))
    p.resting = { place: r.place as string, rest: Math.floor(num(r.rest, 40)) };
  const d = o.daily as Record<string, unknown> | null;
  if (d && typeof d === "object" && typeof d.key === "string" && /^\d{4}-\d\d-\d\d$/.test(d.key))
    p.daily = {
      key: d.key,
      score: Math.round(num(d.score)),
      streak: Math.round(num(d.streak, 9999)),
      days: Math.round(num(d.days, 9999)),
    };
  p.ended = o.ended === true;
  if (o.quality === "low" || o.quality === "medium" || o.quality === "high") p.quality = o.quality;
  p.calm = o.calm === true;
  p.ghost = o.ghost !== false;
  return p;
}

/** Places open: the first, and each after one that's been crossed. */
export const openPlaces = (p: Progress, ids: readonly string[]) =>
  ids.filter((_, i) => i === 0 || p.places[ids[i - 1]] || p.places[ids[i]]);

export function finishPlace(p: Progress, id: string, run: Best): Progress {
  const was = p.places[id];
  // 0 seconds: a run picked up part way, which says nothing about the whole.
  const least = (a: number, b: number) => (a && b ? Math.min(a, b) : a || b);
  return {
    ...p,
    resting: null,
    places: {
      ...p.places,
      [id]: {
        score: Math.max(run.score, was?.score ?? 0),
        seconds: least(run.seconds, was?.seconds ?? 0),
        falls: was ? Math.min(run.falls, was.falls) : run.falls,
        suns: [...new Set([...run.suns, ...(was?.suns ?? [])])].sort(),
      },
    },
  };
}

export function finishDaily(p: Progress, key: string, score: number): Progress {
  const d = p.daily;
  if (d?.key === key) return { ...p, daily: { ...d, score: Math.max(d.score, score) } };
  const yesterday = new Date(Date.parse(key) - 86_400_000).toISOString().slice(0, 10);
  return {
    ...p,
    daily: {
      key,
      score,
      streak: d?.key === yesterday ? d.streak + 1 : 1,
      days: (d?.days ?? 0) + 1,
    },
  };
}

/** Scores that earn a second and a third leaf (the first is for getting there). Set from simulated players. */
export const LEAVES: Record<string, [number, number]> = {
  tail: [6200, 8800],
  ribs: [6200, 8800],
  flank: [5900, 8300],
  spine: [5700, 8200],
  ears: [6100, 8400],
  crown: [6600, 9000],
  daily: [4300, 6000],
};
export function leavesFor(id: string, score: number): 0 | 1 | 2 | 3 {
  if (score <= 0) return 0;
  const [two, three] = LEAVES[id] ?? LEAVES.daily;
  return score >= three ? 3 : score >= two ? 2 : 1;
}

// --- Ghosts: where a run was, ten times a second ------------------------------------

export const GHOST_HZ = 10;

/** Steps between samples, in tenths, kept in two bytes each. */
export function packGhost(points: Vec[]): string {
  const n = Math.min(points.length, 6000);
  const out = new Uint8Array(n * 6);
  const was = [0, 0, 0];
  for (let i = 0; i < n; i++)
    [points[i].x, points[i].y, points[i].z].forEach((v, k) => {
      const d = Math.max(-32768, Math.min(32767, Math.round(v * 20) - was[k]));
      was[k] += d;
      out[i * 6 + k * 2] = d & 255;
      out[i * 6 + k * 2 + 1] = (d >> 8) & 255;
    });
  let s = "";
  for (const b of out) s += String.fromCharCode(b);
  return btoa(s);
}

export function unpackGhost(text: string): Float32Array | null {
  try {
    const s = atob(text);
    if (!s.length || s.length % 6) return null;
    const out = new Float32Array(s.length / 2);
    const was = [0, 0, 0];
    for (let i = 0; i < out.length; i++) {
      const d = ((s.charCodeAt(i * 2) | (s.charCodeAt(i * 2 + 1) << 8)) << 16) >> 16;
      was[i % 3] += d;
      out[i] = was[i % 3] / 20;
    }
    return out;
  } catch {
    return null;
  }
}

/** Where a ghost is at t seconds. False once it has finished. */
export function ghostAt(g: Float32Array, t: number, o: Vec): boolean {
  const k = t * GHOST_HZ;
  const i = Math.floor(k);
  if (i < 0 || (i + 1) * 3 + 2 >= g.length) return false;
  const f = k - i;
  o.x = g[i * 3] + (g[i * 3 + 3] - g[i * 3]) * f;
  o.y = g[i * 3 + 1] + (g[i * 3 + 4] - g[i * 3 + 1]) * f;
  o.z = g[i * 3 + 2] + (g[i * 3 + 5] - g[i * 3 + 2]) * f;
  return true;
}
