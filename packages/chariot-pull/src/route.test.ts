import { describe, expect, it } from "vitest";
import { buildRoute, LEG_M, ropeAt, STOPS, sectionAt, stopIndexAt } from "./route";

describe("route", () => {
  it("follows the real stops in order, starting at Pulchowk", () => {
    const r = buildRoute("full", "normal", 1);
    expect(r.stops.map((s) => s.name)).toEqual([...STOPS]);
    expect(r.length).toBe(7 * LEG_M);
    expect(buildRoute("short", "normal", 1).stops.at(-1)!.name).toBe("Mangal Bazar");
    expect(buildRoute("festival", "normal", 1).stops.at(-1)!.name).toBe("Sundhara");
  });

  it("is the same for the same seed and different for another", () => {
    expect(buildRoute("festival", "hard", 42)).toEqual(buildRoute("festival", "hard", 42));
    expect(buildRoute("festival", "hard", 42)).not.toEqual(buildRoute("festival", "hard", 43));
  });

  it("keeps obstacles apart, inside the route, and clear of the stops", () => {
    for (let seed = 0; seed < 200; seed++) {
      const r = buildRoute("full", "hard", seed);
      expect(r.features.length).toBeGreaterThan(4);
      for (let i = 0; i < r.features.length; i++) {
        const f = r.features[i];
        expect(f.to).toBeGreaterThanOrEqual(f.from);
        if (i > 0) expect(f.from).toBeGreaterThan(r.features[i - 1].to);
        for (const s of r.stops) {
          expect(f.from <= s.at && f.to >= s.at).toBe(false);
        }
        expect(f.to).toBeLessThan(r.length);
      }
    }
  });

  it("has fewer obstacles on easy than on hard", () => {
    let easy = 0;
    let hard = 0;
    for (let seed = 0; seed < 50; seed++) {
      easy += buildRoute("full", "easy", seed).features.length;
      hard += buildRoute("full", "hard", seed).features.length;
    }
    expect(easy).toBeLessThan(hard);
  });

  it("asks for the right rope in corners and straight pulls elsewhere", () => {
    const r = buildRoute("full", "normal", 7);
    const corner = r.features.find((f) => f.kind === "left" || f.kind === "right")!;
    expect(ropeAt(r, (corner.from + corner.to) / 2)).toBe(corner.kind);
    expect(sectionAt(r, corner.from)).toBe(corner);
    expect(ropeAt(r, 0)).toBe("pull");
    expect(stopIndexAt(r, LEG_M * 2 + 1)).toBe(2);
  });
});
