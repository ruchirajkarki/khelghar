/** Daily results saved on this device (localStorage), and the share text. */
import { dailyNumber, resultEmoji, MAX_POINTS } from "@khelghar/map-pin";

const KEY = "khelghar-map-pin";

export interface DailyResult {
  points: number[];
  /** km off per place (null = no pin). */
  km: (number | null)[];
}

interface Saved {
  daily: Record<string, DailyResult>;
}

function load(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return { daily: raw && typeof raw.daily === "object" ? raw.daily : {} };
  } catch {
    return { daily: {} };
  }
}

export function dailyResult(dateKey: string): DailyResult | null {
  return load().daily[dateKey] ?? null;
}

export function saveDaily(dateKey: string, result: DailyResult) {
  const s = load();
  s.daily[dateKey] = result;
  localStorage.setItem(KEY, JSON.stringify(s));
}

/** True once all ten places of that day's daily are done. */
export function dailyDone(dateKey: string, count: number) {
  return (dailyResult(dateKey)?.points.length ?? 0) >= count;
}

/** Days in a row with a finished daily, ending today (or yesterday). */
export function streak(today: string): number {
  const days = load().daily;
  let n = 0;
  const d = new Date(`${today}T00:00:00Z`);
  if ((days[today]?.points.length ?? 0) < 10) d.setUTCDate(d.getUTCDate() - 1);
  while ((days[d.toISOString().slice(0, 10)]?.points.length ?? 0) >= 10) {
    n++;
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return n;
}

export function shareText(dateKey: string, r: DailyResult) {
  const total = r.points.reduce((a, b) => a + b, 0);
  return `Khelghar Map Pin #${dailyNumber(dateKey)}: ${total.toLocaleString("en")} / ${(
    r.points.length * MAX_POINTS
  ).toLocaleString("en")}\n${r.points.map(resultEmoji).join("")}`;
}
