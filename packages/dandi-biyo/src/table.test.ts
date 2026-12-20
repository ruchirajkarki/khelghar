import { describe, expect, it } from "vitest";
import { METER_PERIOD, msForAccuracy } from "./rules";
import { DandiTable, makeTiming, type TableHost } from "./table";

/** A fake clock: timers run when time moves on. */
function fakeHost(seed = 1) {
  let now = 1_000_000;
  let s = seed;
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
    rng: () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 2 ** 32;
    },
    changed: () => {},
    oops: (_id, text) => oops.push(text),
    finished: () => finished++,
  };
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = timers.filter((t) => !t.dead && t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      next.dead = true;
      now = Math.max(now, next.at);
      next.fn();
    }
    now = end;
  };
  return { host, advance, oops, finishedCount: () => finished };
}

const perfect = (kind: keyof typeof METER_PERIOD) => msForAccuracy(1, METER_PERIOD[kind]);

describe("solo distance practice", () => {
  it("plays out alone with no fielders and records the best distance", () => {
    const f = fakeHost();
    const t = new DandiTable(f.host, {
      code: "SOLO",
      timing: makeTiming(1, { solo: true }),
      options: { innings: 1 },
    });
    t.join("me", "Asha");
    t.handle("me", "start", {});
    expect(t.viewFor("me").game?.phase).toBe("launch");
    // No time limit when alone.
    expect(t.viewFor("me").game?.msLeft).toBeNull();
    t.handle("me", "launch", { lane: "centre", ms: perfect("launch") });
    // No fielders: straight to the strike.
    expect(t.viewFor("me").game?.phase).toBe("strike");
    f.advance(2000);
    t.handle("me", "strike", {
      lane: "centre",
      pop: perfect("pop"),
      hits: [perfect("hit1"), perfect("hit2"), perfect("hit3")],
    });
    const v = t.viewFor("me");
    expect(v.game?.phase).toBe("result");
    const strike = v.game!.events.find((e) => e.kind === "strike");
    expect(strike && strike.kind === "strike" && strike.hits).toEqual([
      "perfect",
      "perfect",
      "perfect",
    ]);
    const me = v.players[0]!;
    expect(me.best).toBeGreaterThan(30);
    expect(me.total).toBe(Math.round(me.best) * 3);
    f.advance(10_000);
    expect(t.viewFor("me").game?.phase).toBe("finished");
    expect(f.finishedCount()).toBe(1);
  });

  it("a fumbled pop scores only where the biyo lies", () => {
    const f = fakeHost();
    const t = new DandiTable(f.host, {
      code: "SOLO",
      timing: makeTiming(1, { solo: true }),
      options: { innings: 1 },
    });
    t.join("me", "Asha");
    t.handle("me", "start", {});
    t.handle("me", "launch", { lane: "left", ms: perfect("launch") });
    f.advance(2000);
    t.handle("me", "strike", { lane: "left", pop: 0, hits: [perfect("hit1")] });
    const ev = t.viewFor("me").game!.events;
    const strike = ev.find((e) => e.kind === "strike")!;
    expect(strike.kind === "strike" && strike.hits).toEqual([]);
    const score = ev.find((e) => e.kind === "score")!;
    expect(score.kind === "score" && score.points).toBe(Math.round(score.dist));
  });

  it("refuses tap times from the future", () => {
    const f = fakeHost();
    const t = new DandiTable(f.host, {
      code: "SOLO",
      timing: makeTiming(1, { solo: true }),
      options: { innings: 1 },
    });
    t.join("me", "Asha");
    t.handle("me", "start", {});
    // 60 seconds into a meter that opened just now: impossible, counts as no tap.
    t.handle("me", "launch", { lane: "centre", ms: 60_000 + perfect("launch") });
    const launch = t.viewFor("me").game!.events[0]!;
    expect(launch.kind === "launch" && launch.quality).toBe("miss");
  });
});

describe("with bots", () => {
  it("bots bat, field and throw, and the game finishes on its own", () => {
    const f = fakeHost(7);
    const t = new DandiTable(f.host, {
      code: "ABCD",
      timing: makeTiming(10),
      options: { innings: 3 },
    });
    t.join("p1", "Asha");
    t.startWithBots();
    expect(t.viewFor("p1").players).toHaveLength(4);
    // Nobody touches anything: the person times out each turn, bots play.
    f.advance(10 * 60_000);
    const v = t.viewFor("p1");
    expect(v.game?.phase).toBe("finished");
    expect(v.game!.winners.length).toBeGreaterThan(0);
    for (const p of v.players) expect(p.innings.every((x) => x !== null)).toBe(true);
    expect(f.finishedCount()).toBe(1);
  });

  it("hides fielders from the striker while they choose a shot", () => {
    const f = fakeHost(3);
    const t = new DandiTable(f.host, { code: "ABCD", timing: makeTiming(1) });
    t.join("p1", "Asha");
    t.join("p2", "Bikash");
    t.handle("p1", "start", {});
    t.handle("p2", "field", { zone: "left-far" });
    expect(t.viewFor("p1").game!.fielders[0]!.zone).toBeNull();
    expect(t.viewFor("p1").game!.fielders[0]!.ready).toBe(true);
    expect(t.viewFor("p2").game!.fielders[0]!.zone).toBe("left-far");
  });

  it("a fielder in the right spot can catch the flick", () => {
    let caught = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const f = fakeHost(seed);
      const t = new DandiTable(f.host, {
        code: "ABCD",
        timing: makeTiming(1),
        options: { innings: 1 },
      });
      t.join("p1", "Asha");
      t.join("p2", "Bikash");
      t.handle("p1", "start", {});
      // A fair flick lands mid-field; the fielder waits there.
      t.handle("p2", "field", { zone: "centre-mid" });
      t.handle("p1", "launch", { lane: "centre", ms: msForAccuracy(0.75, METER_PERIOD.launch) });
      const e = t.viewFor("p1").game!.events[0]!;
      if (e.kind === "launch" && e.caughtBy === 1) caught++;
    }
    expect(caught).toBeGreaterThan(0);
  });

  it("no catches when the host turns catching off", () => {
    for (let seed = 1; seed <= 30; seed++) {
      const f = fakeHost(seed);
      const t = new DandiTable(f.host, {
        code: "ABCD",
        timing: makeTiming(1),
        options: { catchOut: false, innings: 1 },
      });
      t.join("p1", "Asha");
      t.join("p2", "Bikash");
      t.handle("p1", "start", {});
      t.handle("p2", "field", { zone: "centre-near" });
      t.handle("p1", "launch", { lane: "centre", ms: 0 });
      const e = t.viewFor("p1").game!.events[0]!;
      expect(e.kind === "launch" && e.caughtBy).toBeNull();
    }
  });

  it("a perfect throw back with no guard puts the striker out", () => {
    const f = fakeHost(5);
    const t = new DandiTable(f.host, {
      code: "ABCD",
      timing: makeTiming(1),
      options: { catchOut: false, innings: 1 },
    });
    t.join("p1", "Asha");
    t.join("p2", "Bikash");
    t.handle("p1", "start", {});
    t.handle("p2", "field", { zone: "right-far" });
    t.handle("p1", "launch", { lane: "left", ms: perfect("launch") });
    expect(t.viewFor("p1").game!.phase).toBe("throw");
    expect(t.viewFor("p1").game!.thrower).toBe(1);
    f.advance(2000);
    t.handle("p1", "guard", { ms: 0 });
    t.handle("p2", "throw", { ms: perfect("throw") });
    const v = t.viewFor("p1");
    const thr = v.game!.events.find((e) => e.kind === "throw")!;
    expect(thr.kind === "throw" && thr.out).toBe(true);
    expect(v.game!.phase).toBe("result");
    expect(v.players[0]!.innings[0]).toBe(0);
  });

  it("hard rule: thrown out at the dulo loses every point", () => {
    const f = fakeHost(5);
    const t = new DandiTable(f.host, {
      code: "ABCD",
      timing: makeTiming(1),
      options: { catchOut: false, innings: 3, holeOutLosesAll: true },
    });
    t.join("p1", "Asha");
    t.join("p2", "Bikash");
    t.handle("p1", "start", {});
    // Turn 1: Asha scores.
    t.handle("p2", "field", { zone: "right-far" });
    t.handle("p1", "launch", { lane: "left", ms: perfect("launch") });
    f.advance(2000);
    t.handle("p1", "guard", { ms: perfect("guard") });
    t.handle("p2", "throw", { ms: 0 });
    f.advance(2000);
    t.handle("p1", "strike", { lane: "left", pop: perfect("pop"), hits: [perfect("hit1")] });
    expect(t.viewFor("p1").players[0]!.total).toBeGreaterThan(0);
    // Bikash bats and times out.
    for (
      let i = 0;
      i < 200 && !(t.viewFor("p1").game!.striker === 0 && t.viewFor("p1").game!.phase === "launch");
      i++
    )
      f.advance(1000);
    expect(t.viewFor("p1").game!.striker).toBe(0);
    // Turn 2: Asha is thrown out at the dulo.
    t.handle("p2", "field", { zone: "right-far" });
    t.handle("p1", "launch", { lane: "left", ms: perfect("launch") });
    f.advance(2000);
    t.handle("p1", "guard", { ms: 0 });
    t.handle("p2", "throw", { ms: perfect("throw") });
    expect(t.viewFor("p1").players[0]!.total).toBe(0);
  });

  it("only the host changes rules, and not mid-game", () => {
    const f = fakeHost();
    const t = new DandiTable(f.host, { code: "ABCD", timing: makeTiming(1) });
    t.join("p1", "Asha");
    t.join("p2", "Bikash");
    t.handle("p2", "setOptions", { innings: 5 });
    expect(t.options.innings).toBe(3);
    t.handle("p1", "setOptions", { innings: 5, scoring: "distance" });
    expect(t.options).toMatchObject({ innings: 5, scoring: "distance" });
    t.handle("p1", "addBot", {});
    expect(t.viewFor("p1").players).toHaveLength(3);
    t.handle("p1", "removeBot", {});
    expect(t.viewFor("p1").players).toHaveLength(2);
    t.handle("p1", "start", {});
    t.handle("p1", "setOptions", { innings: 1 });
    expect(t.options.innings).toBe(5);
  });

  it("someone who leaves mid-game is played by a bot", () => {
    const f = fakeHost(9);
    const t = new DandiTable(f.host, {
      code: "ABCD",
      timing: makeTiming(10),
      options: { innings: 1 },
    });
    t.join("p1", "Asha");
    t.join("p2", "Bikash");
    t.handle("p1", "start", {});
    t.leave("p1");
    expect(t.viewFor("p2").hostSeat).toBe(1);
    expect(t.viewFor("p2").players[0]!.kind).toBe("bot");
    f.advance(5 * 60_000);
    expect(t.viewFor("p2").game?.phase).toBe("finished");
  });
});
