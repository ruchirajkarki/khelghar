import { describe, expect, it } from "vitest";
import {
  type ChatLine,
  makeTiming,
  RaftTable,
  type RunResult,
  type Snap,
  type TableHost,
  TICK_MS,
} from "./index";

/** A table on a fake clock we drive by hand. */
function setup() {
  let now = 0;
  let loop: (() => void) | null = null;
  const snaps: Snap[] = [];
  const chat: ChatLine[] = [];
  const oops: string[] = [];
  let changes = 0;
  let result: RunResult | null = null;
  const host: TableHost = {
    now: () => now,
    every: (_ms, fn) => {
      loop = fn;
      return () => (loop = null);
    },
    later: () => () => {},
    rng: Math.random,
    changed: () => changes++,
    snap: (s) => snaps.push(s),
    chat: (l) => chat.push(l),
    oops: (_id, t) => oops.push(t),
    finished: (r) => (result = r),
  };
  const table = new RaftTable(host, { code: "ABCD", grade: "II", timing: makeTiming(1) });
  const tick = (n = 1) => {
    for (let i = 0; i < n && loop; i++) {
      now += TICK_MS;
      loop();
    }
  };
  return {
    table,
    snaps,
    chat,
    oops,
    tick,
    changes: () => changes,
    result: () => result,
    running: () => loop !== null,
  };
}

describe("a raft table", () => {
  it("seats people, lets only the host start, and fills empty seats with bots", () => {
    const { table, oops } = setup();
    expect(table.join("a", "Subash")).toBe(0);
    expect(table.join("b", "Asha")).toBe(1);
    table.handle("b", "start", {});
    expect(oops).toContain("Only the host can start the run.");
    table.handle("a", "setGrade", { grade: "IV" });
    table.handle("a", "start", {});
    expect(table.phase).toBe("countdown");
    expect(table.grade).toBe("IV");
    expect(table.seats.map((s) => s?.kind)).toEqual(["human", "human", "bot", "bot"]);
    expect(table.viewFor("b").mySeat).toBe(1);
  });

  it("counts down, then applies a player's stroke on the next tick", () => {
    const { table, snaps, tick } = setup();
    table.join("a", "Subash");
    table.handle("a", "stroke", { dir: 1 });
    table.handle("a", "start", {});
    tick(60);
    expect(table.phase).toBe("running");
    expect(snaps[0].t).toBeLessThan(0);
    // A stroke sent before the start horn is ignored.
    expect(snaps.flatMap((s) => s.events).some((e) => e.kind === "stroke" && e.seat === 0)).toBe(
      false,
    );
    table.handle("a", "stroke", { dir: 1 });
    tick(1);
    expect(snaps.at(-1)!.events).toContainEqual({
      kind: "stroke",
      seat: 0,
      dir: 1,
      synced: expect.any(Boolean),
    });
  });

  it("runs to the beach, gives a result and can go again with the same people", () => {
    const { table, tick, result, running } = setup();
    table.join("a", "Subash");
    table.handle("a", "start", {});
    // A human who never paddles: the bots still bring the raft home.
    for (let i = 0; i < 20 * 400 && running(); i++) tick();
    expect(table.phase).toBe("finished");
    const r = result()!;
    expect(r.seats).toHaveLength(4);
    expect(r.seats[0].strokes).toBe(0);
    expect(r.time).toBeGreaterThan(60);
    table.handle("a", "playAgain", {});
    expect(table.phase).toBe("lobby");
    expect(table.seats.map((s) => s?.kind ?? null)).toEqual(["human", null, null, null]);
  });

  it("lets a bot paddle for someone who dropped, and gives their paddle back", () => {
    const { table, tick, snaps } = setup();
    table.join("a", "Subash");
    table.handle("a", "start", {});
    tick(80);
    table.drop("a");
    tick(60);
    expect(
      snaps
        .slice(-60)
        .flatMap((s) => s.events)
        .some((e) => e.kind === "stroke" && e.seat === 0),
    ).toBe(true);
    table.reconnect("a");
    expect(table.seats[0]!.connected).toBe(true);
  });

  it("lets a friend take over a bot's paddle mid-run", () => {
    const { table, tick } = setup();
    table.join("a", "Subash");
    table.handle("a", "start", {});
    tick(80);
    const seat = table.join("b", "Asha");
    expect(seat).toBeGreaterThan(0);
    expect(table.seats[seat]!.kind).toBe("human");
  });
});
