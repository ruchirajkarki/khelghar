import { describe, expect, it } from "vitest";
import { DASHAIN_PING_SONG, getTrack, leadInMs, TRACKS } from "./music";
import {
  ANGLE_CHANGE,
  beatInterval,
  beatTimes,
  compareResults,
  formatHeight,
  GOOD_MS,
  heightCm,
  MAX_DEG,
  PERFECT_MS,
  RUN_MS,
  START_DEG,
  SwingRun,
  scoreTaps,
} from "./swing";

const BPM = 90;
const STEP = beatInterval(BPM);

describe("beat timing", () => {
  it("puts a beat every 60000/bpm ms, from 0 to the end of the run", () => {
    expect(STEP).toBeCloseTo(666.667, 2);
    const beats = beatTimes(BPM);
    expect(beats[0]).toBe(0);
    expect(beats).toHaveLength(46); // 0 .. 45 beats, the last one at exactly 30 s
    expect(beats.at(-1)).toBeCloseTo(RUN_MS, 6);
    expect(beats[10]).toBeCloseTo(10 * STEP, 6);
  });

  it("judges perfect, good and off-beat taps by distance to the nearest beat", () => {
    const run = new SwingRun(BPM);
    expect(run.tap(STEP * 2 + PERFECT_MS)).toMatchObject({ judgement: "perfect", beat: 2 });
    expect(run.tap(STEP * 3 - PERFECT_MS - 1)).toMatchObject({ judgement: "good", beat: 3 });
    expect(run.tap(STEP * 4 + GOOD_MS)).toMatchObject({ judgement: "good", beat: 4 });
    expect(run.tap(STEP * 5 + GOOD_MS + 1)).toMatchObject({ judgement: "offbeat" });
    expect(run.tap(STEP * 5.5)).toMatchObject({ judgement: "offbeat" });
  });

  it("counts only one tap per beat", () => {
    const run = new SwingRun(BPM);
    expect(run.tap(STEP - 10).judgement).toBe("perfect");
    expect(run.tap(STEP + 10).judgement).toBe("offbeat");
  });

  it("refuses taps out of order or outside the run", () => {
    const run = new SwingRun(BPM);
    expect(run.tap(5000).accepted).toBe(true);
    expect(run.tap(4000).accepted).toBe(false);
    expect(run.tap(RUN_MS + GOOD_MS + 1).accepted).toBe(false);
    expect(new SwingRun(BPM).tap(-500).accepted).toBe(false);
    expect(new SwingRun(BPM).tap(Number.NaN).accepted).toBe(false);
  });
});

describe("the swing", () => {
  it("goes higher with every beat hit and lower with misses", () => {
    const run = new SwingRun(BPM);
    run.tap(0);
    expect(run.deg).toBe(START_DEG + ANGLE_CHANGE.perfect);
    run.tap(STEP + 100);
    expect(run.deg).toBe(START_DEG + ANGLE_CHANGE.perfect + ANGLE_CHANGE.good);
    run.tap(STEP * 1.5);
    expect(run.deg).toBe(
      START_DEG + ANGLE_CHANGE.perfect + ANGLE_CHANGE.good + ANGLE_CHANGE.offbeat,
    );
  });

  it("loses height for beats that pass with no tap", () => {
    const run = new SwingRun(BPM);
    run.advance(STEP * 2 + GOOD_MS + 1); // beats 0, 1, 2 went by
    expect(run.counts.skipped).toBe(3);
    expect(run.deg).toBe(START_DEG + 3 * ANGLE_CHANGE.skipped);
  });

  it("never goes below 0 or above the top", () => {
    const lazy = scoreTaps([], BPM);
    expect(lazy.finalDeg).toBe(0);
    expect(lazy.skipped).toBe(46);
    const perfect = scoreTaps(beatTimes(BPM), BPM);
    expect(perfect.perfect).toBe(46);
    expect(perfect.peakDeg).toBe(MAX_DEG);
    expect(perfect.peakCm).toBe(heightCm(MAX_DEG));
    expect(formatHeight(perfect.peakCm)).toBe("12.0 m");
  });

  it("only reaches the top with a near-perfect run", () => {
    const beats = beatTimes(BPM);
    // Every beat hit, but only "good".
    const allGood = scoreTaps(
      beats.map((b) => b + 100),
      BPM,
    );
    expect(allGood.good).toBe(46);
    expect(allGood.peakDeg).toBeLessThan(MAX_DEG);
    // Missing a few beats costs height.
    const someMissed = scoreTaps(
      beats.filter((_, i) => i % 5 !== 0),
      BPM,
    );
    expect(someMissed.peakCm).toBeLessThan(scoreTaps(beats, BPM).peakCm);
  });

  it("punishes button mashing", () => {
    const mash: number[] = [];
    for (let t = 0; t <= RUN_MS; t += 50) mash.push(t);
    const res = scoreTaps(mash, BPM);
    expect(res.offbeat).toBeGreaterThan(res.perfect + res.good);
    expect(res.peakCm).toBeLessThan(
      scoreTaps(
        beatTimes(BPM).map((b) => b + 120),
        BPM,
      ).peakCm,
    );
  });

  it("gives the same score however the taps are fed in", () => {
    const taps = beatTimes(BPM).map((b, i) => b + ((i * 37) % 160) - 80);
    const run = new SwingRun(BPM);
    for (const t of taps) {
      run.advance(t - 50);
      run.tap(t);
    }
    expect(run.finish()).toEqual(scoreTaps(taps, BPM));
  });

  it("swings to the end of its arc on every beat", () => {
    const run = new SwingRun(BPM);
    expect(run.angleAt(0)).toBeCloseTo(START_DEG);
    expect(run.angleAt(STEP)).toBeCloseTo(-START_DEG);
    expect(run.angleAt(STEP / 2)).toBeCloseTo(0);
  });

  it("ranks higher swings first, then more perfect beats, then whoever got there first", () => {
    const a = { ...scoreTaps(beatTimes(BPM), BPM) };
    const b = { ...a, perfect: a.perfect - 1 };
    const c = { ...a, peakAtMs: a.peakAtMs + 10 };
    const d = { ...a, peakCm: a.peakCm - 1 };
    expect([d, c, b, a].sort(compareResults)).toEqual([a, c, b, d]);
  });
});

describe("music", () => {
  it("has whole bars in every phrase and a steady track tempo", () => {
    const song = DASHAIN_PING_SONG;
    for (const n of song.melody) {
      expect(n.at).toBeGreaterThanOrEqual(0);
      expect(n.at + n.len).toBeLessThanOrEqual(song.loopBeats);
      expect(n.len).toBeGreaterThan(0);
    }
    const sorted = [...song.melody].sort((x, y) => x.at - y.at);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i].at).toBeGreaterThanOrEqual(sorted[i - 1].at + sorted[i - 1].len - 1e-9);
    }
    expect(song.drumBar).toHaveLength(8);
    for (const t of TRACKS) expect(t.bpm).toBeGreaterThan(0);
  });

  it("counts in before the run starts", () => {
    const t = getTrack(undefined);
    expect(leadInMs(t)).toBeCloseTo(t.countIn * beatInterval(t.bpm));
    expect(getTrack("dashain-ping").id).toBe("dashain-ping");
    expect(getTrack("nope").id).toBe(TRACKS[0].id);
  });

  it("checks bpm guard, boundary taps, done flag, bestStreak, peakAtMs and unsorted scoreTaps", () => {
    expect(() => new SwingRun(0)).toThrow(/positive/);
    expect(() => new SwingRun(-60)).toThrow(/positive/);

    const run = new SwingRun(BPM);
    expect(run.done).toBe(false);
    // Exact -GOOD_MS and exact repeat timestamp are accepted.
    expect(run.tap(-GOOD_MS)).toMatchObject({ accepted: true, judgement: "good", beat: 0 });
    expect(run.tap(-GOOD_MS)).toMatchObject({ accepted: true, judgement: "offbeat" });
    expect(new SwingRun(BPM).tap(-GOOD_MS - 1).accepted).toBe(false);

    // Beat 1 at STEP: advancing to STEP + GOOD_MS does not skip it yet.
    expect(run.advance(STEP + GOOD_MS)).toEqual([]);
    expect(run.advance(STEP + GOOD_MS + 1)).toEqual(["skipped"]);

    // Streak and bestStreak preserved across a miss.
    run.tap(STEP * 2 + 100);
    run.tap(STEP * 3 + 100);
    expect(run.bestStreak).toBe(2);
    run.tap(STEP * 3.5);
    expect(run.streak).toBe(0);
    expect(run.bestStreak).toBe(2);

    // Exact endMs is accepted; after finish(), done is true and advance/tap stop.
    const r2 = new SwingRun(BPM);
    expect(r2.tap(r2.endMs).accepted).toBe(true);
    r2.finish();
    expect(r2.done).toBe(true);
    expect(r2.tap(r2.endMs).accepted).toBe(false);
    expect(r2.advance(r2.endMs + 5000)).toEqual([]);

    // Peak time stays at the beat that first reached MAX_DEG, and scoreTaps sorts input.
    const beats = beatTimes(BPM);
    const full = scoreTaps([...beats].reverse(), BPM);
    expect(full.perfect).toBe(beats.length);
    expect(full.peakAtMs).toBeLessThan(RUN_MS);
  });
});
