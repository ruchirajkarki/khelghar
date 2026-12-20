import { describe, expect, it } from "vitest";
import type { ChatLine } from "./protocol";
import { makeWeather, type Weather } from "./rules";
import { EverestTable, makeTiming, type TableHost } from "./table";

/** A fake clock: timers run when we advance time. */
function fakeHost(weather?: Weather[]) {
  let now = 0;
  let seed = 3;
  const timers: { at: number; fn: () => void; dead: boolean }[] = [];
  const chat: ChatLine[] = [];
  const oops: string[] = [];
  const finished: unknown[] = [];
  const rng = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const host: TableHost = {
    now: () => now,
    later(ms, fn) {
      const t = { at: now + ms, fn, dead: false };
      timers.push(t);
      return () => (t.dead = true);
    },
    rng,
    weather: (n) => weather ?? makeWeather(n, rng),
    changed() {},
    chat: (l) => chat.push(l),
    oops: (_id, text) => oops.push(text),
    finished: (r) => finished.push(r),
  };
  const advance = (ms: number) => {
    const end = now + ms;
    for (;;) {
      const next = timers.filter((t) => !t.dead && t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      next.dead = true;
      now = next.at;
      next.fn();
    }
    now = end;
  };
  return { host, advance, chat, oops, finished };
}

describe("an Everest table", () => {
  it("lets people pick roles in the lobby", () => {
    const { host, oops } = fakeHost();
    const t = new EverestTable(host, { code: "ABCD" });
    expect(t.join("a", "Asha", "guide")).toBe(3);
    expect(t.join("b", "Bikash", "guide")).toBe(0);
    t.handle("b", "takeRole", { role: "guide" });
    expect(oops.at(-1)).toMatch(/Asha is the guide/);
    t.handle("b", "takeRole", { role: "medic" });
    expect(t.viewFor("b").mySeat).toBe(2);
  });

  it("fills empty roles with bots and plays a solo climb to the end", () => {
    const { host, advance, finished } = fakeHost();
    const t = new EverestTable(host, { code: "SOLO", timing: makeTiming(1, { solo: true }) });
    t.join("me", "Subash", "rope");
    t.handle("me", "start", {});
    const v = t.viewFor("me");
    expect(v.stage).toBe("playing");
    expect(v.seats.every((s) => s !== null)).toBe(true);
    expect(v.seats.filter((s) => s!.kind === "bot")).toHaveLength(3);
    expect(v.game!.forecast).toBeNull(); // not the guide

    for (
      let day = 0;
      day < 40 && t.game && t.game.phase !== "won" && t.game.phase !== "lost";
      day++
    ) {
      advance(2_000); // bots choose
      const g = t.game!;
      if (g.phase === "planning" && g.climbers[1].turnedBack === null) {
        t.handle("me", "choose", { plan: g.position % 2 === 0 ? "camp" : "push", action: null });
        t.handle("me", "choose", { plan: "push", action: null });
        t.handle("me", "ready", { ready: true });
      }
      advance(2_000);
      if (t.game!.phase === "report") t.handle("me", "continue", {});
    }
    expect(["won", "lost"]).toContain(t.game!.phase);
    expect(finished).toHaveLength(1);
    t.handle("me", "playAgain", {});
    expect(t.viewFor("me").stage).toBe("lobby");
    expect(t.seats.filter(Boolean)).toHaveLength(1);
  });

  it("closes planning on time online and rests anyone who didn't choose", () => {
    const { host, advance } = fakeHost(Array(18).fill("clear"));
    const t = new EverestTable(host, { code: "TIME", timing: makeTiming(1) });
    t.join("a", "Asha");
    t.join("b", "Bikash");
    t.handle("a", "start", {});
    t.handle("a", "choose", { plan: "push", action: null });
    t.handle("a", "ready", { ready: true });
    advance(46_000);
    const r = t.game!.reports[0];
    expect(r.votes["1"]).toBe("rest");
    expect(t.game!.phase).toBe("report");
    advance(13_000);
    expect(t.game!.phase).toBe("planning");
    expect(t.game!.day).toBe(2);
  });

  it("has a bot guide share the forecast in chat, and a bot take a leaver's role", () => {
    const { host, advance, chat } = fakeHost(["clear", "storm", ...Array(16).fill("clear")]);
    const t = new EverestTable(host, { code: "CHAT", timing: makeTiming(1) });
    t.join("a", "Asha", "oxygen");
    t.join("b", "Bikash", "rope");
    t.handle("a", "start", {});
    advance(500);
    expect(chat.some((l) => l.seat === 3 && /Storm coming tomorrow/.test(l.text))).toBe(true);
    t.leave("b");
    expect(t.game!.climbers[1].isBot).toBe(true);
    expect(t.viewFor("a").seats[1]!.kind).toBe("bot");
  });

  it("refuses rule-breaking choices with a message", () => {
    const { host, oops } = fakeHost();
    const t = new EverestTable(host, { code: "OOPS", timing: makeTiming(1, { solo: true }) });
    t.join("me", "Me", "medic");
    t.handle("me", "start", {});
    t.handle("me", "choose", { plan: "push", action: { kind: "fixRope" } });
    expect(oops.at(-1)).toMatch(/rope fixer/);
  });
});
