/**
 * Room rules the host can change. Every option has a default, so a room
 * works without anyone touching them.
 */
export type CourseId = "short" | "standard" | "long";
export type WindId = "calm" | "light" | "strong";
export type BirdsId = "few" | "normal" | "many";
export type BotCount = 0 | 1 | 2 | 3;

export interface FlightOptions {
  /** How far the landing field is from launch. */
  course: CourseId;
  /** Lake breeze blowing up the valley into the pilots' faces. */
  wind: WindId;
  /** How many birds share the sky. */
  birds: BirdsId;
  /** Bot pilots added when the host starts (private rooms; quick play fills to 4 itself). */
  bots: BotCount;
}

export const COURSES: Record<CourseId, { label: string; length: number }> = {
  short: { label: "Short (4 km)", length: 4000 },
  standard: { label: "Standard (6 km)", length: 6000 },
  long: { label: "Long (9 km)", length: 9000 },
};

/** Headwind in m/s. */
export const WINDS: Record<WindId, { label: string; headwind: number }> = {
  calm: { label: "Calm", headwind: 0 },
  light: { label: "Light breeze", headwind: 1.5 },
  strong: { label: "Strong breeze", headwind: 3 },
};

/** Multiplier on the number of birds. */
export const BIRDS: Record<BirdsId, { label: string; density: number }> = {
  few: { label: "Few", density: 0.5 },
  normal: { label: "Normal", density: 1 },
  many: { label: "Many", density: 1.8 },
};

export const BOT_COUNTS: readonly BotCount[] = [0, 1, 2, 3];

export const DEFAULT_OPTIONS: FlightOptions = {
  course: "standard",
  wind: "light",
  birds: "normal",
  bots: 0,
};

const pick = <T extends string>(table: Record<T, unknown>, v: unknown, fallback: T): T =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(table, v) ? (v as T) : fallback;

/** Anything (from the network) into valid options, keeping `base` for what's missing or wrong. */
export function cleanOptions(input: unknown, base: FlightOptions = DEFAULT_OPTIONS): FlightOptions {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const bots = Number(o.bots);
  return {
    course: pick(COURSES, o.course, base.course),
    wind: pick(WINDS, o.wind, base.wind),
    birds: pick(BIRDS, o.birds, base.birds),
    bots: (BOT_COUNTS as readonly number[]).includes(bots) ? (bots as BotCount) : base.bots,
  };
}
