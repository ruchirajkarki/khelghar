import { describe, expect, it } from "vitest";
import {
  banksAt,
  botActions,
  CODE_LENGTH,
  cleanName,
  finalTime,
  GRADES,
  isGrade,
  makeCourse,
  medalFor,
  NAME_MAX,
  newBotClock,
  newGuideMemory,
  newWorld,
  normalizeCode,
  PHYS,
  planLine,
  RIVER_LENGTH,
  sectionAt,
  seededRng,
  step,
  swimmersInReach,
  type World,
} from "./index";

/** A calm, straight test river with nothing in it. */
function flatWorld(): World {
  const c = makeCourse(1, "II");
  c.rocks = [];
  c.holes = [];
  c.whirlpools = [];
  c.bends = [];
  return newWorld(c);
}

const run = (w: World, ticks: number, actions: Parameters<typeof step>[1] = []) => {
  for (let i = 0; i < ticks; i++) step(w, i === 0 ? actions : [], () => 0.99);
};

describe("the river", () => {
  it("is the same for the same seed and grade", () => {
    expect(makeCourse(42, "III")).toEqual(makeCourse(42, "III"));
    expect(makeCourse(42, "III").rocks).not.toEqual(makeCourse(43, "III").rocks);
  });

  it("has more in it at higher grades", () => {
    const count = (g: (typeof GRADES)[number]) => {
      let n = 0;
      for (let s = 1; s <= 20; s++)
        n += makeCourse(s, g).rocks.length + makeCourse(s, g).whirlpools.length;
      return n;
    };
    expect(count("IV")).toBeGreaterThan(count("II"));
  });

  it("keeps every rock and whirlpool inside the banks, and never leaves a gap that traps the raft", () => {
    for (let s = 1; s <= 30; s++) {
      const c = makeCourse(s * 31, "IV");
      expect(c.length).toBe(RIVER_LENGTH);
      for (const w of c.whirlpools) {
        const [l, r] = banksAt(c, w.y);
        expect(w.x - w.r).toBeGreaterThan(l);
        expect(w.x + w.r).toBeLessThan(r);
      }
      for (let i = 0; i < c.rocks.length; i++)
        for (let j = i + 1; j < c.rocks.length; j++) {
          const a = c.rocks[i];
          const b = c.rocks[j];
          const gap = Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
          expect(gap < 0 || gap > 2 * PHYS.raftRadius).toBe(true);
        }
    }
  });
});

describe("paddling", () => {
  it("left side paddling turns the nose right, right side turns it left", () => {
    const a = flatWorld();
    run(a, 10, [{ seat: 0, action: { type: "stroke", dir: 1 } }]);
    expect(a.raft.heading).toBeGreaterThan(0.05);
    const b = flatWorld();
    run(b, 10, [{ seat: 1, action: { type: "stroke", dir: 1 } }]);
    expect(b.raft.heading).toBeLessThan(-0.05);
  });

  it("back paddling on the right turns right, like a real raft", () => {
    const w = flatWorld();
    run(w, 10, [{ seat: 3, action: { type: "stroke", dir: -1 } }]);
    expect(w.raft.heading).toBeGreaterThan(0.05);
  });

  it("both sides together go straight and get the sync bonus", () => {
    const w = flatWorld();
    const drift = flatWorld();
    run(drift, 1);
    step(w, [{ seat: 0, action: { type: "stroke", dir: 1 } }], () => 0.9);
    step(w, [{ seat: 1, action: { type: "stroke", dir: 1 } }], () => 0.9);
    expect(Math.abs(w.raft.spin)).toBeLessThan(0.05);
    expect(Math.abs(w.raft.heading)).toBeLessThan(0.05);
    expect(w.paddlers[1].stats.synced).toBe(1);
    expect(w.raft.vy).toBeGreaterThan(drift.raft.vy + 0.5);
  });

  it("ignores strokes that come faster than a paddler can paddle", () => {
    const w = flatWorld();
    step(w, [{ seat: 0, action: { type: "stroke", dir: 1 } }], () => 0.9);
    step(w, [{ seat: 0, action: { type: "stroke", dir: 1 } }], () => 0.9);
    expect(w.paddlers[0].stats.strokes).toBe(1);
  });
});

describe("swimmers", () => {
  const overboard = () => {
    const w = flatWorld();
    w.paddlers[2].inRaft = false;
    w.paddlers[2].x = w.raft.x - 3;
    w.paddlers[2].y = w.raft.y;
    w.paddlers[2].vx = w.raft.vx;
    w.paddlers[2].vy = w.raft.vy;
    return w;
  };

  it("takes two pulls to get someone back in", () => {
    const w = overboard();
    step(w, [{ seat: 0, action: { type: "pull" } }], () => 0.9);
    expect(w.paddlers[2].inRaft).toBe(false);
    step(w, [{ seat: 1, action: { type: "pull" } }], () => 0.9);
    expect(w.paddlers[2].inRaft).toBe(true);
    expect(w.paddlers[1].stats.rescues).toBe(1);
  });

  it("can't pull someone out of reach", () => {
    const w = overboard();
    w.paddlers[2].x = w.raft.x - 9;
    step(w, [{ seat: 0, action: { type: "pull" } }], () => 0.9);
    expect(w.events.some((e) => e.kind === "pull")).toBe(false);
  });

  it("the safety kayak brings a lost swimmer back, with a time penalty", () => {
    const w = overboard();
    w.paddlers[2].x = w.raft.x - 6;
    run(w, Math.ceil(PHYS.kayakAfter / 0.05) + 2);
    expect(w.paddlers[2].inRaft).toBe(true);
    expect(w.penalty).toBe(PHYS.kayakPenalty);
    expect(finalTime(w)).toBeCloseTo(w.t + PHYS.kayakPenalty);
  });
});

describe("a crew of bots", () => {
  it.each(GRADES)("gets down grade %s in a couple of minutes, every time", (grade) => {
    for (let seed = 1; seed <= 12; seed++) {
      const w = newWorld(makeCourse(seed * 7919, grade));
      const mem = newGuideMemory();
      const clock = newBotClock();
      const rng = seededRng(seed);
      while (!w.finished)
        step(
          w,
          botActions(w, planLine(w, mem), () => true, clock, rng),
          rng,
        );
      expect(w.raft.y).toBeGreaterThanOrEqual(w.course.length);
      expect(finalTime(w)).toBeGreaterThan(90);
      expect(finalTime(w)).toBeLessThan(200);
    }
  });
});

describe("medals", () => {
  it("are by time against the grade's par", () => {
    expect(medalFor("III", 120)).toBe("gold");
    expect(medalFor("III", 145)).toBe("silver");
    expect(medalFor("III", 170)).toBe("bronze");
    expect(medalFor("III", 250)).toBe("none");
    expect(medalFor("III", 135)).toBe("gold");
    expect(medalFor("III", 136)).toBe("silver");
  });
});

describe("protocol and course helpers", () => {
  it("cleans codes, names and grades from the network", () => {
    expect(normalizeCode("ab-c d9e")).toBe("ABCD");
    expect(normalizeCode("xy")).toHaveLength(2);
    expect(normalizeCode("abcdefgh")).toHaveLength(CODE_LENGTH);
    expect(cleanName(42)).toBe("");
    expect(cleanName("")).toBe("");
    expect(cleanName("  Ram   Bahadur ")).toBe("Ram Bahadur");
    expect(cleanName("Sita\t\nGurung")).toBe("Sita Gurung");
    expect(cleanName("r".repeat(NAME_MAX + 3))).toHaveLength(NAME_MAX);
    expect(isGrade("III")).toBe(true);
    expect(isGrade("V")).toBe(false);
    expect(isGrade(3)).toBe(false);
  });

  it("finds sections, and swimmers in reach", () => {
    const c = makeCourse(5, "III");
    expect(sectionAt(c, 0).kind).toBe("putin");
    expect(sectionAt(c, c.length + 50).kind).toBe("takeout");
    const w = flatWorld();
    expect(swimmersInReach(w)).toEqual([]);
    w.paddlers[3].inRaft = false;
    w.paddlers[3].x = w.raft.x + 2;
    w.paddlers[3].y = w.raft.y;
    expect(swimmersInReach(w)).toEqual([3]);
    w.paddlers[3].x = w.raft.x + PHYS.pullReach + 1;
    expect(swimmersInReach(w)).toEqual([]);
  });
});
