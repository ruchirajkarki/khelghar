/** Simulated players fight every fight through the same stick and buttons as anyone else. */
import { describe, expect, it, vi } from "vitest";
import {
  type Daily,
  DT,
  daily,
  dailySpec,
  Fight,
  type FightSpec,
  mercy,
  type PieceId,
  Pilot,
  RUN,
  SKILLS,
  type SkillId,
  tooBig,
} from "./index";

// Whole fights are played out here: seconds on a quiet machine, much longer on a busy one.
vi.setConfig({ testTimeout: 300_000 });

function play(spec: FightSpec, skill: SkillId, seed: number) {
  const g = new Fight(spec);
  const p = new Pilot(SKILLS[skill], seed);
  while (!g.over && g.time < 400) {
    g.step(p.think(g, g.you, DT));
    g.events.length = 0;
  }
  return g;
}

/** Fight until it's won, with a little more heart after each loss, as in the game. */
function until(spec: (losses: number) => FightSpec, skill: SkillId, most: number, seed: number) {
  for (let i = 0; i <= most; i++) {
    const g = play(spec(i), skill, seed + i);
    if (g.over === "won") return { g, losses: i };
  }
  return null;
}
const hand = (g: Fight): PieceId[] => {
  const p = g.you.parts.filter((q) => !tooBig(q.id)).find((q) => q.slot === "armR");
  return p ? [p.id] : [];
};

describe("the whole run can be won", () => {
  for (const [skill, most] of [
    ["beginner", 6],
    ["average", 3],
    ["expert", 1],
  ] as const) {
    it(`by a simulated ${skill} player, carrying one piece from fight to fight`, {
      timeout: 240_000,
    }, () => {
      let body: PieceId[] = [];
      for (const [i, b] of RUN.entries()) {
        const done = until(
          (n) => ({ foe: b.foe, place: b.place, seed: 1000 + i * 31 + n, body, mercy: mercy(n) }),
          skill,
          most,
          5 + i,
        );
        expect(done, `${skill} against ${b.foe}`).not.toBeNull();
        body = hand(done!.g);
      }
    });
  }
});

describe("every day's three can be won", () => {
  const days: Daily[] = Array.from({ length: 28 }, (_, i) =>
    daily(
      new Date(Date.parse("2026-12-23T00:00:00Z") + i * 9 * 86400000).toISOString().slice(0, 10),
    ),
  );
  for (let k = 0; k < 4; k++) {
    it(`days ${k * 7 + 1} to ${k * 7 + 7} of 28 spread over most of a year`, {
      timeout: 240_000,
    }, () => {
      for (const d of days.slice(k * 7, k * 7 + 7)) {
        let body: PieceId[] = [];
        for (let i = 0; i < 3; i++) {
          const done = until((n) => dailySpec(d, i, body, n), "average", 4, d.number + i);
          expect(done, `${d.day} ${d.bouts[i].foe} ${d.twist.id}`).not.toBeNull();
          body = hand(done!.g);
        }
      }
    });
  }
});
