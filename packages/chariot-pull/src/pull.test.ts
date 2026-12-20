import { describe, expect, it } from "vitest";
import type { Judge } from "./protocol";
import { judgeTap, LEVELS, START, STEADY_BEATS, stars, stepBeat } from "./pull";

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
});
