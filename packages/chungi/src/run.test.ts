import { describe, expect, it } from "vitest";
import {
  apexMetres,
  BASE_FLIGHT_MS,
  CALLED_TRICK_FACTOR,
  ChungiRun,
  IGNORE_AFTER_LAUNCH_MS,
  KICKS,
  MAX_DRIFT,
  MIN_FLIGHT_MS,
  multiplierFor,
  PERFECT_BONUS,
  plainFlight,
  TOSS_MS,
} from "./index";

/** Kick perfectly on every contact, `n` times. */
function perfectKicks(run: ChungiRun, n: number, kind: "kick" | "knee" | "heel" = "kick") {
  for (let i = 0; i < n; i++) run.kick(run.contactAt, kind);
}

describe("flight and speed", () => {
  it("starts with the toss and speeds up with each kick", () => {
    const run = new ChungiRun(1);
    expect(run.contactAt).toBe(TOSS_MS);
    expect(plainFlight(0)).toBe(BASE_FLIGHT_MS);
    expect(plainFlight(10)).toBeLessThan(plainFlight(5));
    expect(plainFlight(10_000)).toBe(MIN_FLIGHT_MS);
  });

  it("a knee kick flies shorter and a heel kick higher than a plain kick", () => {
    const a = new ChungiRun(1);
    const b = new ChungiRun(1);
    const c = new ChungiRun(1);
    a.kick(TOSS_MS, "kick");
    b.kick(TOSS_MS, "knee");
    c.kick(TOSS_MS, "heel");
    expect(b.flightMs).toBeLessThan(a.flightMs);
    expect(c.flightMs).toBeGreaterThan(a.flightMs);
  });

  it("the ball is at foot height at launch and contact, highest in between", () => {
    const run = new ChungiRun(1);
    run.kick(run.contactAt, "kick");
    expect(run.heightAt(run.launchAt)).toBeCloseTo(0, 6);
    expect(run.heightAt(run.contactAt)).toBeCloseTo(0, 6);
    const mid = (run.launchAt + run.contactAt) / 2;
    expect(run.heightAt(mid)).toBeCloseTo(apexMetres(run.flightMs), 6);
    expect(run.heightAt(run.contactAt + 100)).toBeLessThan(0);
  });
});

describe("kicking", () => {
  it("grades perfect and good by distance from contact", () => {
    const run = new ChungiRun(1);
    const [e1] = run.kick(TOSS_MS + 10, "kick");
    expect(e1).toMatchObject({
      type: "kick",
      grade: "perfect",
      points: KICKS.kick.points + PERFECT_BONUS,
    });
    const [e2] = run.kick(run.contactAt - 80, "kick");
    expect(e2).toMatchObject({
      type: "kick",
      grade: "good",
      points: KICKS.kick.points,
      offsetMs: -80,
    });
    expect(run.kicks).toBe(2);
  });

  it("drops the ball when nobody kicks in time", () => {
    const run = new ChungiRun(1);
    expect(run.update(TOSS_MS + 100)).toEqual([]);
    expect(run.update(TOSS_MS + 200)).toEqual([{ type: "end", reason: "dropped" }]);
    expect(run.ended).toBe("dropped");
    expect(run.kick(TOSS_MS + 250, "kick")).toEqual([]);
  });

  it("an early tap is a whiff: one swing per contact, so the ball drops and mashing fails", () => {
    const run = new ChungiRun(1);
    const t = TOSS_MS - 500;
    expect(run.kick(t, "kick")).toEqual([{ type: "whiff", kind: "kick" }]);
    expect(run.canKick(TOSS_MS)).toBe(false);
    expect(run.kick(TOSS_MS, "kick")).toEqual([]);
    expect(run.update(TOSS_MS + 200)).toEqual([{ type: "end", reason: "whiffed" }]);
    expect(run.result().reason).toBe("whiffed");

    // Tapping every 50 ms never keeps it up.
    for (let start = 0; start < 50; start += 7) {
      const spam = new ChungiRun(2);
      for (let tt = start; tt < 5000 && !spam.ended; tt += 50) spam.kick(tt, "kick");
      expect(spam.ended).toBe("whiffed");
      expect(spam.kicks).toBe(0);
    }
  });

  it("forgives a double tap right after a kick", () => {
    const run = new ChungiRun(1);
    run.kick(TOSS_MS, "kick");
    expect(run.kick(TOSS_MS + IGNORE_AFTER_LAUNCH_MS - 10, "kick")).toEqual([]);
    expect(run.whiffed).toBe(false);
    expect(run.kick(TOSS_MS + IGNORE_AFTER_LAUNCH_MS + 10, "kick")).toEqual([
      { type: "whiff", kind: "kick" },
    ]);
  });

  it("trick windows are tighter than a plain kick", () => {
    const run = new ChungiRun(1);
    const off = KICKS.heel.goodMs + 5; // inside plain, outside heel
    expect(off).toBeLessThan(KICKS.kick.goodMs);
    expect(run.kick(TOSS_MS - off, "heel")[0]).toEqual({ type: "whiff", kind: "heel" });
  });

  it("perfect streaks raise the multiplier and a good kick resets it", () => {
    expect(multiplierFor(0)).toBe(1);
    expect(multiplierFor(5)).toBe(2);
    expect(multiplierFor(15)).toBe(3);
    expect(multiplierFor(30)).toBe(4);
    const run = new ChungiRun(1);
    perfectKicks(run, 5);
    expect(run.multiplier).toBe(2);
    run.kick(run.contactAt + 70, "kick");
    expect(run.multiplier).toBe(1);
    expect(run.bestPerfectStreak).toBe(5);
  });

  it("off-centre kicks drift the ball until it flies out of reach; perfects pull it back", () => {
    const run = new ChungiRun(1);
    run.kick(run.contactAt + 80, "kick");
    run.kick(run.contactAt + 80, "kick");
    expect(run.drift).toBe(2);
    run.kick(run.contactAt, "kick");
    expect(run.drift).toBe(1);
    for (let i = 0; i < MAX_DRIFT - 2; i++) run.kick(run.contactAt + 80, "kick");
    expect(run.ended).toBeNull();
    const ev = run.kick(run.contactAt + 80, "kick");
    expect(ev.at(-1)).toEqual({ type: "end", reason: "away" });
    expect(run.result().reason).toBe("away");
  });
});

describe("called tricks", () => {
  it("calls a trick within the first few kicks and pays extra for landing it", () => {
    const run = new ChungiRun(7);
    let called: string | null = null;
    for (let i = 0; i < 10 && !called; i++) {
      const ev = run.kick(run.contactAt, "kick");
      const call = ev.find((e) => e.type === "call");
      if (call && call.type === "call") called = call.kind;
    }
    expect(called).not.toBeNull();
    expect(run.called).toBe(called);
    const kind = called as "knee" | "heel";
    const streak = run.perfectStreak;
    const [ev] = run.kick(run.contactAt, kind);
    expect(ev).toMatchObject({
      type: "kick",
      called: true,
      points:
        (KICKS[kind].points * CALLED_TRICK_FACTOR + PERFECT_BONUS) * multiplierFor(streak + 1),
    });
    expect(run.calledLanded).toBe(1);
    expect(run.tricks).toBe(1);
    expect(run.called).toBeNull();
  });

  it("is the same for the same seed", () => {
    const calls = (seed: number) => {
      const run = new ChungiRun(seed);
      const out: string[] = [];
      for (let i = 0; i < 40; i++)
        for (const e of run.kick(run.contactAt, "kick"))
          if (e.type === "call") out.push(`${i}:${e.kind}`);
      return out.join(",");
    };
    expect(calls(42)).toBe(calls(42));
    expect(calls(42).length).toBeGreaterThan(0);
  });
});

describe("a long perfect run", () => {
  it("speeds up to the shortest flight and keeps going", () => {
    const run = new ChungiRun(3);
    perfectKicks(run, 200);
    expect(run.ended).toBeNull();
    expect(run.kicks).toBe(200);
    expect(run.flightMs).toBeCloseTo(MIN_FLIGHT_MS, 6);
    expect(run.result()).toMatchObject({ kicks: 200, perfects: 200, bestPerfectStreak: 200 });
  });
});

// Edges and totals that mutation testing (StrykerJS) showed were unchecked.
describe("window edges and totals", () => {
  it("a kick right on the edge of a window still counts", () => {
    for (const kind of ["kick", "knee", "heel"] as const) {
      const spec = KICKS[kind];
      const early = new ChungiRun(1);
      expect(early.kick(TOSS_MS - spec.goodMs, kind)[0]).toMatchObject({
        type: "kick",
        grade: "good",
      });
      const late = new ChungiRun(1);
      expect(late.kick(TOSS_MS + spec.goodMs, kind)[0]).toMatchObject({
        type: "kick",
        grade: "good",
      });
      const past = new ChungiRun(1);
      expect(past.kick(TOSS_MS - spec.goodMs - 1, kind)[0]).toEqual({ type: "whiff", kind });
      const edge = new ChungiRun(1);
      expect(edge.kick(TOSS_MS - spec.perfectMs, kind)[0]).toMatchObject({ grade: "perfect" });
      const justOff = new ChungiRun(1);
      expect(justOff.kick(TOSS_MS + spec.perfectMs + 1, kind)[0]).toMatchObject({ grade: "good" });
    }
  });

  it("an early good kick drifts the ball the other way from a late one", () => {
    const run = new ChungiRun(1);
    run.kick(run.contactAt - 80, "kick");
    expect(run.drift).toBe(-1);
    run.kick(run.contactAt - 80, "kick");
    expect(run.drift).toBe(-2);
    run.kick(run.contactAt, "kick");
    expect(run.drift).toBe(-1);
  });

  it("adds every kick's points to the score", () => {
    const run = new ChungiRun(1);
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      for (const e of run.kick(run.contactAt + (i % 3 === 0 ? 60 : 0), "kick"))
        if (e.type === "kick") sum += e.points;
    }
    expect(sum).toBeGreaterThan(0);
    expect(run.score).toBe(sum);
    expect(run.result().score).toBe(sum);
  });

  it("judges a tap exactly at the end of the double-tap grace", () => {
    const run = new ChungiRun(1);
    run.kick(TOSS_MS, "kick");
    expect(run.canKick(TOSS_MS + IGNORE_AFTER_LAUNCH_MS - 1)).toBe(false);
    expect(run.canKick(TOSS_MS + IGNORE_AFTER_LAUNCH_MS)).toBe(true);
  });

  it("keeps the ball up until the very last moment of the widest window", () => {
    const run = new ChungiRun(1);
    const last = TOSS_MS + Math.max(KICKS.kick.goodMs, KICKS.knee.goodMs, KICKS.heel.goodMs);
    expect(run.update(last)).toEqual([]);
    expect(run.update(last + 1)).toEqual([{ type: "end", reason: "dropped" }]);
  });

  it("pays no called-trick bonus for the other trick", () => {
    const run = new ChungiRun(7);
    while (!run.called) run.kick(run.contactAt, "kick");
    const other = run.called === "knee" ? "heel" : "knee";
    const streak = run.perfectStreak;
    const [ev] = run.kick(run.contactAt, other);
    expect(ev).toMatchObject({
      type: "kick",
      called: false,
      points: (KICKS[other].points + PERFECT_BONUS) * multiplierFor(streak + 1),
    });
    expect(run.calledLanded).toBe(0);
  });

  it("no trick is called before the first call", () => {
    const run = new ChungiRun(3);
    expect(run.called).toBeNull();
    const [ev] = run.kick(run.contactAt, "knee");
    expect(ev).toMatchObject({ type: "kick", called: false });
  });
});
