/**
 * Trip rules a host can change: ride length, film and which trail.
 * Defaults are what solo and quick play use.
 */
export const LENGTH_CHOICES = [
  { id: 60, label: "Short (1 min)" },
  { id: 90, label: "Normal (1½ min)" },
  { id: 120, label: "Long (2 min)" },
] as const;
export type LengthChoice = (typeof LENGTH_CHOICES)[number]["id"];

export const FILM_CHOICES = [
  { id: 8, label: "8 shots" },
  { id: 12, label: "12 shots" },
  { id: 16, label: "16 shots" },
] as const;
export type FilmChoice = (typeof FILM_CHOICES)[number]["id"];

export const TRAIL_CHOICES = [
  { id: "fresh", label: "New trail each trip" },
  { id: "daily", label: "Today's safari" },
] as const;
export type TrailChoice = (typeof TRAIL_CHOICES)[number]["id"];

export interface TripRules {
  /** Ride length in seconds. */
  length: LengthChoice;
  film: FilmChoice;
  trail: TrailChoice;
}

export const DEFAULT_RULES: TripRules = { length: 90, film: 12, trail: "fresh" };

/** Rules from untrusted input: anything unknown falls back to the default. */
export function cleanRules(input: unknown, base: TripRules = DEFAULT_RULES): TripRules {
  const o = (input ?? {}) as Record<string, unknown>;
  const length = LENGTH_CHOICES.find((c) => c.id === o.length)?.id ?? base.length;
  const film = FILM_CHOICES.find((c) => c.id === o.film)?.id ?? base.film;
  const trail = TRAIL_CHOICES.find((c) => c.id === o.trail)?.id ?? base.trail;
  return { length, film, trail };
}
