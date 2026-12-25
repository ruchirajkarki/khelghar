import { describe, expect, it } from "vitest";
import { errandFor, makeErrand } from "./errand";
import { Night } from "./night";
import { play, type Route, SKILLS } from "./pilot";
import type { AreaId } from "./plan";

/** Whole nights, start to sea, through the stick and the buttons. */
describe("the way out", () => {
  const nights: [keyof typeof SKILLS, Route, AreaId[]][] = [
    ["expert", "vents-penguins", ["hall", "kitchen", "vents", "penguins", "plant", "tank", "roof"]],
    ["average", "vents-shop", ["hall", "kitchen", "vents", "shop", "plant", "tank", "roof"]],
    ["average", "hatch", ["hall", "kitchen", "penguins", "plant", "tank", "roof"]],
    ["beginner", "vents-penguins", ["hall", "kitchen", "vents", "plant", "tank", "roof"]],
  ];
  it.each(nights)("a %s gets out by %s", { timeout: 600_000 }, (who, route, areas) => {
    const n = new Night();
    const r = play(n, SKILLS[who], route, 3);
    expect(r.trouble).toBeNull();
    expect(n.over).toBe(true);
    expect(n.gate).toBeGreaterThan(0);
    // Being carried back can open a shorter way round.
    if (!n.caught) for (const a of areas) expect(n.seen.has(a), a).toBe(true);
    expect(n.seen.size).toBeGreaterThan(5);
  });
});

describe("every night's errand", () => {
  it.each(Array.from({ length: 12 }, (_, i) => i * 7 + 1))(
    "seed %i can be done",
    { timeout: 300_000 },
    (seed) => {
      const n = new Night({ errand: makeErrand(seed + 1000) });
      const r = play(n, SKILLS.average, "vents-penguins", seed, 900);
      expect(r.trouble).toBeNull();
      expect(n.found.size).toBe(5);
    },
  );

  it("starts on its first day", () => {
    expect(errandFor("2026-12-23").finds).toHaveLength(5);
  });
});
