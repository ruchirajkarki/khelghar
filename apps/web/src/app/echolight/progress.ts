/** What this device remembers (localStorage). A broken or old save is ignored, never trusted. */
import { CAVES, type Result } from "@khelghar/echolight";
import { LEVELS, type Level } from "./quality";

const KEY = "khelghar-echolight";

export interface Best {
  fed: boolean;
  unseen: boolean;
  soft: boolean;
  /** Fewest loud calls, and the quickest time in seconds. */
  calls: number;
  seconds: number;
}

export interface Settings {
  /** Index into AIDS and LINGERS in echolight-game.tsx. */
  light: 0 | 1 | 2;
  linger: 0 | 1 | 2;
  captions: boolean;
  /** How much is drawn. "auto" picks for the device. */
  picture: "auto" | Level;
}

export interface Progress {
  caves: Record<string, Best>;
  nights: Record<string, Best>;
  settings: Settings;
}

const object = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const level = (v: unknown): 0 | 1 | 2 => (v === 1 || v === 2 ? v : 0);

function bests(v: unknown, keep: (key: string) => boolean): Record<string, Best> {
  const out: Record<string, Best> = {};
  for (const [key, raw] of Object.entries(object(v))) {
    const b = object(raw);
    const { calls, seconds } = b;
    if (!keep(key) || typeof calls !== "number" || typeof seconds !== "number") continue;
    if (!Number.isFinite(calls) || !Number.isFinite(seconds)) continue;
    out[key] = {
      fed: b.fed === true,
      unseen: b.unseen === true,
      soft: b.soft === true,
      calls,
      seconds,
    };
  }
  return out;
}

export function loadProgress(): Progress {
  let raw: unknown = null;
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    /* unreadable: start fresh */
  }
  const o = object(raw);
  const s = object(o.settings);
  return {
    caves: bests(o.caves, (id) => CAVES.some((c) => c.id === id)),
    nights: bests(o.nights, (d) => /^\d{4}-\d\d-\d\d$/.test(d)),
    settings: {
      light: level(s.light),
      linger: level(s.linger),
      captions: s.captions !== false,
      picture: LEVELS.find((l) => l === s.picture) ?? "auto",
    },
  };
}

export function saveProgress(p: Progress) {
  try {
    const nights = Object.fromEntries(Object.entries(p.nights).sort().slice(-60));
    localStorage.setItem(KEY, JSON.stringify({ ...p, nights }));
  } catch {
    /* storage full or blocked: play on without saving */
  }
}

/** Marks once earned stay earned. */
export function better(old: Best | undefined, r: Result): Best {
  return {
    fed: r.marks.fed || !!old?.fed,
    unseen: r.marks.unseen || !!old?.unseen,
    soft: r.marks.soft || !!old?.soft,
    calls: Math.min(r.calls, old?.calls ?? Infinity),
    seconds: Math.min(r.seconds, old?.seconds ?? Infinity),
  };
}

export const marksIn = (b: Best | undefined) => (b ? +b.fed + +b.unseen + +b.soft : 0);

/** Nights in a row, counting back from this one. */
export function streak(p: Progress, today: string): number {
  const d = new Date(`${today}T00:00:00Z`);
  const key = () => d.toISOString().slice(0, 10);
  if (!p.nights[key()]) d.setUTCDate(d.getUTCDate() - 1);
  let n = 0;
  while (p.nights[key()]) {
    n++;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return n;
}
