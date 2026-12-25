import { describe, expect, it } from "vitest";
import {
  CHAPTERS,
  type Chapter,
  DOORS,
  dailyRound,
  dayKey,
  dayNumber,
  ENDING,
  Game,
  HUGE,
  makeTown,
  NORMAL,
  overlaps,
  PARCELS,
  Pilot,
  play,
  SKILLS,
  still,
  TINY,
  topAt,
} from ".";

const day = (n: number) => new Date(Date.UTC(2026, 11, 24 + n)).toISOString().slice(0, 10);
const run = (c: Chapter, skill: keyof typeof SKILLS, seed: number, from = 0) => {
  const g = new Game(c, makeTown());
  if (from) g.skipTo(from);
  return play(g, SKILLS[skill], seed, 900);
};

describe("every chapter can be finished", () => {
  for (const c of CHAPTERS)
    for (const skill of ["beginner", "average", "expert"] as const)
      it(`${c.number}. ${c.title}, by a ${skill}`, { timeout: 120_000 }, () => {
        for (const seed of [1, 2]) {
          const r = run(c, skill, seed);
          expect(r.done, `seed ${seed} stuck at ${r.beat}`).toBe(true);
          // Falling is part of it; being unable to get on isn't.
          expect(r.falls).toBeLessThan(25);
        }
      });

  it("can be picked up again at any beat", { timeout: 240_000 }, () => {
    for (const c of CHAPTERS)
      for (let i = 1; i < c.beats.length; i++) {
        const r = run(c, "average", i, i);
        expect(r.done, `${c.id} from ${c.beats[i].id}, stuck at ${r.beat}`).toBe(true);
      }
  });

  it("gold can be reached, and is worth something", { timeout: 120_000 }, () => {
    for (const c of CHAPTERS) {
      expect(run(c, "expert", 1).time, c.id).toBeLessThan(c.gold);
      expect(c.silver).toBeGreaterThan(c.gold * 1.2);
    }
  });

  it("the ending plays itself", () => {
    const g = new Game(ENDING, makeTown());
    for (let i = 0; i < 60 * 90 && !g.done; i++) g.step(still());
    expect(g.done).toBe(true);
  });
});

describe("parcel rounds", () => {
  it("can be delivered for months to come", { timeout: 240_000 }, () => {
    for (let n = 0; n < 60; n++) {
      const c = dailyRound(day(n));
      const r = run(c, "average", n + 1);
      expect(r.done, `${day(n)} stuck at ${c.beats[r.log.length]?.say}`).toBe(true);
    }
  });
  it("are the same for everyone, different each day, and use every size", () => {
    const ids = (c: Chapter) => c.beats.map((b) => b.say).join("|");
    expect(ids(dailyRound(day(3)))).toBe(ids(dailyRound(day(3))));
    expect(
      new Set(Array.from({ length: 30 }, (_, n) => ids(dailyRound(day(n))))).size,
    ).toBeGreaterThan(28);
    for (let n = 0; n < 120; n++) {
      const c = dailyRound(day(n));
      expect(c.beats).toHaveLength(PARCELS);
      for (const s of [TINY, NORMAL, HUGE]) expect(c.beats.some((b) => b.need === s)).toBe(true);
    }
    expect(new Set(DOORS.map((d) => d.id)).size).toBe(DOORS.length);
  });
  it("change at midnight in Kathmandu", () => {
    expect(dayKey(new Date("2026-12-24T18:14:00Z"))).toBe("2026-12-24");
    expect(dayKey(new Date("2026-12-24T18:16:00Z"))).toBe("2026-12-25");
    expect(dayNumber("2026-12-24")).toBe(1);
  });
});

describe("growing is safe anywhere", () => {
  it("never leaves her inside something, however wildly she changes size", {
    timeout: 120_000,
  }, () => {
    const c = CHAPTERS[1];
    const g = new Game(c, makeTown());
    const p = new Pilot(SKILLS.average, 5);
    const w = g.world;
    for (let i = 0; i < 60 * 60 && !g.done; i++) {
      const input = p.act(g);
      if (i % 23 === 0) input.size = 1;
      if (i % 37 === 0) input.size = -1;
      g.step(input);
      const h = g.hero;
      if (h.mode !== "ground" && h.mode !== "air") continue;
      for (const s of g.town.build.shapes) {
        if (s.off || (h.size === HUGE && s.flags & 4)) continue;
        const deep = topAt(s, h.x, h.z) - h.y > h.body.step * 1.6 && s.y0 < h.y + h.h * 0.5;
        if (deep) expect(overlaps(s, h.x, h.z, h.r * 0.4), `${s.tag} at ${i}`).toBe(false);
      }
    }
    expect(w.movers.length).toBeGreaterThan(5);
  });
});
