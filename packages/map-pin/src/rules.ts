/**
 * Drop the pin on Nepal: the rules.
 *
 * The game names a place; you tap where it is on a blank map of Nepal. The
 * closer your pin, the more points (1000 at most per place). A district
 * counts as hit anywhere inside it; for a peak, lake or temple, a pin within
 * PERFECT_KM is perfect. After that the score halves every HALF_KM.
 */
import { NEPAL_MAP } from "../data/nepal-map";
import { type District, distanceToAreaKm, haversineKm, inPolygons, type LonLat } from "./geo";
import { POINT_PLACES, type PointCategory } from "./places";
import { seededRandom, shuffle } from "./random";

export const ROOM_NAME = "map-pin";

export type Category = "district" | PointCategory;

export const CATEGORIES: readonly { id: Category; label: string; plural: string }[] = [
  { id: "district", label: "District", plural: "Districts" },
  { id: "peak", label: "Peak", plural: "Peaks" },
  { id: "lake", label: "Lake", plural: "Lakes" },
  { id: "temple", label: "Temple or shrine", plural: "Temples" },
];

export function isCategory(x: unknown): x is Category {
  return CATEGORIES.some((c) => c.id === x);
}

/** Something to find: a district (an area) or a point. */
export interface Target {
  id: string;
  name: string;
  category: Category;
  /** Where the answer pin goes (a point inside the district for districts). */
  at: LonLat;
}

export const MAX_POINTS = 1000;
export const PERFECT_KM = 3;
export const HALF_KM = 50;

const DISTRICTS = new Map(NEPAL_MAP.districts.map((d) => [d.id, d]));
const POINTS = new Map(POINT_PLACES.map((p) => [p.id, p]));

/** Every target in the game, districts first. */
export const TARGETS: readonly Target[] = [
  ...NEPAL_MAP.districts.map((d) => ({
    id: `district:${d.id}`,
    name: d.name,
    category: "district" as const,
    at: d.label,
  })),
  ...POINT_PLACES.map((p) => ({
    id: `${p.category}:${p.id}`,
    name: p.name,
    category: p.category,
    at: p.at,
  })),
];
const BY_ID = new Map(TARGETS.map((t) => [t.id, t]));

export function targetById(id: string): Target | undefined {
  return BY_ID.get(id);
}

export function districtOf(target: Target): District | undefined {
  return target.category === "district"
    ? DISTRICTS.get(target.id.slice("district:".length))
    : undefined;
}

/** Is a point on the map of Nepal? */
export function inNepal(p: LonLat): boolean {
  return inPolygons(p, NEPAL_MAP.outline);
}

/** How far a pin is from the target, in km (0 inside the right district). */
export function distanceKm(target: Target, pin: LonLat): number {
  const district = districtOf(target);
  if (district) return distanceToAreaKm(pin, district.polygons);
  const point = POINTS.get(target.id.split(":")[1]);
  return haversineKm(pin, point ? point.at : target.at);
}

/** Points for a distance: 1000 when perfect, halving every HALF_KM after that. */
export function pointsFor(km: number, category: Category): number {
  if (!Number.isFinite(km) || km < 0) return 0;
  const free = category === "district" ? 0 : PERFECT_KM;
  if (km <= free) return MAX_POINTS;
  return Math.round(MAX_POINTS * 0.5 ** ((km - free) / HALF_KM));
}

export interface PinResult {
  /** null when no pin was dropped in time. */
  pin: LonLat | null;
  km: number | null;
  points: number;
}

export function scorePin(target: Target, pin: LonLat | null): PinResult {
  if (!pin) return { pin: null, km: null, points: 0 };
  const km = distanceKm(target, pin);
  return { pin, km: Math.round(km * 10) / 10, points: pointsFor(km, target.category) };
}

// ---- settings ---------------------------------------------------------

export const COUNT_CHOICES = [5, 10, 15, 20] as const;
export type CountChoice = (typeof COUNT_CHOICES)[number];
export const SECONDS_CHOICES = [10, 15, 20, 30] as const;
export type SecondsChoice = (typeof SECONDS_CHOICES)[number];
export type Borders = "none" | "provinces" | "districts";
export const BORDER_CHOICES: readonly { id: Borders; label: string }[] = [
  { id: "none", label: "No borders" },
  { id: "provinces", label: "Provinces" },
  { id: "districts", label: "Districts" },
];

/** The host's rules for a game. Defaults are the standard game. */
export interface Settings {
  count: CountChoice;
  categories: Category[];
  seconds: SecondsChoice;
  borders: Borders;
}

export const DEFAULT_SETTINGS: Settings = {
  count: 10,
  categories: ["district", "peak", "lake", "temple"],
  seconds: 15,
  borders: "provinces",
};

/** Clean settings from the network or storage; anything odd falls back to the default. */
export function cleanSettings(x: unknown): Settings {
  const s = (x && typeof x === "object" ? x : {}) as Partial<Record<keyof Settings, unknown>>;
  const count = COUNT_CHOICES.find((c) => c === s.count) ?? DEFAULT_SETTINGS.count;
  const seconds = SECONDS_CHOICES.find((c) => c === s.seconds) ?? DEFAULT_SETTINGS.seconds;
  const borders = BORDER_CHOICES.find((b) => b.id === s.borders)?.id ?? DEFAULT_SETTINGS.borders;
  const cats = Array.isArray(s.categories)
    ? CATEGORIES.map((c) => c.id).filter((id) => (s.categories as unknown[]).includes(id))
    : [];
  return {
    count,
    seconds,
    borders,
    categories: cats.length ? cats : [...DEFAULT_SETTINGS.categories],
  };
}

// ---- picking places ---------------------------------------------------

/**
 * A set of places for a game, the same for the same seed. Categories are
 * spread out evenly (round robin) so a mixed game isn't all districts.
 */
export function pickTargets(
  seed: string,
  count: number,
  categories: readonly Category[],
): Target[] {
  const rand = seededRandom(seed);
  const cats = categories.length ? categories : DEFAULT_SETTINGS.categories;
  const pools = new Map(
    cats.map((c) => [
      c,
      shuffle(
        TARGETS.filter((t) => t.category === c),
        rand,
      ),
    ]),
  );
  const order = shuffle(cats, rand);
  const out: Target[] = [];
  for (let i = 0; out.length < count && i < count * cats.length + 10; i++) {
    const next = pools.get(order[i % order.length])?.shift();
    if (next) out.push(next);
  }
  return shuffle(out, rand);
}

// ---- the daily --------------------------------------------------------

/** Nepal is UTC+5:45 all year (no daylight saving). */
const NEPAL_OFFSET_MINUTES = 5 * 60 + 45;
/** The first daily. Daily numbers count from here. */
export const FIRST_DAILY = "2026-12-19";

/** Today's date in Nepal as YYYY-MM-DD: the daily changes at midnight in Kathmandu. */
export function nepalDateKey(now: Date = new Date()): string {
  return new Date(now.getTime() + NEPAL_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}

export function dailyNumber(dateKey: string): number {
  const ms = Date.parse(`${dateKey}T00:00:00Z`) - Date.parse(`${FIRST_DAILY}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/** The daily's rules: ten places, every category, 20 seconds each, province borders. */
export const DAILY_SETTINGS: Settings = { ...DEFAULT_SETTINGS, seconds: 20 };

/** The same ten places for everyone on a given Nepal date. */
export function dailyTargets(dateKey: string = nepalDateKey()): Target[] {
  return pickTargets(`map-pin:daily:${dateKey}`, DAILY_SETTINGS.count, DAILY_SETTINGS.categories);
}

/** A share line per place: 🟩 900+, 🟨 500+, 🟧 100+, ⬜ less. */
export function resultEmoji(points: number): string {
  if (points >= 900) return "🟩";
  if (points >= 500) return "🟨";
  if (points >= 100) return "🟧";
  return "⬜";
}

// ---- bots -------------------------------------------------------------

export const BOT_NAMES = [
  "Bot Sagar",
  "Bot Pema",
  "Bot Anju",
  "Bot Kiran",
  "Bot Laxmi",
  "Bot Dawa",
  "Bot Hari",
];

/**
 * Where a bot drops its pin: near the answer, off by a random distance
 * (typical miss `missKm`), in a random direction, and always on the map.
 */
export function botPin(target: Target, rand: () => number, missKm = 45): LonLat {
  for (let tries = 0; tries < 20; tries++) {
    // Rough normal distance from two uniforms, never negative.
    const km = Math.abs((rand() + rand() + rand() - 1.5) * 2) * missKm;
    const angle = rand() * Math.PI * 2;
    const lat = target.at[1] + (km * Math.sin(angle)) / 111.2;
    const lon =
      target.at[0] + (km * Math.cos(angle)) / (111.2 * Math.cos((target.at[1] * Math.PI) / 180));
    const p: LonLat = [Math.round(lon * 1000) / 1000, Math.round(lat * 1000) / 1000];
    if (inNepal(p)) return p;
  }
  return target.at;
}
