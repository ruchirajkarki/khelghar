import { describe, expect, it } from "vitest";
import { act, begin, buildRoom, LEVELS, POWER_OF, solveRoom, solveStage, survey } from "./index";

describe.each(LEVELS.map((level) => [level.name, level] as const))("%s", (_, level) => {
  const room = buildRoom(level);

  it("can be finished, and par is the best there is", () => {
    const way = solveRoom(room);
    expect(way).not.toBeNull();
    expect({ moves: way?.moves, shifts: way?.shifts, powers: way?.powers }).toEqual(level.par);
  });

  it("is won by playing that way out", () => {
    let state = begin(room);
    for (const what of solveRoom(room)?.acts ?? []) {
      const result = act(room, state, what);
      if (!result.ok) throw new Error(`refused: ${JSON.stringify(what)} (${result.why})`);
      expect(result.events.some((e) => e.kind === "hit")).toBe(false);
      state = result.state;
    }
    expect(state.won).toBe(true);
    expect(state.moves).toBe(level.par.moves);
  });

  it("can't be done without what it is about", () => {
    for (const need of level.needs) {
      const without = solveRoom(room, {
        allow: (what, state) =>
          typeof need === "number"
            ? !(what.kind === "shift" && what.dim === need)
            : !(what.kind === "power" && POWER_OF[state.dim] === need),
      });
      expect(without, `solved without ${need}`).toBeNull();
    }
  });

  it("leaves something to spare in every stage", () => {
    room.stages.forEach((stage, i) => {
      const way = solveStage(room, begin(room, i));
      if (!way) throw new Error("no way through");
      if (way.shifts) expect(stage.shifts).toBeGreaterThan(way.shifts);
      const powers = Object.values(stage.powers).reduce((a, b) => a + b, 0);
      if (way.powers) expect(powers).toBeGreaterThan(way.powers);
    });
  });

  it("has no place that traps him", () => {
    room.stages.forEach((_stage, i) => {
      expect(survey(room, i).stuck).toEqual([]);
    });
  });
});

describe("the set of rooms", () => {
  it("has ids that are all different", () => {
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
  });

  it("goes up through the four worlds and never back", () => {
    const worlds = LEVELS.map((l) => l.world);
    expect(worlds).toEqual([...worlds].sort());
    expect(new Set(worlds)).toEqual(new Set([1, 2, 3, 4]));
  });

  it("starts gently: no shift or power is needed in the first two rooms", () => {
    for (const level of LEVELS.slice(0, 2)) {
      expect(level.par.shifts).toBe(0);
      expect(level.par.powers).toBe(0);
    }
  });

  it("ends the Line with its Keeper, in three stages", () => {
    const line = LEVELS.filter((l) => l.world === 1);
    expect(line.at(-1)?.boss).toBe("big");
    expect(line.at(-1)?.stages).toHaveLength(3);
  });
});
