import { describe, expect, it } from "vitest";
import { cleanName, NAME_MAX } from "./protocol";
import {
  catchChance,
  cleanOptions,
  DEFAULT_OPTIONS,
  depthOf,
  driftLane,
  guardKnock,
  HOLE_OUT,
  hitDistance,
  hitsAllowed,
  isLane,
  isZone,
  launchDistance,
  METER_PERIOD,
  MID_MAX,
  meterAccuracy,
  meterPos,
  msForAccuracy,
  NEAR_MAX,
  qualityOf,
  scoreInnings,
  splitZone,
  throwLanding,
  toMetres,
  ZONES,
  zoneOf,
} from "./rules";

const fixed = (v: number) => () => v;

describe("timing meter", () => {
  it("sweeps from 0 to 1 and back", () => {
    expect(meterPos(0, 1000)).toBe(0);
    expect(meterPos(250, 1000)).toBe(0.5);
    expect(meterPos(500, 1000)).toBe(1);
    expect(meterPos(750, 1000)).toBe(0.5);
    expect(meterPos(1000, 1000)).toBe(0);
  });

  it("is most accurate in the middle", () => {
    expect(meterAccuracy(250, 1000)).toBe(1);
    expect(meterAccuracy(0, 1000)).toBe(0);
    expect(meterAccuracy(-1, 1000)).toBe(0);
    expect(meterAccuracy(Number.NaN, 1000)).toBe(0);
  });

  it("msForAccuracy gives back the accuracy asked for", () => {
    for (const acc of [0, 0.3, 0.7, 0.95, 1]) {
      for (const side of [1, -1] as const) {
        const ms = msForAccuracy(acc, METER_PERIOD.hit2, side, 1);
        expect(meterAccuracy(ms, METER_PERIOD.hit2)).toBeCloseTo(acc, 2);
      }
    }
  });

  it("grades taps", () => {
    expect(qualityOf(0.95)).toBe("perfect");
    expect(qualityOf(0.75)).toBe("good");
    expect(qualityOf(0.5)).toBe("ok");
    expect(qualityOf(0.2)).toBe("miss");
  });
});

describe("field", () => {
  it("has 9 spots", () => {
    expect(ZONES).toHaveLength(9);
    expect(new Set(ZONES).size).toBe(9);
  });
  it("splits depth by distance", () => {
    expect(depthOf(3)).toBe("near");
    expect(depthOf(10)).toBe("mid");
    expect(depthOf(20)).toBe("far");
    expect(zoneOf("left", 16)).toBe("left-far");
  });
});

describe("shots", () => {
  it("a clean flick goes further than a scuffed one", () => {
    const clean = launchDistance(1, fixed(0.5));
    const scuffed = launchDistance(0.2, fixed(0.5));
    expect(clean).toBeGreaterThan(15);
    expect(scuffed).toBeLessThan(5);
    expect(scuffed).toBeGreaterThanOrEqual(1);
  });

  it("only shaky hits drift to another lane", () => {
    expect(driftLane("left", 0.95, fixed(0))).toBe("left");
    expect(driftLane("left", 0.1, fixed(0))).toBe("centre");
    expect(driftLane("centre", 0.1, fixed(0))).toBe("left");
  });

  it("a perfect throw lands at the dulo, a wild one far off", () => {
    expect(throwLanding(10, 1, fixed(0.5))).toBeLessThanOrEqual(HOLE_OUT);
    expect(throwLanding(10, 0.2, fixed(0.5))).toBeGreaterThan(3);
  });

  it("a guard swing knocks the throw away only if it connects", () => {
    expect(guardKnock(0.2)).toBe(0);
    expect(guardKnock(0.9)).toBeGreaterThan(2);
  });

  it("later hits in the air add less", () => {
    expect(hitDistance(1, 0)).toBeGreaterThan(hitDistance(1, 1));
    expect(hitDistance(1, 1)).toBeGreaterThan(hitDistance(1, 2));
  });

  it("a fumbled pop allows no hits, a weak one only one", () => {
    expect(hitsAllowed("miss", 3)).toBe(0);
    expect(hitsAllowed("ok", 3)).toBe(1);
    expect(hitsAllowed("good", 3)).toBe(3);
    expect(hitsAllowed("perfect", 2)).toBe(2);
  });
});

describe("scoring", () => {
  it("village rule: distance times hits in the air", () => {
    expect(scoreInnings(20.4, 2, "hits")).toBe(40);
    expect(scoreInnings(9.6, 0, "hits")).toBe(10);
  });
  it("distance rule ignores hits", () => {
    expect(scoreInnings(20.4, 3, "distance")).toBe(20);
  });
  it("converts to metres", () => {
    expect(toMetres(10)).toBe(6);
  });
});

describe("house rules", () => {
  it("falls back to defaults for junk", () => {
    expect(cleanOptions(null)).toEqual(DEFAULT_OPTIONS);
    expect(cleanOptions({ innings: 4, maxHits: "x", scoring: "lol" })).toEqual(DEFAULT_OPTIONS);
  });
  it("keeps valid choices", () => {
    const o = cleanOptions({
      innings: 5,
      catchOut: false,
      throwBack: false,
      maxHits: 1,
      scoring: "distance",
      holeOutLosesAll: true,
    });
    expect(o).toEqual({
      innings: 5,
      catchOut: false,
      throwBack: false,
      maxHits: 1,
      scoring: "distance",
      holeOutLosesAll: true,
    });
  });
  it("changes only what is sent", () => {
    const base = cleanOptions({ innings: 5 });
    expect(cleanOptions({ catchOut: false }, base)).toMatchObject({ innings: 5, catchOut: false });
  });

  it("covers protocol names, zone/lane guards, exact meter/depth thresholds and shot formulas", () => {
    expect(cleanName("  Kiran   Thapa ")).toBe("Kiran Thapa");
    expect(cleanName("D".repeat(30))).toHaveLength(NAME_MAX);
    expect(cleanName(null)).toBe("");

    expect(depthOf(NEAR_MAX - 0.1)).toBe("near");
    expect(depthOf(NEAR_MAX)).toBe("mid");
    expect(depthOf(MID_MAX - 0.1)).toBe("mid");
    expect(depthOf(MID_MAX)).toBe("far");

    expect(isLane("left")).toBe(true);
    expect(isLane("up")).toBe(false);
    expect(isLane(12)).toBe(false);
    expect(isZone("centre-mid")).toBe(true);
    expect(isZone("centre-top")).toBe(false);
    expect(isZone(null)).toBe(false);
    expect(splitZone("right-far")).toEqual({ lane: "right", depth: "far" });

    expect(qualityOf(0.9)).toBe("perfect");
    expect(qualityOf(0.89)).toBe("good");
    expect(qualityOf(0.7)).toBe("good");
    expect(qualityOf(0.69)).toBe("ok");
    expect(qualityOf(0.45)).toBe("ok");
    expect(qualityOf(0.44)).toBe("miss");

    expect(msForAccuracy(0.5, 1000, -1, 0)).toBeLessThan(250);
    expect(msForAccuracy(0.5, 1000, 1, 0)).toBeGreaterThan(250);

    expect(launchDistance(0.8, fixed(1))).toBeGreaterThan(launchDistance(0.8, fixed(0)));
    expect(driftLane("centre", 0.7, fixed(0))).toBe("centre");
    expect(driftLane("centre", 0.1, fixed(0.6))).toBe("right");
    expect(driftLane("centre", 0.1, fixed(0.8))).toBe("centre");

    expect(catchChance("perfect", "launch")).toBeGreaterThan(catchChance("perfect", "strike"));
    expect(catchChance("miss", "strike")).toBe(0.55);

    expect(throwLanding(30, 0.8, fixed(0.5))).toBeGreaterThan(throwLanding(5, 0.8, fixed(0.5)));
    expect(throwLanding(10, 0.5, fixed(1))).toBeGreaterThan(throwLanding(10, 0.5, fixed(0)));
    expect(guardKnock(0.6)).toBe(5);
    expect(hitDistance(0.5, 0)).toBeGreaterThan(3);
    expect(hitDistance(0.5, 0)).toBeLessThan(hitDistance(1, 0));
  });
});
