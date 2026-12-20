import { describe, expect, it } from "vitest";
import { COURSES, cleanOptions, DEFAULT_OPTIONS } from "./options";
import { dailySeed, kathmanduDateKey } from "./random";
import {
  airAt,
  birdAt,
  FIELD_ALT,
  groundAt,
  inCloud,
  LAKE_ALT,
  LAUNCH_ALT,
  makeSky,
  windAt,
} from "./sky";

describe("sky", () => {
  it("is the same for the same seed and options", () => {
    expect(makeSky(42)).toEqual(makeSky(42));
    expect(makeSky(42)).not.toEqual(makeSky(43));
  });

  it("puts the target at the course length", () => {
    for (const course of ["short", "standard", "long"] as const) {
      const sky = makeSky(7, { course });
      expect(sky.targetX).toBe(COURSES[course].length);
    }
  });

  it("runs from the launch down to the field and the lake", () => {
    const sky = makeSky(9);
    expect(groundAt(sky, -50)).toBe(LAUNCH_ALT);
    expect(groundAt(sky, 0)).toBe(LAUNCH_ALT);
    expect(groundAt(sky, sky.targetX)).toBe(FIELD_ALT);
    expect(groundAt(sky, sky.lakeStart + 10)).toBe(LAKE_ALT);
    for (let x = 0; x < sky.fieldStart; x += 50) {
      expect(groundAt(sky, x)).toBeLessThanOrEqual(LAUNCH_ALT);
      expect(groundAt(sky, x)).toBeGreaterThanOrEqual(FIELD_ALT);
    }
  });

  it("has thermals that lift and fade above their top", () => {
    const sky = makeSky(11);
    expect(sky.thermals.length).toBeGreaterThan(2);
    const t = sky.thermals[0];
    expect(airAt(sky, t.x, t.top - 200)).toBeCloseTo(t.strength, 5);
    expect(airAt(sky, t.x, t.top + 150)).toBeLessThanOrEqual(0);
    expect(airAt(sky, t.x + t.halfWidth + 1, 1500)).toBeLessThanOrEqual(0);
  });

  it("caps every thermal with a cloud you can fly into", () => {
    const sky = makeSky(12);
    const t = sky.thermals[1];
    expect(inCloud(sky, t.x, t.top)).toBe(true);
    expect(inCloud(sky, t.x, t.top - 100)).toBe(false);
  });

  it("has sinking air somewhere", () => {
    const skies = [1, 2, 3, 4, 5].map((s) => makeSky(s));
    expect(skies.some((sky) => sky.sinks.length > 0)).toBe(true);
    const sky = skies.find((s) => s.sinks.length)!;
    const s = sky.sinks[0];
    expect(airAt(sky, (s.x0 + s.x1) / 2, 1200)).toBeLessThan(0);
  });

  it("moves birds the same way every time", () => {
    const sky = makeSky(5, { birds: "many" });
    expect(sky.birds.length).toBeGreaterThan(3);
    for (const b of sky.birds) {
      const p = birdAt(b, 123.5);
      expect(p).toEqual(birdAt(b, 123.5));
      expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    }
    expect(makeSky(5, { birds: "few" }).birds.length).toBeLessThan(sky.birds.length);
  });

  it("only blows when there's wind", () => {
    expect(windAt(makeSky(3, { wind: "calm" }), 100)).toBe(0);
    expect(windAt(makeSky(3, { wind: "strong" }), 100)).toBeGreaterThan(2);
  });
});

describe("options", () => {
  it("keeps good values and replaces bad ones", () => {
    expect(cleanOptions({ course: "long", wind: "hurricane", bots: 9 })).toEqual({
      ...DEFAULT_OPTIONS,
      course: "long",
    });
    expect(cleanOptions(null)).toEqual(DEFAULT_OPTIONS);
    expect(cleanOptions({ bots: 3 }).bots).toBe(3);
    expect(cleanOptions({ course: "toString" }).course).toBe(DEFAULT_OPTIONS.course);
  });
});

describe("daily sky", () => {
  it("follows the Kathmandu date (UTC+5:45)", () => {
    expect(kathmanduDateKey(new Date("2026-12-19T18:14:00Z"))).toBe("2026-12-19");
    expect(kathmanduDateKey(new Date("2026-12-19T18:16:00Z"))).toBe("2026-12-20");
    expect(dailySeed("2026-12-19")).toBe(dailySeed("2026-12-19"));
    expect(dailySeed("2026-12-19")).not.toBe(dailySeed("2026-12-20"));
  });
});
