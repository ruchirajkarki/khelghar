import { describe, expect, it } from "vitest";
import {
  type GameSummary,
  LukamariTable,
  makeTiming,
  type TableHost,
  type TableView,
} from "./index";

/** A fake clock: timers run when the test moves time on. */
function fakeHost(seed = 1) {
  let now = 1_000_000;
  let s = seed;
  const timers: { at: number; fn: () => void; id: number }[] = [];
  let nextId = 0;
  const views: TableView[] = [];
  let summary: GameSummary | null = null;
  let table: LukamariTable;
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
    changed: () => views.push(table.viewFor("me")),
    chat: () => {},
    oops: () => {},
    finished: (sum) => {
      summary = sum;
    },
  };
  return {
    host,
    set table(t: LukamariTable) {
      table = t;
    },
    views,
    get summary() {
      return summary;
    },
    advance(ms: number) {
      const until = now + ms;
      for (;;) {
        timers.sort((a, b) => a.at - b.at);
        const t = timers[0];
        if (!t || t.at > until) break;
        timers.shift();
        now = t.at;
        t.fn();
      }
      now = until;
    },
  };
}

describe("a solo table against bots", () => {
  it("plays a whole game to the end, and the seeker's view never names hiders", () => {
    const f = fakeHost(4);
    const t = new LukamariTable(f.host, { code: "SOLO", timing: makeTiming(10) });
    f.table = t;
    t.join("me", "Asha");
    t.handle("me", "start", {});
    expect(t.game?.phase).toBe("hiding");
    for (let i = 0; i < 400 && t.game?.phase !== "finished"; i++) {
      const v = t.viewFor("me");
      const g = v.game!;
      // When I hide, hide somewhere free; when I seek, the bots' moves are hidden from me.
      if (g.role === "hider" && g.phase === "hiding" && g.me?.spot === null) {
        const taken = new Set(g.props.map((p) => p.spot));
        const spot = [...Array(41).keys()].find((n) => !taken.has(n) && n >= 28)!;
        t.handle("me", "hide", { spot, kind: "pigeon" });
      }
      if (g.role === "seeker" && g.phase === "seeking") {
        expect(JSON.stringify(g.props)).not.toMatch(/who/);
        const tried = new Set(g.misses);
        const p = g.props.find((x) => !tried.has(x.spot));
        if (p) t.handle("me", "guess", { spot: p.spot });
      }
      f.advance(500);
    }
    expect(t.game?.phase).toBe("finished");
    expect(f.summary?.rounds).toBe(4);
    // Every round had me as seeker once.
    expect(t.game?.history.map((h) => h.seekerId).sort()).toEqual(["0", "1", "2", "3"]);
  });

  it("starts seeking early when only bots are hiding", () => {
    const f = fakeHost(7);
    const t = new LukamariTable(f.host, { code: "SOLO", timing: makeTiming(1) });
    f.table = t;
    t.join("me", "Asha");
    t.handle("me", "start", {});
    // Let rounds pass until I'm the seeker and the bots are hiding.
    for (let i = 0; i < 1500; i++) {
      const g = t.viewFor("me").game!;
      if (g.role === "seeker" && g.phase === "hiding") break;
      f.advance(1000);
    }
    const g = t.viewFor("me").game!;
    expect(g.role).toBe("seeker");
    expect(g.phase).toBe("hiding");
    const startedAt = f.host.now();
    f.advance(12_000);
    expect(t.game?.phase).toBe("seeking");
    expect(t.game!.seekStartedAt! - startedAt).toBeLessThan(12_000);
  });
});
