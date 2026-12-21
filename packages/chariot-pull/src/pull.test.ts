import { describe, expect, it } from "vitest";
import {
  cleanName,
  cleanOptions,
  DEFAULT_OPTIONS,
  isAction,
  type Judge,
  NAME_MAX,
} from "./protocol";
import {
  beatMs,
  HOLD_BEATS,
  idealBeats,
  judgeTap,
  LEVELS,
  limitBeats,
  START,
  STEADY_BEATS,
  stars,
  stepBeat,
} from "./pull";
import { buildRoute, ropeAt, sectionAt, stopIndexAt } from "./route";

const normal = LEVELS.normal;

describe("judging a pull", () => {
  it("grades timing and the rope", () => {
    expect(judgeTap("pull", { action: "pull", offset: 10 }, normal)).toBe("perfect");
    expect(judgeTap("pull", { action: "pull", offset: -90 }, normal)).toBe("good");
    expect(judgeTap("pull", { action: "pull", offset: 150 }, normal)).toBe("poor");
    expect(judgeTap("left", { action: "pull", offset: 0 }, normal)).toBe("wrong");
    expect(judgeTap("left", { action: "left", offset: 0 }, normal)).toBe("perfect");
    expect(judgeTap("pull", null, normal)).toBe("miss");
  });

  it("wants no pull on a hold beat, and nothing on a steady beat", () => {
    expect(judgeTap("hold", null, normal)).toBe("held");
    expect(judgeTap("hold", { action: "pull", offset: 0 }, normal)).toBe("jolt");
    expect(judgeTap("steady", { action: "pull", offset: 0 }, normal)).toBe("rest");
  });
});

const all = (j: Judge, n = 6) => Array.from({ length: n }, () => j);

describe("moving the chariot", () => {
  it("goes fastest when everyone pulls together", () => {
    let p = START;
    for (let i = 0; i < 10; i++)
      p = stepBeat(p, "pull", all("perfect"), [5, 5, 5, 5, 5, 5], normal, false).physics;
    expect(p.speed).toBeGreaterThan(0.95);
    expect(p.sway).toBe(0);
    let q = START;
    for (let i = 0; i < 10; i++)
      q = stepBeat(
        q,
        "pull",
        ["perfect", "perfect", "miss", "miss", "good", "poor"],
        [0, 0, 50, 140],
        normal,
        false,
      ).physics;
    expect(q.speed).toBeLessThan(p.speed);
    expect(q.distance).toBeLessThan(p.distance);
  });

  it("sways when people pull out of time, and the handlers steady it", () => {
    let p = START;
    let steadied = false;
    for (let i = 0; i < 30 && !steadied; i++) {
      const out = stepBeat(
        p,
        "pull",
        all("miss", 3).concat(all("poor", 3)),
        [-150, 0, 150],
        normal,
        false,
      );
      p = out.physics;
      steadied = out.steadyStarted;
    }
    expect(steadied).toBe(true);
    expect(p.speed).toBe(0);
    expect(p.steadyLeft).toBe(STEADY_BEATS);
    for (let i = 0; i < STEADY_BEATS; i++)
      p = stepBeat(p, "steady", all("rest"), [], normal, false).physics;
    expect(p.steadyLeft).toBe(0);
    expect(p.sway).toBeLessThan(0.5);
  });

  it("sways more in a narrow lane and on hard", () => {
    const js: Judge[] = ["perfect", "miss", "good", "miss"];
    const open = stepBeat(START, "pull", js, [0, 30], normal, false).physics.sway;
    const lane = stepBeat(START, "pull", js, [0, 30], normal, true).physics.sway;
    const hard = stepBeat(START, "pull", js, [0, 30], LEVELS.hard, false).physics.sway;
    expect(lane).toBeGreaterThan(open);
    expect(hard).toBeGreaterThan(open);
  });

  it("rolls on slowly during a hold, and a jolt adds sway", () => {
    const moving = { ...START, speed: 1 };
    const held = stepBeat(moving, "hold", all("held"), [], normal, false).physics;
    expect(held.distance).toBeGreaterThan(0);
    expect(held.speed).toBeLessThan(1);
    const jolted = stepBeat(moving, "hold", ["jolt", "jolt", "held"], [], normal, false).physics;
    expect(jolted.sway).toBeGreaterThan(held.sway);
  });
});

describe("stars", () => {
  it("rewards arriving in rhythm", () => {
    expect(stars(false, 1, 0)).toBe(0);
    expect(stars(true, 0.5, 3)).toBe(1);
    expect(stars(true, 0.75, 1)).toBe(2);
    expect(stars(true, 0.9, 0)).toBe(3);
    expect(stars(true, 0.9, 1)).toBe(2);
  });

  it("covers protocol helpers, exact pull/sway/hold physics, route queries and beat limits", () => {
    expect(cleanName("  Sita   Maharjan ")).toBe("Sita Maharjan");
    expect(cleanName("C".repeat(30))).toHaveLength(NAME_MAX);
    expect(cleanName(null)).toBe("");
    expect(isAction("left")).toBe(true);
    expect(isAction("jump")).toBe(false);
    expect(cleanOptions({ route: "full", difficulty: "hard", timer: "tight", team: 8 })).toEqual({
      route: "full",
      difficulty: "hard",
      timer: "tight",
      team: 8,
    });
    expect(cleanOptions({ route: "bad", team: 5 })).toEqual(DEFAULT_OPTIONS);

    expect(beatMs(120)).toBe(500);
    expect(judgeTap("pull", { action: "pull", offset: normal.perfectMs }, normal)).toBe("perfect");
    expect(judgeTap("pull", { action: "pull", offset: normal.perfectMs + 1 }, normal)).toBe("good");
    expect(judgeTap("pull", { action: "pull", offset: normal.goodMs }, normal)).toBe("good");
    expect(judgeTap("pull", { action: "pull", offset: normal.goodMs + 1 }, normal)).toBe("poor");

    expect(stars(true, 0.85, 0)).toBe(3);
    expect(stars(true, 0.84, 0)).toBe(2);
    expect(stars(true, 0.7, 2)).toBe(2);
    expect(stars(true, 0.69, 0)).toBe(1);

    // Steady decay step by step, hold from rest & sway drop without jolts, spread & sync sway reduction.
    const s1 = stepBeat(
      { distance: 10, speed: 0, sway: 0.9, steadyLeft: 2 },
      "steady",
      all("rest"),
      [],
      normal,
      false,
    );
    expect(s1.physics).toEqual({ distance: 10, speed: 0, sway: 0.7, steadyLeft: 1 });
    const s2 = stepBeat(s1.physics, "steady", all("rest"), [], normal, false);
    expect(s2.physics).toEqual({ distance: 10, speed: 0, sway: 0.25, steadyLeft: 0 });

    const holdCalm = stepBeat(
      { distance: 0, speed: 0, sway: 0.5, steadyLeft: 0 },
      "hold",
      all("held"),
      [],
      normal,
      false,
    );
    expect(holdCalm.physics.speed).toBe(0.15);
    expect(holdCalm.physics.sway).toBeCloseTo(0.45);

    const tightOffsets = stepBeat(START, "pull", all("good", 4), [10, 10, 10, 10], normal, false);
    const wideOffsets = stepBeat(
      START,
      "pull",
      all("good", 4),
      [-100, 100, -100, 100],
      normal,
      false,
    );
    expect(wideOffsets.physics.sway).toBeGreaterThan(tightOffsets.physics.sway);

    // High sync reduces existing sway; medium sync reduces it less.
    const highSync = stepBeat(
      { ...START, sway: 0.5 },
      "pull",
      all("perfect", 4),
      [0, 0, 0, 0],
      normal,
      false,
    );
    const midSync = stepBeat(
      { ...START, sway: 0.5 },
      "pull",
      ["perfect", "perfect", "good", "miss"],
      [0, 0, 0],
      normal,
      false,
    );
    expect(highSync.physics.sway).toBeCloseTo(0.4);
    expect(midSync.physics.sway).toBeGreaterThan(highSync.physics.sway);

    // Triggering steady moves 0.3 * speed on that beat.
    const tipped = stepBeat(
      { distance: 10, speed: 1, sway: 0.95, steadyLeft: 0 },
      "pull",
      all("miss", 4),
      [],
      normal,
      true,
    );
    expect(tipped.steadyStarted).toBe(true);
    expect(tipped.physics.distance).toBeGreaterThan(10);

    // Route helpers and ideal/limit beats with wires.
    const route = buildRoute("full", "hard", 42);
    for (let i = 1; i < route.features.length; i++) {
      expect(route.features[i].kind === "wire" && route.features[i - 1].kind === "wire").toBe(
        false,
      );
    }
    const corner = route.features.find((f) => f.kind === "left" || f.kind === "right")!;
    expect(sectionAt(route, corner.from)?.kind).toBe(corner.kind);
    expect(sectionAt(route, corner.to)).toBeNull();
    expect(ropeAt(route, corner.from)).toBe(corner.kind);
    expect(ropeAt(route, 0)).toBe("pull");
    expect(stopIndexAt(route, route.length)).toBe(route.stops.length - 1);

    const noWires = { ...route, features: route.features.filter((f) => f.kind !== "wire") };
    const wires = route.features.filter((f) => f.kind === "wire").length;
    if (wires > 0) {
      expect(idealBeats(route) - idealBeats(noWires)).toBe(wires * HOLD_BEATS);
    }
    expect(limitBeats(route, "relaxed")).toBeNull();
    expect(limitBeats(route, "normal")!).toBeGreaterThan(limitBeats(route, "tight")!);
  });
});
