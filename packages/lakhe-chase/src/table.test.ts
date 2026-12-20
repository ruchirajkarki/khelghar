import { describe, expect, it } from "vitest";
import type { Snapshot } from "./protocol";
import { LakheTable, makeTiming, type TableHost } from "./table";

/** A fake clock: timers run in order as time moves on. */
function fakeHost(seed = 7) {
  let now = 0;
  let s = seed;
  const timers: { at: number; fn: () => void; id: number }[] = [];
  let nextId = 0;
  const snaps: Snapshot[] = [];
  const oops: string[] = [];
  const host: TableHost = {
    now: () => now,
    later: (ms, fn) => {
      const id = nextId++;
      timers.push({ at: now + ms, fn, id });
      return () => {
        const i = timers.findIndex((t) => t.id === id);
        if (i >= 0) timers.splice(i, 1);
      };
    },
    rng: () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 2 ** 32;
    },
    changed: () => {},
    snap: (x) => snaps.push(x),
    chat: () => {},
    oops: (_id, text) => oops.push(text),
  };
  const runUntil = (pred: () => boolean, max = 2_000_000) => {
    while (!pred() && now < max) {
      timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const t = timers.shift();
      if (!t) break;
      now = Math.max(now, t.at);
      t.fn();
    }
  };
  return { host, snaps, oops, runUntil, time: () => now };
}

describe("LakheTable", () => {
  it("a solo table against bots plays to the end, and bots catch kids", () => {
    const f = fakeHost();
    const t = new LakheTable(f.host, {
      code: "SOLO",
      timing: makeTiming(4),
      settings: { rounds: 3, size: 6 },
    });
    t.join("me", "Asha");
    t.handle("me", "start", {});
    expect(t.game!.runners).toHaveLength(6);
    f.runUntil(() => t.game?.phase === "finished");
    expect(t.game!.phase).toBe("finished");
    expect(t.game!.history).toHaveLength(3);
    const catches = t.game!.history.flatMap((h) => h.lines).reduce((a, l) => a + l.catches, 0);
    expect(catches).toBeGreaterThan(0);
    expect(f.snaps.length).toBeGreaterThan(100);
    expect(t.viewFor("me").summary?.standings).toHaveLength(6);
  });

  it("only the host starts or changes the rules; settings are kept in range", () => {
    const f = fakeHost();
    const t = new LakheTable(f.host, { code: "ABCD" });
    t.join("a", "Asha");
    t.join("b", "Bikash");
    t.handle("b", "settings", { map: "bazaar" });
    t.handle("b", "start", {});
    expect(f.oops).toHaveLength(2);
    t.handle("a", "settings", { map: "bazaar", size: 4, roundSecs: 999 as never });
    expect(t.settings).toMatchObject({ map: "bazaar", size: 4, roundSecs: 90 });
    t.handle("a", "start", {});
    expect(t.game!.runners).toHaveLength(4);
  });

  it("a person who leaves mid-game is replaced by a bot; a newcomer takes a bot's place", () => {
    const f = fakeHost();
    const t = new LakheTable(f.host, { code: "ABCD", timing: makeTiming(4) });
    t.join("a", "Asha");
    t.join("b", "Bikash");
    t.handle("a", "start", {});
    t.leave("a");
    expect(t.seats[0]!.kind).toBe("bot");
    expect(t.hostSeat).toBe(1);
    const seat = t.join("c", "Chandra");
    expect(t.seats[seat]!.name).toBe("Chandra");
    expect(t.game!.runners.find((r) => r.id === String(seat))!.isBot).toBe(false);
  });

  it("play again goes back to the lobby without the bots", () => {
    const f = fakeHost();
    const t = new LakheTable(f.host, {
      code: "ABCD",
      timing: makeTiming(4),
      settings: { rounds: 1, size: 4 },
    });
    t.join("a", "Asha");
    t.handle("a", "start", {});
    f.runUntil(() => t.game?.phase === "finished");
    t.handle("a", "playAgain", {});
    expect(t.game).toBeNull();
    expect(t.seats.filter(Boolean)).toHaveLength(1);
  });
});
