import { describe, expect, it } from "vitest";
import { botTaps } from "./bots";
import {
  accuracy,
  advance,
  createRun,
  crowdMood,
  danceOffWinner,
  EARLY_MISS,
  finish,
  grade,
  judge,
  LEAP_EVERY,
  maxScore,
  multiplier,
  summarize,
  tap,
  WINDOWS,
} from "./rules";
import { buildChart, getSong, type Note, SONGS, songEvents, songLength, stepMs } from "./songs";

const notes = (...spec: [number, "drum" | "cymbal"][]): Note[] =>
  spec.map(([time, lane], id) => ({ id, time, lane, pair: null }));

describe("songs", () => {
  it("every pattern line is 16 steps and uses only its own letters", () => {
    for (const song of SONGS) {
      for (const [key, p] of Object.entries(song.patterns)) {
        expect(p.dhime, `${song.id}.${key}`).toMatch(/^[Dd.]{16}$/);
        expect(p.bhusya, `${song.id}.${key}`).toMatch(/^[Bb.]{16}$/);
        expect(p.taa, `${song.id}.${key}`).toMatch(/^[t.]{16}$/);
        if (p.horn) expect(p.horn).toMatch(/^[H.]{16}$/);
      }
      for (const [key] of song.plan) expect(song.patterns[key], key).toBeDefined();
    }
  });

  it("songs last about a minute", () => {
    for (const song of SONGS) {
      const len = songLength(song);
      expect(len).toBeGreaterThan(40_000);
      expect(len).toBeLessThan(90_000);
    }
  });

  it("the chart only has notes the music actually plays", () => {
    for (const song of SONGS) {
      const sounds = songEvents(song);
      for (const n of buildChart(song, "normal")) {
        const want = n.lane === "drum" ? "dhimeBass" : "bhusyaOpen";
        expect(sounds.some((e) => Math.abs(e.time - n.time) < 1 && e.sound === want)).toBe(true);
      }
    }
  });

  it("easy has fewer notes, all on the beat for drums, and spaced out", () => {
    for (const song of SONGS) {
      const easy = buildChart(song, "easy");
      const normal = buildChart(song, "normal");
      expect(easy.length).toBeLessThan(normal.length);
      const beat = stepMs(song) * 4;
      for (const n of easy.filter((n) => n.lane === "drum")) {
        expect(Math.abs(n.time / beat - Math.round(n.time / beat))).toBeLessThan(0.01);
      }
      for (const chart of [easy, normal]) {
        for (const lane of ["drum", "cymbal"] as const) {
          const times = chart.filter((n) => n.lane === lane).map((n) => n.time);
          for (let i = 1; i < times.length; i++)
            expect(times[i] - times[i - 1]).toBeGreaterThanOrEqual(139);
        }
      }
    }
  });

  it("doubles point at each other", () => {
    const chart = buildChart(getSong("lakhey-chase"), "normal");
    const doubles = chart.filter((n) => n.pair !== null);
    expect(doubles.length).toBeGreaterThan(4);
    for (const n of doubles) {
      const other = chart[n.pair!];
      expect(other.pair).toBe(n.id);
      expect(other.time).toBe(n.time);
      expect(other.lane).not.toBe(n.lane);
    }
  });
});

describe("judging taps", () => {
  it("judges by distance from the beat", () => {
    expect(judge(0)).toBe("perfect");
    expect(judge(-WINDOWS.perfect)).toBe("perfect");
    expect(judge(WINDOWS.perfect + 1)).toBe("good");
    expect(judge(-WINDOWS.good)).toBe("good");
    expect(judge(WINDOWS.ok)).toBe("ok");
    expect(judge(WINDOWS.ok + 1)).toBe("miss");
  });

  it("a tap hits the next note in its own lane only", () => {
    const run = createRun(notes([1000, "drum"], [1000, "cymbal"]));
    expect(tap(run, "drum", 1010).hit?.judgment).toBe("perfect");
    expect(run.results).toEqual(["perfect", null]);
    expect(tap(run, "cymbal", 1070).hit?.judgment).toBe("good");
  });

  it("taps far from any note do nothing", () => {
    const run = createRun(notes([1000, "drum"]));
    expect(tap(run, "drum", 200).hit).toBeNull();
    expect(run.results[0]).toBeNull();
  });

  it("mashing just before a note costs it", () => {
    const run = createRun(notes([1000, "drum"]));
    const r = tap(run, "drum", 1000 - EARLY_MISS + 10);
    expect(r.hit?.judgment).toBe("miss");
    expect(run.combo).toBe(0);
  });

  it("notes that go by untapped are missed, and break the combo", () => {
    const run = createRun(notes([1000, "drum"], [1500, "drum"], [2000, "drum"]));
    tap(run, "drum", 1000);
    expect(run.combo).toBe(1);
    const missed = advance(run, 1500 + WINDOWS.ok + 1);
    expect(missed.map((e) => e.judgment)).toEqual(["miss"]);
    expect(run.combo).toBe(0);
    expect(tap(run, "drum", 2000).hit?.judgment).toBe("perfect");
  });

  it("a late tap first settles the notes it skipped", () => {
    const run = createRun(notes([1000, "drum"], [1400, "drum"]));
    const r = tap(run, "drum", 1420);
    expect(r.missed.map((e) => e.noteId)).toEqual([0]);
    expect(r.hit?.noteId).toBe(1);
  });

  it("finish misses what is left and stops the run", () => {
    const run = createRun(notes([1000, "drum"], [2000, "cymbal"]));
    tap(run, "drum", 1000);
    expect(finish(run).length).toBe(1);
    expect(tap(run, "cymbal", 2000).hit).toBeNull();
    expect(run.counts).toEqual({ perfect: 1, good: 0, ok: 0, miss: 1 });
  });
});

describe("score, crowd and moves", () => {
  it("the combo multiplier grows every 10 and stops at x3", () => {
    expect(multiplier(0)).toBe(1);
    expect(multiplier(9)).toBe(1);
    expect(multiplier(10)).toBe(1.5);
    expect(multiplier(40)).toBe(3);
    expect(multiplier(400)).toBe(3);
  });

  it("a perfect run scores the maximum and an S", () => {
    const chart = buildChart(getSong("indra-jatra"), "normal");
    const run = createRun(chart);
    for (const n of chart) tap(run, n.lane, n.time);
    finish(run);
    expect(run.score).toBe(maxScore(chart));
    expect(grade(run)).toBe("S");
    expect(accuracy(run)).toBe(100);
    expect(run.maxCombo).toBe(chart.length);
    expect(crowdMood(run.crowd)).toBe("wild");
  });

  it("doing nothing scores nothing, the crowd goes quiet", () => {
    const chart = buildChart(getSong("indra-jatra"), "easy");
    const run = createRun(chart);
    finish(run);
    expect(run.score).toBe(0);
    expect(grade(run)).toBe("D");
    expect(crowdMood(run.crowd)).toBe("quiet");
  });

  it("drum hits step left and right, cymbals toss the mask, doubles spin, misses stumble", () => {
    const run = createRun([
      { id: 0, time: 1000, lane: "drum", pair: null },
      { id: 1, time: 1500, lane: "drum", pair: null },
      { id: 2, time: 2000, lane: "cymbal", pair: null },
      { id: 3, time: 2500, lane: "drum", pair: 4 },
      { id: 4, time: 2500, lane: "cymbal", pair: 3 },
      { id: 5, time: 3000, lane: "drum", pair: null },
    ]);
    expect(tap(run, "drum", 1000).hit?.move).toBe("stepLeft");
    expect(tap(run, "drum", 1500).hit?.move).toBe("stepRight");
    expect(tap(run, "cymbal", 2000).hit?.move).toBe("maskToss");
    expect(tap(run, "drum", 2500).hit?.move).toBe("stepLeft");
    expect(tap(run, "cymbal", 2505).hit?.move).toBe("spin");
    expect(tap(run, "drum", 2800).hit?.move).toBe("stumble");
  });

  it("every 16 in a row makes the dancer leap", () => {
    const chart = notes(
      ...Array.from({ length: LEAP_EVERY }, (_, i) => [1000 + i * 400, "drum"] as [number, "drum"]),
    );
    const run = createRun(chart);
    const moves = chart.map((n) => tap(run, "drum", n.time).hit!.move);
    expect(moves[LEAP_EVERY - 1]).toBe("leap");
    expect(moves.slice(0, -1)).not.toContain("leap");
  });

  it("dance-off: higher score wins, then longer combo, else a draw", () => {
    const base = {
      accuracy: 90,
      grade: "A" as const,
      counts: { perfect: 0, good: 0, ok: 0, miss: 0 },
      crowd: 50,
    };
    expect(
      danceOffWinner({ ...base, score: 10, maxCombo: 1 }, { ...base, score: 9, maxCombo: 50 }),
    ).toBe(0);
    expect(
      danceOffWinner({ ...base, score: 10, maxCombo: 1 }, { ...base, score: 10, maxCombo: 5 }),
    ).toBe(1);
    expect(
      danceOffWinner({ ...base, score: 10, maxCombo: 5 }, { ...base, score: 10, maxCombo: 5 }),
    ).toBeNull();
  });
});

describe("bots", () => {
  const seeded = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };

  it("sharper bots score more, and none is perfect", () => {
    const chart = buildChart(getSong("lakhey-chase"), "normal");
    const scoreFor = (level: "relaxed" | "steady" | "sharp") => {
      const run = createRun(chart);
      for (const t of botTaps(chart, level, seeded(7))) tap(run, t.lane, t.time);
      finish(run);
      return summarize(run);
    };
    const relaxed = scoreFor("relaxed");
    const steady = scoreFor("steady");
    const sharp = scoreFor("sharp");
    expect(relaxed.score).toBeLessThan(steady.score);
    expect(steady.score).toBeLessThan(sharp.score);
    expect(sharp.score).toBeLessThan(maxScore(chart));
    expect(relaxed.accuracy).toBeGreaterThan(40);
  });
});
