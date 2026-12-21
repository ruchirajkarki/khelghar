import { describe, expect, it } from "vitest";
import {
  type Clay,
  clayProfile,
  clayRadiusAt,
  clayVolume,
  dailyNumber,
  dailyOrder,
  dailyShareText,
  describePainting,
  generateOrder,
  gust,
  KILN,
  kilnPhaseFor,
  kilnResult,
  LEVELS,
  levelOrder,
  MAX_R,
  MIN_R,
  nepalDateKey,
  newClay,
  newKiln,
  orderTarget,
  outlineError,
  type Profile,
  paintScore,
  RINGS,
  SHAPE_IDS,
  SHAPES,
  setClayHeight,
  shapeClay,
  shapeProfile,
  shapeScore,
  starsFor,
  stepKiln,
  totalScore,
} from "./index";

/** Clay that copies a profile exactly at every ring. */
function clayFrom(p: Profile): Clay {
  return {
    height: p.height,
    radii: Array.from({ length: RINGS }, (_, i) => p.radiusAt((p.height * i) / (RINGS - 1))),
  };
}

/** A pretend potter: sweeps the finger up and down along the target outline. */
function throwPot(target: Profile, passes = 6, wobble = 0): Clay {
  let clay = setClayHeight(newClay(), target.height);
  const dt = 1 / 60;
  for (let p = 0; p < passes; p++) {
    for (let s = 0; s <= 90; s++) {
      const t = p % 2 ? 1 - s / 90 : s / 90;
      const y = t * target.height;
      clay = shapeClay(clay, { y, r: target.radiusAt(y) + wobble * Math.sin(s), dt });
    }
  }
  return clay;
}

describe("shapes", () => {
  it("every form stays on the wheel", () => {
    for (const id of SHAPE_IDS) {
      const p = shapeProfile(id);
      expect(p.height).toBe(SHAPES[id].height);
      for (let i = 0; i <= 50; i++) {
        const r = p.radiusAt((i / 50) * p.height);
        expect(r).toBeGreaterThanOrEqual(MIN_R);
        expect(r).toBeLessThanOrEqual(MAX_R);
      }
      expect(p.radiusAt(p.height + 0.01)).toBe(0);
    }
  });

  it("the curve passes through its points", () => {
    const def = SHAPES.ghaito;
    const p = shapeProfile("ghaito");
    for (const [t, r] of def.points) expect(p.radiusAt(t * def.height)).toBeCloseTo(r, 5);
  });

  it("a ghaito has a belly wider than its neck", () => {
    const p = shapeProfile("ghaito");
    expect(p.radiusAt(0.42 * p.height)).toBeGreaterThan(p.radiusAt(0.85 * p.height) + 0.3);
  });
});

describe("clay", () => {
  it("starts as a lump", () => {
    const c = newClay();
    expect(c.radii).toHaveLength(RINGS);
    expect(clayRadiusAt(c, 0.1)).toBeCloseTo(0.52, 2);
    expect(clayRadiusAt(c, c.height + 0.1)).toBe(0);
  });

  it("pressing in narrows the wall near the finger only", () => {
    const c = newClay();
    let n = c;
    for (let i = 0; i < 30; i++) n = shapeClay(n, { y: 0.5, r: 0.3, dt: 1 / 60 });
    expect(clayRadiusAt(n, 0.5)).toBeLessThan(0.36);
    expect(clayRadiusAt(n, 0.05)).toBeCloseTo(clayRadiusAt(c, 0.05), 2);
  });

  it("pulling out is slower than pressing in", () => {
    const c = newClay();
    const pressed = shapeClay(c, { y: 0.4, r: 0.32, dt: 0.1 });
    const pulled = shapeClay(c, { y: 0.4, r: 0.72, dt: 0.1 });
    const pressMove = 0.52 - clayRadiusAt(pressed, 0.4);
    const pullMove = clayRadiusAt(pulled, 0.4) - 0.52;
    expect(pressMove).toBeGreaterThan(pullMove);
  });

  it("never goes past the wheel's limits", () => {
    let c = newClay();
    for (let i = 0; i < 200; i++) c = shapeClay(c, { y: 0.5, r: 5, dt: 0.05 });
    for (let i = 0; i < 200; i++) c = shapeClay(c, { y: 0.2, r: -1, dt: 0.05 });
    for (const r of c.radii) {
      expect(r).toBeLessThanOrEqual(MAX_R);
      expect(r).toBeGreaterThanOrEqual(MIN_R);
    }
  });

  it("does nothing when the wheel is stopped or the finger is far above", () => {
    const c = newClay();
    expect(shapeClay(c, { y: 0.4, r: 0.2, dt: 0.1, speed: 0 })).toBe(c);
    expect(shapeClay(c, { y: 1.8, r: 0.2, dt: 0.1 })).toBe(c);
  });

  it("pulling up keeps the volume and makes the pot thinner", () => {
    const c = newClay();
    const tall = setClayHeight(c, 1.5);
    expect(tall.height).toBe(1.5);
    expect(clayVolume(tall)).toBeCloseTo(clayVolume(c), 5);
    expect(tall.radii[5]!).toBeLessThan(c.radii[5]!);
    const short = setClayHeight(c, 0.5);
    expect(short.radii[5]!).toBeGreaterThan(c.radii[5]!);
  });

  it("ignores a broken finger position", () => {
    const c = newClay();
    expect(shapeClay(c, { y: NaN, r: 0.3, dt: 0.1 })).toBe(c);
    expect(shapeClay(c, { y: 0.3, r: NaN, dt: 0.1 })).toBe(c);
    expect(setClayHeight(c, NaN)).toBe(c);
  });

  it("height stays between the limits", () => {
    expect(setClayHeight(newClay(), 9).height).toBe(2);
    expect(setClayHeight(newClay(), 0).height).toBe(0.3);
  });
});

describe("scoring", () => {
  it("a perfect copy scores 100", () => {
    for (const id of SHAPE_IDS) {
      const t = shapeProfile(id);
      expect(shapeScore(clayProfile(clayFrom(t)), t)).toBeGreaterThanOrEqual(99);
    }
  });

  it("the untouched lump scores low", () => {
    for (const id of ["ghaito", "surahi", "diyo", "matka"] as const) {
      expect(shapeScore(clayProfile(newClay()), shapeProfile(id))).toBeLessThan(55);
    }
  });

  it("a careful potter gets three stars on the shape", () => {
    for (const id of SHAPE_IDS) {
      const t = shapeProfile(id);
      const s = shapeScore(clayProfile(throwPot(t)), t);
      expect(s, id).toBeGreaterThanOrEqual(90);
    }
  });

  it("a shaky potter scores less than a careful one", () => {
    const t = shapeProfile("matka");
    const careful = shapeScore(clayProfile(throwPot(t)), t);
    const shaky = shapeScore(clayProfile(throwPot(t, 6, 0.12)), t);
    expect(shaky).toBeLessThan(careful);
  });

  it("outline error is symmetric", () => {
    const a = shapeProfile("matka");
    const b = shapeProfile("kalash");
    expect(outlineError(a, b)).toBeCloseTo(outlineError(b, a), 9);
  });

  it("totals and stars", () => {
    expect(totalScore({ shape: 100, fire: 100, paint: 100 })).toBe(100);
    expect(totalScore({ shape: 80, fire: 60, paint: 100 })).toBe(80);
    expect(starsFor(95)).toBe(3);
    expect(starsFor(80)).toBe(2);
    expect(starsFor(60)).toBe(1);
    expect(starsFor(20)).toBe(0);
  });
});

describe("firing", () => {
  const run = (policy: (heat: number) => boolean) => {
    let k = newKiln(0.7);
    while (!k.done) k = stepKiln(k, 1 / 60, policy(k.heat));
    return kilnResult(k);
  };

  it("keeping the heat in the band fires it perfectly", () => {
    const mid = (KILN.band[0] + KILN.band[1]) / 2;
    const r = run((h) => h < mid);
    expect(r.label).toBe("perfect");
    expect(r.score).toBeGreaterThanOrEqual(90);
  });

  it("never fanning leaves it underfired", () => {
    expect(run(() => false).label).toBe("underfired");
  });

  it("fanning all the time scorches it", () => {
    const r = run(() => true);
    expect(r.label).toBe("scorched");
    expect(r.score).toBeLessThan(50);
  });

  it("ends after the set time and then stops changing", () => {
    let k = newKiln();
    for (let i = 0; i < 2000; i++) k = stepKiln(k, 1 / 60, false);
    expect(k.done).toBe(true);
    expect(k.t).toBeCloseTo(KILN.duration, 9);
    expect(stepKiln(k, 1, true)).toBe(k);
  });
});

describe("painting", () => {
  it("plain request, plain pot scores 100", () => {
    expect(paintScore({}, {})).toBe(100);
  });

  it("matching the request scores 100, missing it scores less", () => {
    const req = { rim: { pattern: "wave" as const, color: "white" as const } };
    expect(paintScore(req, req)).toBe(100);
    expect(paintScore({}, req)).toBe(67);
    expect(paintScore({ rim: { pattern: "wave", color: "red" } }, req)).toBe(87);
    expect(paintScore({ rim: { pattern: "dots", color: "white" } }, req)).toBe(80);
    expect(paintScore({ ...req, belly: { pattern: "line", color: "black" } }, req)).toBe(83);
  });

  it("describes a painting in words", () => {
    expect(describePainting({})).toBe("plain, no paint");
    expect(describePainting({ rim: { pattern: "wave", color: "white" } })).toBe(
      "a white wave on the rim",
    );
    expect(
      describePainting({
        rim: { pattern: "dots", color: "white" },
        belly: { pattern: "zigzag", color: "red" },
      }),
    ).toBe("white dots on the rim and a red zigzag on the belly");
  });
});

describe("orders", () => {
  it("levels start with the hand-made ones and never run out", () => {
    expect(levelOrder(1).shape).toBe(LEVELS[0]!.shape);
    expect(levelOrder(1).key).toBe("level:1");
    const far = levelOrder(500);
    expect(far.key).toBe("level:500");
    expect(SHAPES[far.shape].difficulty).toBeGreaterThanOrEqual(4);
    expect(levelOrder(40)).toEqual(levelOrder(40));
  });

  it("generated orders are repeatable and sensible", () => {
    for (let i = 0; i < 200; i++) {
      const o = generateOrder(`x${i}`, `seed${i}`);
      expect(o).toEqual(generateOrder(`x${i}`, `seed${i}`));
      expect(o.heightScale).toBeGreaterThanOrEqual(0.92);
      expect(o.heightScale).toBeLessThanOrEqual(1.08);
      expect(Object.keys(o.paint).length).toBeLessThanOrEqual(2);
      expect(o.note.length).toBeGreaterThan(5);
      const t = orderTarget(o);
      expect(t.height).toBeGreaterThan(0);
    }
  });

  it("the daily order is the same for everyone on a Nepal date and changes by day", () => {
    expect(dailyOrder("2026-12-19")).toEqual(dailyOrder("2026-12-19"));
    const week = new Set(
      Array.from({ length: 7 }, (_, i) => JSON.stringify(dailyOrder(`2026-12-${20 + i}`))),
    );
    expect(week.size).toBe(7);
  });

  it("uses the Kathmandu date", () => {
    expect(nepalDateKey(new Date("2026-12-19T18:15:00Z"))).toBe("2026-12-20");
    expect(nepalDateKey(new Date("2026-12-19T18:14:00Z"))).toBe("2026-12-19");
    expect(dailyNumber("2026-12-19")).toBe(1);
    expect(dailyNumber("2026-12-25")).toBe(7);
  });

  it("share text names the pot and the score", () => {
    const text = dailyShareText("2026-12-19", 87, 2);
    expect(text).toContain("Mato #1");
    expect(text).toContain("★★☆ 87/100");
  });
});

describe("kiln wind per order", () => {
  it("is fixed for an order and differs between orders", () => {
    expect(kilnPhaseFor({ key: "daily:2026-12-19" })).toBe(
      kilnPhaseFor({ key: "daily:2026-12-19" }),
    );
    expect(kilnPhaseFor({ key: "level:1" })).not.toBe(kilnPhaseFor({ key: "level:2" }));
    expect(kilnPhaseFor({ key: "level:1" })).toBeLessThan(6.3);
  });

  it("checks clay/kiln/paint/star boundary conditions", () => {
    const c = newClay();
    expect(clayRadiusAt(c, -0.01)).toBe(0);
    expect(clayRadiusAt(c, 0)).toBeGreaterThan(0);
    expect(clayRadiusAt(c, c.height)).toBeGreaterThan(0);
    expect(shapeClay(c, { y: 0.4, r: 0.3, dt: 0 })).toBe(c);
    expect(shapeClay(c, { y: -1, r: 0.3, dt: 0.1 })).toBe(c);
    expect(setClayHeight(c, c.height)).toBe(c);

    // Stars exact boundaries: 88, 72, 50.
    expect(starsFor(88)).toBe(3);
    expect(starsFor(87)).toBe(2);
    expect(starsFor(72)).toBe(2);
    expect(starsFor(71)).toBe(1);
    expect(starsFor(50)).toBe(1);
    expect(starsFor(49)).toBe(0);

    // Kiln non-positive dt, warm-up window, good firing, scorch penalty and gust phase.
    const k0 = newKiln(0);
    expect(stepKiln(k0, 0, true)).toBe(k0);
    expect(stepKiln(k0, -1, true)).toBe(k0);
    const warmed = stepKiln(k0, KILN.warmup, false);
    expect(warmed.cold).toBe(0);
    const postWarm = stepKiln(warmed, 0.5, false);
    expect(postWarm.cold).toBeCloseTo(0.5);
    expect(gust({ t: 1, phase: 0 })).not.toBeCloseTo(gust({ t: 1, phase: 1.2 }));

    const counted = KILN.duration - KILN.warmup;
    expect(kilnResult({ ...k0, inBand: counted * 0.85 * 0.85, hot: KILN.scorchAfter })).toEqual({
      score: 85,
      label: "perfect",
    });
    expect(kilnResult({ ...k0, inBand: counted * 0.85 * 0.55, hot: 0 })).toEqual({
      score: 55,
      label: "good",
    });
    expect(kilnResult({ ...k0, inBand: counted * 0.85 * 0.54, hot: 0 }).label).toBe("underfired");
    expect(
      kilnResult({ ...k0, inBand: counted * 0.85 * 0.8, hot: KILN.scorchAfter + 0.01 }),
    ).toEqual({
      score: 55,
      label: "scorched",
    });
    expect(kilnResult({ ...k0, inBand: 0, hot: KILN.scorchAfter + 0.1 })).toEqual({
      score: 0,
      label: "scorched",
    });

    // Three painted zones and completely mismatched band.
    const req = { rim: { pattern: "wave" as const, color: "white" as const } };
    expect(paintScore({ rim: { pattern: "line", color: "black" } }, req)).toBe(67);
    expect(
      describePainting({
        rim: { pattern: "line", color: "white" },
        shoulder: { pattern: "dots", color: "black" },
        belly: { pattern: "wave", color: "red" },
      }),
    ).toBe("a white line on the rim, black dots on the shoulder and a red wave on the belly");
  });
});
