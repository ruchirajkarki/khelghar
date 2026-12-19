/**
 * The route through Patan. The stops and their order follow the real
 * Rato Machhindranath Jatra route (Wikipedia, "Rato Machindranath Jatra":
 * Pulchok, Gabahal, Mangal Bazar, Hakha, Sundhara, Chakrabahil, Lagankhel,
 * Jawalakhel). Everything between the stops (corners, narrow lanes, low
 * wires) is made up for the game from a seed, so it is different each run
 * but the same for everyone at one table.
 */
import { makeRng } from "./random";
import type { Difficulty, Feature, Route, RouteChoice } from "./protocol";

export const STOPS = [
  "Pulchowk",
  "Gabahal",
  "Mangal Bazar",
  "Hakha",
  "Sundhara",
  "Chakrabahil",
  "Lagankhel",
  "Jawalakhel",
] as const;

/** How many legs (stop to stop) each route choice pulls. */
export const LEGS: Record<RouteChoice, number> = { short: 2, festival: 4, full: 7 };

/** Metres from one stop to the next (game metres, not real ones). */
export const LEG_M = 36;
/** No obstacles this close after a stop, or this close before the next. */
const CALM_AFTER = 5;
const CALM_BEFORE = 4;

/** Metres between obstacles, by difficulty. */
const GAPS: Record<Difficulty, [number, number]> = {
  easy: [6, 11],
  normal: [4, 9],
  hard: [3, 7],
};

export function buildRoute(choice: RouteChoice, difficulty: Difficulty, seed: number): Route {
  const rng = makeRng(seed);
  const between = (lo: number, hi: number) => lo + rng() * (hi - lo);
  const legs = LEGS[choice];
  const stops = STOPS.slice(0, legs + 1).map((name, i) => ({ name, at: i * LEG_M }));
  const features: Feature[] = [];
  const [gapLo, gapHi] = GAPS[difficulty];
  let lastKind: Feature["kind"] | null = null;
  for (let leg = 0; leg < legs; leg++) {
    const start = leg * LEG_M + CALM_AFTER;
    const end = (leg + 1) * LEG_M - CALM_BEFORE;
    let at = start + between(0, 3);
    while (at < end) {
      const r = rng();
      let kind: Feature["kind"] = r < 0.42 ? (rng() < 0.5 ? "left" : "right") : r < 0.68 ? "narrow" : "wire";
      // Two wires in a row feel like a stall; swap the second for a lane.
      if (kind === "wire" && lastKind === "wire") kind = "narrow";
      const len = kind === "wire" ? 0 : kind === "narrow" ? between(5, 8) : between(3, 5);
      if (at + len > end) break;
      features.push({ kind, from: round(at), to: round(at + len) });
      lastKind = kind;
      at += len + between(gapLo, gapHi);
    }
  }
  return { length: legs * LEG_M, stops, features };
}

const round = (x: number) => Math.round(x * 10) / 10;

/** The corner or lane the chariot is in at this point, if any. */
export function sectionAt(route: Route, pos: number): Feature | null {
  return (
    route.features.find((f) => f.kind !== "wire" && pos >= f.from && pos < f.to) ?? null
  );
}

/** What the team should pull at this point of the route. */
export function ropeAt(route: Route, pos: number): "left" | "right" | "pull" {
  const s = sectionAt(route, pos);
  return s?.kind === "left" || s?.kind === "right" ? s.kind : "pull";
}

/** Index of the last stop at or behind this point. */
export function stopIndexAt(route: Route, pos: number) {
  let i = 0;
  route.stops.forEach((s, j) => {
    if (pos >= s.at) i = j;
  });
  return i;
}
