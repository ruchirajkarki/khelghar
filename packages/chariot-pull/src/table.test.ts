import { describe, expect, it } from "vitest";
import type { Action, Cue, PullOptions, RunResult } from "./protocol";
import { ChariotTable, type TableHost } from "./table";

/** A fake clock and host, so a whole run takes no real time. */
function setup(options: Partial<PullOptions> = {}, seed = 1) {
  let now = 1000;
  let timers: { at: number; fn: () => void; id: number }[] = [];
  let nextId = 0;
  const oops: string[] = [];
  const results: RunResult[] = [];
  const host: TableHost = {
    now: () => now,
    later(ms, fn) {
      const id = nextId++;
      timers.push({ at: now + ms, fn, id });
      return () => {
        timers = timers.filter((t) => t.id !== id);
      };
    },
    changed() {},
    oops: (_, text) => oops.push(text),
    finished: (r) => results.push(r),
  };
  const table = new ChariotTable(host, { code: "TEST", options, seed });
  const advanceTo = (t: number) => {
    for (;;) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers[0];
      if (!next || next.at > t) break;
      timers.shift();
      now = next.at;
      next.fn();
    }
    now = Math.max(now, t);
  };
  return {
    table,
    oops,
    results,
    advanceTo,
    get now() {
      return now;
    },
  };
}

/** When beat 0 is, on the fake clock, from the table's own view. */
const beatZero = (s: ReturnType<typeof setup>) => s.now + s.table.viewFor(null).startsInMs!;

/**
 * Play a whole run: `player` picks what you do on each beat from the cue
 * you can see (null = no pull). Returns the result.
 */
function play(
  s: ReturnType<typeof setup>,
  player: (cue: Cue, beat: number) => { action: Action; offset: number } | null,
  maxBeats = 2000,
) {
  const zero = beatZero(s);
  const ms = s.table.beatMs;
  for (let k = 0; k < maxBeats && s.table.phase !== "results"; k++) {
    s.advanceTo(zero + k * ms - 5);
    const view = s.table.viewFor("you");
    const cue = view.run?.cues.find((c) => c.beat === k)?.cue ?? "pull";
    const tap = player(cue, k);
    if (tap) s.table.tap("you", k * ms + tap.offset, tap.action);
    s.advanceTo(zero + k * ms + s.table.timing.resolveDelay + 1);
  }
  return s.table.viewFor("you").run!.result!;
}

const good = (cue: Cue) =>
  cue === "hold" || cue === "steady" ? null : { action: cue as Action, offset: 8 };

describe("a run", () => {
  it("gets a good team all the way to the last stop", () => {
    const s = setup({ route: "short", team: 4 });
    s.table.join("you", "Asha");
    s.table.start("you");
    expect(s.table.phase).toBe("countdown");
    const r = play(s, good);
    expect(r.arrived).toBe(true);
    expect(r.lastStop).toBe("Mangal Bazar");
    expect(r.stars).toBeGreaterThanOrEqual(2);
    expect(s.results).toHaveLength(1);
    const me = s.table.viewFor("you").seats[0]!;
    expect(me.stats.perfect).toBeGreaterThan(20);
  });

  it("asks everyone to hold under low wires, and a pull there is a jolt", () => {
    // Find a seed whose run's route has a wire.
    let s = setup({ route: "short", team: 2 }, 1);
    for (let seed = 1; ; seed++) {
      s = setup({ route: "short", team: 2 }, seed);
      s.table.join("you", "Asha");
      s.table.start("you");
      if (s.table.route.features.some((f) => f.kind === "wire")) break;
    }
    const cues: Cue[] = [];
    play(s, (cue) => {
      cues.push(cue);
      return cue === "steady"
        ? null
        : { action: cue === "hold" ? "pull" : (cue as Action), offset: 0 };
    });
    expect(cues).toContain("hold");
    const me = s.table.viewFor("you").seats[0]!;
    expect(me.stats.jolt).toBeGreaterThan(0);
  });

  it("brings a team of bots home on normal most of the time", () => {
    let arrived = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const s = setup({ route: "festival", team: 6 }, seed);
      s.table.join("you", "Asha");
      s.table.start("you");
      s.table.drop("you"); // a bot pulls a dropped player's spot
      if (play(s, () => null).arrived) arrived++;
    }
    expect(arrived).toBeGreaterThanOrEqual(16);
  });

  it("runs out of time on a tight timer if nobody pulls", () => {
    const s = setup({ route: "short", team: 2, timer: "tight" });
    s.table.join("you", "Asha");
    s.table.start("you");
    const r = play(s, () => null);
    expect(r.arrived).toBe(false);
    expect(r.stars).toBe(0);
    expect(r.steadies).toBeGreaterThan(0);
  });

  it("has no time limit with the relaxed timer", () => {
    const s = setup({ route: "short", timer: "relaxed" });
    s.table.join("you", "Asha");
    s.table.start("you");
    expect(s.table.viewFor("you").run!.limitBeats).toBeNull();
  });
});

describe("pulls", () => {
  it("only counts the first pull on a beat, and nothing from the future", () => {
    const s = setup({ route: "short", team: 2 });
    s.table.join("you", "Asha");
    s.table.start("you");
    const zero = beatZero(s);
    const ms = s.table.beatMs;
    s.advanceTo(zero);
    s.table.tap("you", 5 * ms, "pull"); // beat 5 hasn't happened yet
    s.table.tap("you", 150, "pull"); // poor timing first...
    s.table.tap("you", 0, "pull"); // ...then a perfect one: too late, first counts
    s.advanceTo(zero + s.table.timing.resolveDelay + 1);
    expect(s.table.viewFor("you").seats[0]!.judge).toBe("poor");
    // A pull for a beat that's already judged is ignored.
    s.table.tap("you", 0, "pull");
    s.advanceTo(zero + 5 * ms + s.table.timing.resolveDelay + 1);
    expect(s.table.viewFor("you").seats[0]!.stats.miss).toBe(5);
  });

  it("ignores junk", () => {
    const s = setup({ route: "short", team: 2 });
    s.table.join("you", "Asha");
    s.table.start("you");
    s.advanceTo(beatZero(s));
    s.table.tap("you", Number.NaN, "pull");
    s.table.tap("you", 0, "jump");
    s.table.tap("nobody", 0, "pull");
    s.advanceTo(beatZero(s) + s.table.timing.resolveDelay + 1);
    expect(s.table.viewFor("you").seats[0]!.judge).toBe("miss");
  });
});

describe("the table", () => {
  it("lets only the host change the rules or start", () => {
    const s = setup({ team: 4 });
    s.table.join("a", "Asha");
    s.table.join("b", "Bina");
    s.table.setOptions("b", { route: "full" });
    s.table.start("b");
    expect(s.table.phase).toBe("lobby");
    expect(s.oops.length).toBe(2);
    s.table.setOptions("a", { route: "full", difficulty: "hard", timer: "tight" });
    expect(s.table.options).toMatchObject({ route: "full", difficulty: "hard", timer: "tight" });
    expect(s.table.route.stops.at(-1)!.name).toBe("Jawalakhel");
    s.table.setOptions("a", { team: 99 as never });
    expect(s.table.options.team).toBe(4);
  });

  it("keeps the team at least as big as the people here", () => {
    const s = setup({ team: 4 });
    s.table.join("a", "Asha");
    s.table.join("b", "Bina");
    s.table.join("c", "Chandra");
    s.table.setOptions("a", { team: 2 });
    expect(s.table.options.team).toBe(4);
    s.table.join("d", "Dev");
    expect(() => s.table.join("e", "Eli")).toThrow(/full/);
  });

  it("fills empty spots with bots, and a late friend takes a bot's spot", () => {
    const s = setup({ team: 6 });
    s.table.join("a", "Asha");
    s.table.start(null); // the shared lobby starts it
    const seats = s.table.viewFor("a").seats;
    expect(seats.filter((x) => x?.kind === "bot")).toHaveLength(5);
    s.table.join("b", "Bina");
    expect(s.table.viewFor("b").seats.filter((x) => x?.kind === "human")).toHaveLength(2);
    expect(s.table.viewFor("b").mySeat).not.toBeNull();
    s.table.leave("b");
    expect(s.table.viewFor("a").seats.filter((x) => x?.kind === "bot")).toHaveLength(5);
  });

  it("goes back to the start after a run, without the bots", () => {
    const s = setup({ route: "short", team: 4 });
    s.table.join("you", "Asha");
    s.table.start("you");
    play(s, good);
    s.table.again("you");
    expect(s.table.phase).toBe("lobby");
    expect(s.table.viewFor("you").seats.filter(Boolean)).toHaveLength(1);
    s.table.start("you");
    expect(s.table.round).toBe(2);
  });

  it("passes the host on when the host leaves", () => {
    const s = setup({ team: 4 });
    s.table.join("a", "Asha");
    s.table.join("b", "Bina");
    s.table.leave("a");
    expect(s.table.isHost("b")).toBe(true);
  });
});
