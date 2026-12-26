/**
 * The proof that every flight, and every day's sky, can be won: simulated
 * players fly them through the same steering a person has.
 */
import { describe, expect, it } from "vitest";
import { dailyPlan } from "./daily";
import { FLIGHTS, type FlightPlan } from "./flights";
import { Game } from "./game";
import { Pilot, SKILLS } from "./pilot";
import { fresh } from "./save";
import { valley } from "./test-valley";
import { worldFor } from "./world";

const LIMIT = 600;

const flown = new Map<string, { won: boolean; time: number }>();

function play(plan: FlightPlan, skill: keyof typeof SKILLS, seed: number, tries = 0) {
  const key = `${plan.id} ${plan.seed} ${skill} ${seed} ${tries}`;
  const known = flown.get(key);
  if (known) return known;
  const g = new Game(valley, plan, { ...worldFor(plan, { ...fresh(), done: 9 }), tries });
  const p = new Pilot(SKILLS[skill], seed);
  while (!g.over && g.time < LIMIT) g.step(p.input(g));
  const result = { won: g.over === "won", time: g.time };
  flown.set(key, result);
  return result;
}

describe("every flight can be won", () => {
  for (const plan of FLIGHTS) {
    it(`${plan.name}, by an average player and a good one`, () => {
      const tries = plan.id === "fire" ? 1 : 0;
      for (const skill of ["average", "expert"] as const) {
        const won = [1, 2, 3].filter((s) => play(plan, skill, s, tries).won);
        expect(won.length, skill).toBeGreaterThanOrEqual(2);
      }
    }, 240_000);

    it(`${plan.name}, by a clumsy beginner, within a few tries`, () => {
      expect([1, 2, 3, 4, 5].some((s) => play(plan, "clumsy", s, s - 1).won)).toBe(true);
    }, 240_000);

    it(`${plan.name}: the swift mark is within reach`, () => {
      const quick = [1, 2, 3, 4, 5, 6].some((s) => {
        const g = play(plan, "expert", s, plan.id === "fire" ? 1 : 0);
        return g.won && g.time <= plan.par;
      });
      expect(quick).toBe(true);
    }, 240_000);
  }
});

describe("every day's sky can be won", () => {
  // SKYHERD_DAYS=400 looks further ahead.
  const days = Number(process.env.SKYHERD_DAYS ?? 60);
  for (let part = 0; part < 4; part++)
    it(`part ${part + 1} of ${days} days`, () => {
      const stuck: string[] = [];
      for (let d = Math.floor((part * days) / 4); d < Math.floor(((part + 1) * days) / 4); d++) {
        const day = new Date(Date.UTC(2026, 11, 23 + d)).toISOString().slice(0, 10);
        if (![1, 2, 3].some((s) => play(dailyPlan(day), "average", s).won)) stuck.push(day);
      }
      expect(stuck).toEqual([]);
    }, 900_000);
});
