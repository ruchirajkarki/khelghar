import { describe, expect, it } from "vitest";
import { getTrack, leadInMs } from "./music";
import { cleanName, NAME_MAX, normalizeCode } from "./protocol";
import { DEFAULT_RACE_TIMING, PingRace, type RaceHost, type RaceResult } from "./race";
import { beatTimes, RUN_MS } from "./swing";

/** A fake clock that runs timers in order. */
function makeHost() {
  let now = 1_000_000;
  let seq = 0;
  const timers: { at: number; seq: number; fn: () => void; dead: boolean }[] = [];
  const oops: string[] = [];
  let finished: RaceResult[] | null = null;
  let changes = 0;
  const host: RaceHost = {
    now: () => now,
    later(ms, fn) {
      const t = { at: now + ms, seq: seq++, fn, dead: false };
      timers.push(t);
      return () => (t.dead = true);
    },
    changed: () => changes++,
    oops: (id, text) => oops.push(`${id}: ${text}`),
    finished: (r) => (finished = r),
  };
  const advanceTo = (time: number) => {
    for (;;) {
      timers.sort((a, b) => a.at - b.at || a.seq - b.seq);
      const next = timers.find((t) => !t.dead && t.at <= time);
      if (!next) break;
      next.dead = true;
      now = next.at;
      next.fn();
    }
    now = time;
  };
  return {
    host,
    oops,
    get now() {
      return now;
    },
    advanceTo,
    advanceBy: (ms: number) => advanceTo(now + ms),
    get finished() {
      return finished;
    },
    get changes() {
      return changes;
    },
  };
}

const track = getTrack(undefined);

function startedRace() {
  const h = makeHost();
  const race = new PingRace(h.host, { code: "ABCD" });
  race.join("a", "Subash");
  race.join("b", "Asha");
  race.start("a");
  const startsIn = race.viewFor("a").startsInMs!;
  return { h, race, t0: h.now + startsIn };
}

describe("ping race", () => {
  it("lets only the host start, and counts in before the run", () => {
    const h = makeHost();
    const race = new PingRace(h.host, { code: "ABCD" });
    race.join("a", "Subash");
    race.join("b", "Subash");
    expect(race.viewFor("b").racers.map((r) => r.name)).toEqual(["Subash", "Subash 2"]);
    race.start("b");
    expect(h.oops).toEqual(["b: Only the host can start."]);
    race.start("a");
    const v = race.viewFor("b");
    expect(v.phase).toBe("countdown");
    expect(v.startsInMs).toBeGreaterThanOrEqual(leadInMs(track));
    h.advanceBy(v.startsInMs!);
    expect(race.phase).toBe("running");
  });

  it("scores each racer from their taps and ranks the highest swing first", () => {
    const { h, race, t0 } = startedRace();
    h.advanceTo(t0);
    // Subash taps every beat perfectly, Asha a bit late and misses some.
    const beats = beatTimes(track.bpm);
    for (const [i, b] of beats.entries()) {
      h.advanceTo(t0 + b + 60); // taps reach the server 60 ms later
      race.tap("a", b);
      if (i % 4) race.tap("b", b + 100);
    }
    expect(race.viewFor("a").racers[0].deg).toBeGreaterThan(race.viewFor("a").racers[1].deg);
    h.advanceBy(5000);
    expect(race.phase).toBe("results");
    const results = h.finished!;
    expect(results.map((r) => [r.name, r.place])).toEqual([
      ["Subash", 1],
      ["Asha", 2],
    ]);
    expect(results[0].perfect).toBe(beats.length);
    expect(results[0].peakCm).toBe(1200);
    expect(race.viewFor("b").racers.find((r) => r.isYou)?.place).toBe(2);
  });

  it("refuses taps whose time doesn't fit the server's clock", () => {
    const { h, race, t0 } = startedRace();
    h.advanceTo(t0 + 2000);
    // A tap claiming to be from the future.
    race.tap("a", 5000);
    // A tap far in the past (sent late to fake a perfect beat).
    race.tap("a", 0);
    // Nonsense.
    race.tap("a", "hi" as unknown as number);
    h.advanceTo(t0 + RUN_MS + 5000);
    const a = h.finished!.find((r) => r.id === "a")!;
    expect(a.taps).toBe(0);
    expect(a.perfect).toBe(0);
  });

  it("lets a late joiner watch, and race next time", () => {
    const { h, race, t0 } = startedRace();
    h.advanceTo(t0 + 1000);
    race.join("c", "Late");
    expect(race.viewFor("c").racers.find((r) => r.isYou)?.racing).toBe(false);
    race.tap("c", 1000);
    h.advanceTo(t0 + RUN_MS + 5000);
    expect(h.finished!.map((r) => r.id).sort()).toEqual(["a", "b"]);
    race.start("a");
    expect(race.viewFor("c").racers.find((r) => r.isYou)?.racing).toBe(true);
    expect(race.race).toBe(2);
  });

  it("passes the host on when the host leaves, and keeps a leaver's run until the end", () => {
    const { h, race, t0 } = startedRace();
    h.advanceTo(t0 + 500);
    race.tap("a", 500);
    race.leave("a");
    expect(race.viewFor("b").racers.find((r) => r.id === "b")?.isHost).toBe(true);
    h.advanceTo(t0 + RUN_MS + 5000);
    expect(h.finished!.map((r) => r.id).sort()).toEqual(["a", "b"]);
    race.start("b");
    expect(race.viewFor("b").racers.map((r) => r.id)).toEqual(["b"]);
  });

  it("holds at most 8 players", () => {
    const h = makeHost();
    const race = new PingRace(h.host, { code: "ABCD" });
    for (let i = 0; i < 8; i++) race.join(String(i), `P${i}`);
    expect(() => race.join("x", "X")).toThrow(/full/);
  });

  it("normalizes codes/names, handles drop/reconnect/leave/dispose, ties, and handle() dispatch", () => {
    expect(normalizeCode("ab-12cdz")).toBe("ABCD");
    expect(cleanName("  Asha   Rai  ")).toBe("Asha Rai");
    expect(cleanName("Z".repeat(30))).toHaveLength(NAME_MAX);
    expect(cleanName(null)).toBe("");

    const h = makeHost();
    const race = new PingRace(h.host, { code: "WXYZ" });
    race.join("a", "");
    race.join("b", "   ");
    race.join("c", "Chandra");
    expect(race.size).toBe(3);
    expect(race.bpm).toBe(track.bpm);
    expect(race.viewFor("a").racers.map((r) => r.name)).toEqual([
      "Player 1",
      "Player 2",
      "Chandra",
    ]);
    expect(race.viewFor("a").startsInMs).toBeUndefined();

    // Leaving in lobby deletes the player.
    race.leave("c");
    expect(race.size).toBe(2);

    // Drop and reconnect update connected state.
    race.drop("b");
    expect(race.viewFor("a").racers.find((r) => r.id === "b")?.connected).toBe(false);
    race.reconnect("b");
    expect(race.viewFor("a").racers.find((r) => r.id === "b")?.connected).toBe(true);

    // Start via handle(), ignore duplicate start during countdown, accept countdown tap within slack.
    race.handle("a", "start", {});
    const raceNo = race.race;
    race.start("a");
    expect(race.race).toBe(raceNo);

    const t0 = h.now + race.viewFor("a").startsInMs!;
    h.advanceTo(t0 - 50);
    race.handle("b", "tap", { t: -50 });

    // Seat b hits beats so b finishes 1st ahead of seat a; host a drops mid-race so host passes to b at finish.
    h.advanceTo(t0);
    expect(race.viewFor("a").startsInMs).toBe(0);
    for (const b of beatTimes(track.bpm).slice(1, 10)) {
      h.advanceTo(t0 + b);
      race.tap("b", b);
    }
    // Exact futureSlack and pastSlack bounds count.
    h.advanceTo(t0 + 10_000);
    race.tap("a", 10_000 + DEFAULT_RACE_TIMING.futureSlack);
    h.advanceTo(t0 + 15_000);
    race.tap("a", 15_000 - DEFAULT_RACE_TIMING.pastSlack);

    race.drop("a");
    h.advanceTo(t0 + RUN_MS + 5000);
    expect(race.phase).toBe("results");
    expect(race.viewFor("b").startsInMs).toBeUndefined();
    // Results view and results() sort winner b ahead of a, and b is now host.
    expect(race.viewFor("b").racers.map((r) => r.id)).toEqual(["b", "a"]);
    expect(race.viewFor("b").racers.find((r) => r.id === "b")?.isHost).toBe(true);
    expect(race.viewFor("a").racers.find((r) => r.id === "a")?.misses).toBeGreaterThan(0);

    // Tied race gives both place 1, and dispose stops running race timers.
    const h2 = makeHost();
    const tiedRace = new PingRace(h2.host, { code: "TIED" });
    tiedRace.join("x", "X");
    tiedRace.join("y", "Y");
    tiedRace.start("x");
    h2.advanceBy(RUN_MS + 10_000);
    expect(tiedRace.results().map((r) => r.place)).toEqual([1, 1]);

    tiedRace.start("x");
    tiedRace.dispose();
    h2.advanceBy(RUN_MS + 10_000);
    expect(tiedRace.phase).toBe("countdown");
  });
});
