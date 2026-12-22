import { describe, expect, it } from "vitest";
import type { ChatLine } from "./protocol";
import { DEFAULT_RULES } from "./rules";
import { CarromTable, makeTiming, type TableHost } from "./table";

/** A fake clock: timers run when we tell them to. */
function fakeHost() {
  let now = 0;
  let seed = 3;
  const queue: { at: number; fn: () => void; dead: boolean }[] = [];
  const chat: ChatLine[] = [];
  const oops: string[] = [];
  const host: TableHost = {
    now: () => now,
    later: (ms, fn) => {
      const item = { at: now + ms, fn, dead: false };
      queue.push(item);
      return () => (item.dead = true);
    },
    rng: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    changed: () => {},
    chat: (l) => chat.push(l),
    oops: (_id, t) => oops.push(t),
  };
  const runAll = (limit = 5000) => {
    for (let i = 0; i < limit; i++) {
      const live = queue.filter((q) => !q.dead).sort((a, b) => a.at - b.at);
      if (!live.length) return;
      const next = live[0];
      next.dead = true;
      now = Math.max(now, next.at);
      next.fn();
    }
  };
  return { host, chat, oops, runAll };
}

describe("carrom table", () => {
  it("host sets the rules in the lobby; they lock when the match starts", () => {
    const h = fakeHost();
    const t = new CarromTable(h.host, { code: "ABCD", timing: makeTiming(100) });
    t.join("a", "Subash");
    t.join("b", "Asha");
    t.handle("b", "setRules", { rules: { pointsToWin: 25 } });
    expect(h.oops).toContain("Only the host can change the rules.");
    t.handle("a", "setRules", {
      rules: { pointsToWin: 25, foulPenalty: 2, turnSeconds: 999 as never },
    });
    expect(t.viewFor("b").rules).toMatchObject({
      pointsToWin: 25,
      foulPenalty: 2,
      turnSeconds: DEFAULT_RULES.turnSeconds,
    });
    t.handle("a", "start", {});
    t.handle("a", "setRules", { rules: { pointsToWin: 9 } });
    expect(h.oops).toContain("The rules are locked once the match starts.");
    expect(t.rules.pointsToWin).toBe(25);
    t.dispose();
  });

  it("quick play rooms keep the default rules", () => {
    const h = fakeHost();
    const t = new CarromTable(h.host, { code: "QQQQ", quick: true, rules: { pointsToWin: 25 } });
    t.join("a", "A");
    expect(t.rules).toEqual(DEFAULT_RULES);
    t.handle("a", "setRules", { rules: { seats: 4 } });
    expect(t.rules.seats).toBe(2);
  });

  it("can't shrink to 2 seats with 3 people seated", () => {
    const h = fakeHost();
    const t = new CarromTable(h.host, { code: "ABCD", rules: { seats: 4 } });
    t.join("a", "A");
    t.join("b", "B");
    t.join("c", "C");
    t.handle("a", "setRules", { rules: { seats: 2 } });
    expect(t.rules.seats).toBe(4);
  });

  // A whole match of simulated physics: seconds of work, so it needs more than the default 5 s.
  it("a doubles game with bots plays through to the end", { timeout: 30_000 }, () => {
    const h = fakeHost();
    const t = new CarromTable(h.host, {
      code: "ABCD",
      rules: { seats: 4, botLevel: "hard", turnSeconds: 15 },
      timing: makeTiming(50),
    });
    t.join("me", "Subash");
    t.handle("me", "start", {});
    expect(t.viewFor("me").seats.map((s) => s?.kind)).toEqual(["human", "bot", "bot", "bot"]);
    // Subash never shoots: the clock passes the turn and the bots play on.
    h.runAll();
    expect(t.game?.phase).toBe("finished");
    expect(h.chat.some((l) => /ran out of time/.test(l.text))).toBe(true);
    expect(h.chat.some((l) => /Match over/.test(l.text))).toBe(true);
    t.handle("me", "playAgain", {});
    expect(t.viewFor("me").stage).toBe("lobby");
  });

  it("a human shot is checked and played; wrong turn is refused", () => {
    const h = fakeHost();
    const t = new CarromTable(h.host, { code: "ABCD", timing: makeTiming(50) });
    t.join("a", "A");
    t.join("b", "B");
    t.handle("a", "start", {});
    t.handle("b", "shoot", { shot: { t: 0.5, dx: 0, dy: 1, power: 1 } });
    expect(h.oops).toContain("It's not your turn.");
    t.handle("a", "shoot", { shot: { t: 0.5, dx: 0, dy: -1, power: 1 } });
    expect(t.game?.lastShot?.seat).toBe(0);
    expect(t.rollingUntil).not.toBeNull();
    t.dispose();
  });
});
