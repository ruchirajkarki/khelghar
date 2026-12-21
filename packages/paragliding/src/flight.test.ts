import { describe, expect, it } from "vitest";
import { BOT_SKILLS, botControl, makeBrain } from "./bot";
import {
  CIRCLE,
  Flight,
  GLIDE,
  isControl,
  maxSteps,
  POLAR,
  RUFFLE_S,
  SPEED,
  WORLD_DT,
} from "./flight";
import { cleanName, NAME_MAX } from "./protocol";
import { compareScores, SCORING, scoreFlight, timePoints } from "./score";
import { makeSky, type Sky, windAt } from "./sky";

/** A sky with nothing in it but the ground. */
function stillSky(over: Partial<Sky> = {}): Sky {
  return {
    ...makeSky(1, { wind: "calm" }),
    thermals: [],
    clouds: [],
    sinks: [],
    birds: [],
    ridges: [],
    ...over,
  };
}

const fly = (f: Flight, c: (f: Flight) => number, max = 100_000) => {
  for (let i = 0; i < max && !f.landed; i++) f.advance(c(f) as 0 | 1 | 2);
  return f;
};

describe("flight", () => {
  it("glides about 7 metres forward for every metre down in still air", () => {
    const f = new Flight(stillSky());
    for (let i = 0; i < 200; i++) f.advance(GLIDE);
    const ratio = POLAR[GLIDE].fwd / POLAR[GLIDE].sink;
    expect(f.x / (f.x / ratio)).toBeCloseTo(ratio);
    expect(f.vario).toBeCloseTo(-POLAR[GLIDE].sink, 3);
    expect(f.t).toBeCloseTo(200 * WORLD_DT, 5);
  });

  it("goes faster and sinks more on the speed bar", () => {
    const a = new Flight(stillSky());
    const b = new Flight(stillSky());
    for (let i = 0; i < 100; i++) {
      a.advance(GLIDE);
      b.advance(SPEED);
    }
    expect(b.x).toBeGreaterThan(a.x);
    expect(b.y).toBeLessThan(a.y);
  });

  it("climbs when circling in a thermal and stops forward progress", () => {
    const sky = stillSky({ thermals: [{ x: 50, halfWidth: 100, strength: 4, top: 2000 }] });
    const f = new Flight(sky);
    for (let i = 0; i < 10; i++) f.advance(GLIDE);
    for (let i = 0; i < 60; i++) f.advance(CIRCLE);
    const x = f.x;
    const y = f.y;
    for (let i = 0; i < 40; i++) f.advance(CIRCLE);
    expect(f.x).toBeCloseTo(x, 1);
    expect(f.y).toBeGreaterThan(y + 30);
  });

  it("lands in the field, short, or in the lake", () => {
    const sky = stillSky();
    // Too far for a straight glide on the speed bar: lands short.
    const short = fly(new Flight(sky), () => SPEED);
    expect(short.landing?.kind).toBe("short");
    // Circle down above the target: lands in the field near it.
    const exact = fly(
      new Flight({ ...sky, targetX: 2000, fieldStart: 1700, lakeStart: 2090 }),
      (f) => (f.x >= 2000 ? CIRCLE : GLIDE),
    );
    expect(exact.landing?.kind).toBe("field");
    // It takes a moment to slow into the circle, so it lands just past.
    expect(Math.abs(exact.landing!.x - 2000)).toBeLessThan(25);
    // Glide past the target into the water.
    const wet = fly(new Flight({ ...sky, fieldStart: 2700, lakeStart: 3000 }), () => GLIDE);
    expect(wet.landing?.kind).toBe("lake");
  });

  it("tumbles and counts a hit when it flies into a bird", () => {
    const sky = stillSky({
      birds: [{ kind: "crossing", x0: 60, x1: 61, y: 1603, speed: 0.001, phase: 0, bob: 0 }],
    });
    const f = new Flight(sky);
    for (let i = 0; i < 30; i++) f.advance(GLIDE);
    expect(f.birdsHit).toBe(1);
    expect(f.lastHitStep).toBeGreaterThan(0);
  });

  it("counts time in cloud", () => {
    const sky = stillSky({ clouds: [{ x: 100, halfWidth: 200, bottom: 1500, top: 1700 }] });
    const f = new Flight(sky);
    for (let i = 0; i < 10; i++) f.advance(GLIDE);
    expect(f.inCloud).toBe(true);
    expect(f.cloudTime).toBeCloseTo(10 * WORLD_DT, 5);
  });

  it("ends a flight that never lands", () => {
    const sky = stillSky({ thermals: [{ x: 0, halfWidth: 400, strength: 6, top: 9000 }] });
    const f = fly(new Flight(sky), () => CIRCLE);
    expect(f.landing?.kind).toBe("timeout");
    expect(f.step).toBe(maxSteps(sky));
  });

  it("is deterministic", () => {
    const run = () => {
      const sky = makeSky(77, { birds: "many", wind: "strong" });
      const f = new Flight(sky);
      const brain = makeBrain(77, 0, 0.7);
      while (!f.landed) f.advance(botControl(f, brain));
      return [f.x, f.y, f.step, f.birdsHit, f.cloudTime];
    };
    expect(run()).toEqual(run());
  });
});

describe("scoring", () => {
  const sky = makeSky(1);
  it("gives the most for a quick landing on the target", () => {
    const s = scoreFlight(sky, { kind: "field", x: sky.targetX, step: 1, t: 1, hard: false }, 0, 0);
    expect(s.total).toBe(SCORING.accuracyMax + SCORING.madeField + SCORING.timeMax);
  });

  it("takes off points for birds, cloud and hard landings", () => {
    const base = { kind: "field" as const, x: sky.targetX + 30, step: 1, t: 400, hard: false };
    const clean = scoreFlight(sky, base, 0, 0);
    const messy = scoreFlight(sky, { ...base, hard: true }, 2, 5);
    expect(clean.total - messy.total).toBe(2 * SCORING.perBird + 40 + SCORING.hardLanding);
    expect(clean.metresFromTarget).toBe(30);
  });

  it("scores short landings by distance and ranks them below the field", () => {
    const short = scoreFlight(
      sky,
      { kind: "short", x: sky.targetX / 2, step: 1, t: 100, hard: false },
      0,
      0,
    );
    expect(short.distance).toBe(SCORING.distanceMax / 2);
    const field = scoreFlight(
      sky,
      { kind: "field", x: sky.targetX - 200, step: 1, t: 2000, hard: false },
      0,
      0,
    );
    expect(compareScores(field, short)).toBeLessThan(0);
  });

  it("never goes below zero", () => {
    const s = scoreFlight(sky, { kind: "short", x: 10, step: 1, t: 1, hard: true }, 20, 100);
    expect(s.total).toBe(0);
  });

  it("covers lake landings, timeout hard-landing exemption, accuracy cutoff and score tie-breaks", () => {
    const t = 250;
    const lake = scoreFlight(
      sky,
      { kind: "lake", x: sky.lakeStart + 20, step: 500, t, hard: false },
      0,
      0,
    );
    expect(lake.made).toBe(SCORING.lakeBase);
    expect(lake.time).toBe(Math.round(timePoints(sky, t) / 2));
    expect(lake.accuracy).toBe(0);
    expect(lake.distance).toBe(0);

    const timeout = scoreFlight(
      sky,
      { kind: "timeout", x: sky.targetX * 2, step: 999, t: 900, hard: true },
      0,
      0,
    );
    expect(timeout.hard).toBe(0);
    expect(timeout.distance).toBe(SCORING.distanceMax);

    const farField = scoreFlight(
      sky,
      { kind: "field", x: sky.targetX + SCORING.accuracyRange, step: 100, t: 200, hard: false },
      0,
      0,
    );
    expect(farField.accuracy).toBe(0);

    const fast = { ...lake, total: 500, seconds: 180 };
    const slow = { ...lake, total: 500, seconds: 220 };
    expect(compareScores(fast, slow)).toBeLessThan(0);
    expect(compareScores(slow, fast)).toBeGreaterThan(0);
    expect(compareScores(fast, fast)).toBe(0);
  });
});

describe("flight controls, bird cooldown, arrival height and protocol helpers", () => {
  it("validates controls and cleans pilot names", () => {
    expect(isControl(GLIDE)).toBe(true);
    expect(isControl(SPEED)).toBe(true);
    expect(isControl(CIRCLE)).toBe(true);
    expect(isControl(-1)).toBe(false);
    expect(isControl(3)).toBe(false);
    expect(isControl("0")).toBe(false);

    expect(cleanName(undefined)).toBe("");
    expect(cleanName("  Sita   Gurung ")).toBe("Sita Gurung");
    expect(cleanName("p".repeat(NAME_MAX + 5))).toHaveLength(NAME_MAX);
  });

  it("forces glide while ruffled, enforces bird cooldown, freezes after landing and computes arrivalHeight", () => {
    // Stationary bird right in front of launch; once hit, we stay near x while circling after ruffle ends.
    const f = new Flight(
      stillSky({
        wind: 2,
        birds: [{ kind: "crossing", x0: 5, x1: 5, y: 1605.3, speed: 0, phase: 0, bob: 0 }],
      }),
    );
    expect(f.groundSpeed).toBeCloseTo(f.fwd - windAt(f.sky, f.t) * f.drift, 5);
    f.advance(SPEED);
    expect(f.birdsHit).toBe(1);
    expect(f.ruffled).toBeCloseTo(RUFFLE_S, 5);
    // Next step is ruffled: SPEED request is overridden to GLIDE, and same bird is on cooldown.
    f.advance(SPEED);
    expect(f.control).toBe(GLIDE);
    expect(f.birdsHit).toBe(1);
    expect(f.snapshot()).toEqual({ step: f.step, x: f.x, y: f.y, control: GLIDE });

    // Arrival height branches: normal, past target, and unflyable headwind.
    expect(Number.isFinite(f.arrivalHeight())).toBe(true);
    const past = new Flight(stillSky({ targetX: 10 }));
    past.x = 20;
    expect(past.arrivalHeight()).toBeGreaterThan(0);
    const headwind = new Flight(stillSky({ wind: POLAR[GLIDE].fwd }));
    expect(headwind.arrivalHeight()).toBe(-Infinity);

    // Hard landing on SPEED and post-landing advance no-op.
    const hard = fly(new Flight(stillSky()), () => SPEED);
    expect(hard.landing?.hard).toBe(true);
    const landedStep = hard.step;
    const landedX = hard.x;
    hard.advance(GLIDE);
    expect(hard.step).toBe(landedStep);
    expect(hard.x).toBe(landedX);
  });
});

describe("bots", () => {
  it("make the field on the standard course in a light breeze", () => {
    let made = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const sky = makeSky(seed * 31, { course: "standard", wind: "light" });
      const f = new Flight(sky);
      const brain = makeBrain(seed, 0, BOT_SKILLS[0]);
      while (!f.landed) f.advance(botControl(f, brain));
      if (f.landing!.kind === "field") made++;
    }
    expect(made).toBeGreaterThanOrEqual(18);
  });

  it("better bots score more on average", () => {
    const avg = (skill: number) => {
      let total = 0;
      for (let seed = 1; seed <= 25; seed++) {
        const sky = makeSky(seed * 101, { course: "standard", wind: "light" });
        const f = new Flight(sky);
        const brain = makeBrain(seed, 0, skill);
        while (!f.landed) f.advance(botControl(f, brain));
        total += scoreFlight(sky, f.landing!, f.birdsHit, f.cloudTime).total;
      }
      return total / 25;
    };
    expect(avg(0.9)).toBeGreaterThan(avg(0.3));
  });
});
