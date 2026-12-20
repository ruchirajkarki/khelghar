import { describe, expect, it } from "vitest";
import { END_GRACE_MS, LEAD_IN_MS } from "./protocol";
import { buildChart, getSong, songLength } from "./songs";
import { DanceOffTable, type TableHost } from "./table";

/** A fake host with a clock we move by hand. */
function fakeHost() {
  let now = 1_000_000;
  const timers: { at: number; fn: () => void; dead: boolean }[] = [];
  const oops: string[] = [];
  let finished = 0;
  const host: TableHost = {
    now: () => now,
    later: (ms, fn) => {
      const t = { at: now + ms, fn, dead: false };
      timers.push(t);
      return () => (t.dead = true);
    },
    rng: (() => {
      let s = 3;
      return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
    })(),
    changed: () => {},
    oops: (_id, text) => oops.push(text),
    finished: () => finished++,
  };
  const runUntil = (t: number) => {
    for (;;) {
      const next = timers.filter((x) => !x.dead && x.at <= t).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      next.dead = true;
      now = next.at;
      next.fn();
    }
    now = t;
  };
  return {
    host,
    oops,
    runUntil,
    get now() {
      return now;
    },
    get finished() {
      return finished;
    },
  };
}

describe("dance-off table", () => {
  it("two people dance; the better dancer wins", () => {
    const h = fakeHost();
    const t = new DanceOffTable(h.host, { code: "ABCD", song: "indra-jatra", difficulty: "easy" });
    expect(t.join("a", "Asha")).toBe(0);
    expect(t.join("b", "Bikash")).toBe(1);
    t.handle("b", "start", {});
    expect(h.oops).toHaveLength(1);
    t.handle("a", "start", {});
    expect(t.stage).toBe("playing");
    const startAt = t.startAt!;
    expect(startAt - h.now).toBe(LEAD_IN_MS);

    const chart = buildChart(getSong("indra-jatra"), "easy");
    // Asha taps every note on the beat; Bikash only every other one.
    let sentA = 0;
    let sentB = 0;
    for (let ms = 0; ms <= songLength(getSong("indra-jatra")); ms += 150) {
      h.runUntil(startAt + ms);
      const dueA = chart.filter((n, i) => i >= sentA && n.time <= ms);
      if (dueA.length)
        t.handle("a", "taps", { taps: dueA.map((n) => ({ lane: n.lane, t: n.time })) });
      sentA += dueA.length;
      const dueB = chart.filter((n, i) => i >= sentB && n.time <= ms);
      const keep = dueB.filter((n) => n.id % 2 === 0);
      if (keep.length)
        t.handle("b", "taps", { taps: keep.map((n) => ({ lane: n.lane, t: n.time + 20 })) });
      sentB += dueB.length;
    }
    h.runUntil(startAt + songLength(getSong("indra-jatra")) + END_GRACE_MS + 300);
    expect(t.stage).toBe("results");
    expect(t.winner).toBe(0);
    expect(t.results![0].grade).toBe("S");
    expect(t.results![1].counts.miss).toBeGreaterThan(0);
    expect(h.finished).toBe(1);
    const view = t.viewFor("b");
    expect(view.mySeat).toBe(1);
    expect(view.seats[1]?.isYou).toBe(true);
    expect(view.seats[0]?.live?.score).toBe(t.results![0].score);
  });

  it("taps from the future are ignored", () => {
    const h = fakeHost();
    const t = new DanceOffTable(h.host, { code: "ABCD", song: "indra-jatra" });
    t.join("a", "Asha");
    t.handle("a", "start", {});
    h.runUntil(t.startAt! + 500);
    const chart = buildChart(getSong("indra-jatra"), "normal");
    const later = chart.filter((n) => n.time > 5000).slice(0, 5);
    t.handle("a", "taps", { taps: later.map((n) => ({ lane: n.lane, t: n.time })) });
    expect(t.viewFor("a").seats[0]?.live?.score).toBe(0);
  });

  it("a bot fills the empty seat and actually dances", () => {
    const h = fakeHost();
    const t = new DanceOffTable(h.host, {
      code: "ABCD",
      song: "lakhey-chase",
      difficulty: "normal",
    });
    t.join("a", "Asha");
    t.handle("a", "start", {});
    expect(t.seats[1]?.kind).toBe("bot");
    h.runUntil(t.startAt! + songLength(getSong("lakhey-chase")) + END_GRACE_MS + 300);
    expect(t.stage).toBe("results");
    expect(t.winner).toBe(1);
    expect(t.results![1].score).toBeGreaterThan(0);
    expect(t.results![0].score).toBe(0);
  });

  it("play again goes back to the lobby without the bot", () => {
    const h = fakeHost();
    const t = new DanceOffTable(h.host, { code: "ABCD" });
    t.join("a", "Asha");
    t.handle("a", "start", {});
    h.runUntil(t.startAt! + songLength(getSong(t.song)) + END_GRACE_MS + 300);
    t.handle("a", "playAgain", {});
    expect(t.stage).toBe("lobby");
    expect(t.seats[1]).toBeNull();
    expect(t.join("b", "Bikash")).toBe(1);
  });

  it("only the host picks the song, and not mid-song", () => {
    const h = fakeHost();
    const t = new DanceOffTable(h.host, { code: "ABCD" });
    t.join("a", "Asha");
    t.join("b", "Bikash");
    t.handle("b", "setSong", { song: "lakhey-chase", difficulty: "easy" });
    expect(t.song).toBe("indra-jatra");
    t.handle("a", "setSong", { song: "lakhey-chase", difficulty: "easy" });
    expect(t.song).toBe("lakhey-chase");
    expect(t.difficulty).toBe("easy");
    expect(() => t.join("c", "Chandra")).toThrow();
  });
});
