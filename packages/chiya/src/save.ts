import { ITEMS, type ItemId, STAGES, UPGRADES, type UpgradeId } from "./content";
import {
  arrivalRate,
  autoWork,
  averageOrder,
  maxSale,
  maxUpgradeLevel,
  money,
  offlineHours,
  type Progress,
  seats,
} from "./economy";

// ---- Earnings while you're away -------------------------------------------

/** Share of normal takings the shop makes while you're away. */
export const OFFLINE_SHARE = 0.35;

export interface OfflineEarnings {
  amount: number;
  customers: number;
  /** Seconds counted (after the cap). */
  seconds: number;
  /** True when you were away longer than the cap. */
  capped: boolean;
}

/**
 * What the stoves earned while you were away. Only the stoves work (no taps),
 * at most as many customers as walk up, for at most `offlineHours`.
 * Gaps under a minute count as nothing (a reload is not a holiday).
 */
export function offlineEarnings(p: Progress, awayMs: number): OfflineEarnings {
  const away = Math.max(0, awayMs) / 1000;
  if (away < 60) return { amount: 0, customers: 0, seconds: 0, capped: false };
  const cap = offlineHours(p) * 3600;
  const seconds = Math.min(away, cap);
  const avg = averageOrder(p);
  const perSecond = Math.min(arrivalRate(p), autoWork(p) / avg.work) * OFFLINE_SHARE;
  const customers = Math.floor(perSecond * seconds);
  return { amount: Math.floor(customers * avg.value), customers, seconds, capped: away > cap };
}

export function addOffline(p: Progress, e: OfflineEarnings): Progress {
  return { ...p, earned: p.earned + e.amount, served: p.served + e.customers };
}

/** Customers per second, at most, an online session can serve. */
function fastestCustomers(p: Progress) {
  // Gaps between customers are never under half the average, so at most double the rate.
  return arrivalRate(p) * 2;
}

/** Most rupees an online session can earn per second (every customer served at the best price). */
export function fastestEarning(p: Progress): number {
  return fastestCustomers(p) * maxSale(p);
}

// ---- Checking a save ------------------------------------------------------

const isInt = (n: unknown, min = 0, max = Number.MAX_SAFE_INTEGER): n is number =>
  typeof n === "number" && Number.isInteger(n) && n >= min && n <= max;

/** Read a save from untrusted JSON. Returns null if anything doesn't add up. */
export function parseProgress(x: unknown): Progress | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (o.version !== 1) return null;
  if (!isInt(o.stage, 0, STAGES.length - 1)) return null;
  const stage = o.stage;
  if (!Array.isArray(o.menu) || o.menu.length > ITEMS.length) return null;
  const menu: ItemId[] = [];
  for (const m of o.menu) {
    const item = ITEMS.find((i) => i.id === m);
    if (!item || menu.includes(item.id) || item.stage > stage) return null;
    menu.push(item.id);
  }
  if (!menu.includes("dudh-chiya")) return null;
  if (!o.upgrades || typeof o.upgrades !== "object") return null;
  const raw = o.upgrades as Record<string, unknown>;
  const upgrades = {} as Record<UpgradeId, number>;
  for (const u of UPGRADES) {
    const level = raw[u.id] ?? 0;
    if (!isInt(level, 0, u.maxLevel)) return null;
    if (level > 0 && u.stage > stage) return null;
    upgrades[u.id] = level;
  }
  if (!isInt(o.earned) || !isInt(o.served) || !isInt(o.missed)) return null;
  if (typeof o.startedAt !== "number" || !Number.isFinite(o.startedAt)) return null;
  const p: Progress = {
    version: 1,
    stage,
    menu,
    upgrades,
    earned: o.earned,
    served: o.served,
    missed: o.missed,
    startedAt: o.startedAt,
  };
  if (upgrades.stove > maxUpgradeLevel(p, "stove")) return null;
  if (money(p) < 0) return null;
  return p;
}

/** How long one online stretch between saves can be, at most, for the check. */
export const ONLINE_WINDOW_SECONDS = 300;
/** Progress a brand-new account may bring over from this browser. */
export const IMPORT_LIMIT = 25_000;

export type SaveCheck = { ok: true } | { ok: false; reason: string };

/**
 * Could `next` really follow `prev` after `elapsedMs` (measured by the server)?
 * Nothing may go backwards, and the rupees earned can't beat a few minutes of
 * perfect play plus what the stoves make while you're away.
 */
export function checkSave(prev: Progress | null, next: Progress, elapsedMs: number): SaveCheck {
  if (!prev) {
    return next.earned <= IMPORT_LIMIT
      ? { ok: true }
      : { ok: false, reason: "too much progress to bring over" };
  }
  if (next.startedAt !== prev.startedAt) return { ok: false, reason: "a different shop" };
  if (next.stage < prev.stage) return { ok: false, reason: "stage went back" };
  if (prev.menu.some((m) => !next.menu.includes(m))) return { ok: false, reason: "menu shrank" };
  for (const u of UPGRADES)
    if (next.upgrades[u.id] < prev.upgrades[u.id])
      return { ok: false, reason: `${u.id} went back` };
  if (next.earned < prev.earned || next.served < prev.served || next.missed < prev.missed) {
    return { ok: false, reason: "totals went back" };
  }
  const elapsed = Math.max(0, elapsedMs) / 1000;
  const online = Math.min(elapsed, ONLINE_WINDOW_SECONDS);
  // The richer of the two shops sets the pace (upgrades bought along the way only help).
  const best = (f: (p: Progress) => number) => Math.max(f(prev), f(next));
  const away = offlineEarnings(prev, elapsedMs);
  // Customers already waiting at the last save can still pay.
  const backlog = best(seats) * best(maxSale);
  const maxEarn = Math.ceil(online * best(fastestEarning) + away.amount + backlog);
  const maxServe = Math.ceil(online * best(fastestCustomers) + away.customers + best(seats));
  if (next.earned - prev.earned > maxEarn) return { ok: false, reason: "earned too fast" };
  if (next.served - prev.served > maxServe) return { ok: false, reason: "served too fast" };
  return { ok: true };
}
