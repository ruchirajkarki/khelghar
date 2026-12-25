/** Whole journeys by simulated players, who only have the one finger a person has. */
import { describe, expect, it } from "vitest";
import { courseOf, daily, Game, PLACES, play, SKILLS } from "./index";

describe("every place can be crossed", () => {
  for (const p of PLACES) {
    it(`${p.id}, by a good player without help`, { timeout: 120_000 }, () => {
      const r = play(new Game(courseOf(p.id)), SKILLS.expert, 11);
      expect(r.finished).toBe(true);
      expect(r.tossedPast).toBe(0);
      expect(r.falls).toBeLessThan(9);
    });
    it(`${p.id}, by a clumsy one`, { timeout: 240_000 }, () => {
      const r = play(new Game(courseOf(p.id)), SKILLS.clumsy, 12);
      expect(r.finished).toBe(true);
      expect(r.seconds).toBeLessThan(900);
    });
    it(`${p.id}'s sun figs can all be reached`, { timeout: 240_000 }, () => {
      const c = courseOf(p.id);
      const ways = [...new Set(c.holds.filter((h) => h.way !== "main").map((h) => h.way))];
      expect(ways.length).toBe(3);
      const got = new Set<number>();
      for (const way of ways)
        for (let seed = 1; seed < 13; seed++) {
          const g = new Game(c);
          play(g, SKILLS.expert, seed, 400, way);
          const before = got.size;
          for (const s of g.suns) got.add(s);
          if (got.size > before) break;
        }
      expect([...got].sort()).toEqual([0, 1, 2]);
    });
  }
});

describe("every daily crossing can be crossed", () => {
  for (let month = 0; month < 6; month++)
    it(`month ${month + 1}`, { timeout: 240_000 }, () => {
      for (let i = 0; i < 30; i++) {
        const key = new Date(Date.UTC(2026, 11, 24 + month * 30 + i)).toISOString().slice(0, 10);
        const r = play(new Game(daily(key).course), SKILLS.expert, 5, 420);
        expect(r.finished, key).toBe(true);
        expect(r.tossedPast, key).toBe(0);
      }
    });
});
