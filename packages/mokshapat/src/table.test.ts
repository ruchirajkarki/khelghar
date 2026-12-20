import { describe, expect, it } from "vitest";
import type { ChatLine } from "./protocol";
import type { GameSummary } from "./rules";
import { MokshapatTable, makeTiming, type TableHost } from "./table";

function fakeHost(seed = 1) {
  let t = 0;
  let s = seed >>> 0;
  const rng = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
  const timers: { at: number; fn: () => void; dead: boolean }[] = [];
  const chat: ChatLine[] = [];
  const oops: string[] = [];
  const finished: GameSummary[] = [];
  let nextRolls: number[] = [];
  const host: TableHost = {
    now: () => t,
    later(ms, fn) {
      const timer = { at: t + ms, fn, dead: false };
      timers.push(timer);
      return () => (timer.dead = true);
    },
    rng,
    roll: () => nextRolls.shift() ?? 1 + Math.floor(rng() * 6),
    changed() {},
    chat: (l) => chat.push(l),
    oops: (_id, text) => oops.push(text),
    finished: (sum) => finished.push(sum),
  };
  function advance(ms: number) {
    const end = t + ms;
    for (;;) {
      const due = timers.filter((x) => !x.dead && x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      due.dead = true;
      t = due.at;
      due.fn();
    }
    t = end;
  }
  return { host, chat, oops, finished, advance, setRolls: (r: number[]) => (nextRolls = r) };
}

const T = makeTiming();

describe("a Mokshapat table", () => {
  it("seats people, lets the host set house rules, and fills seats with bots up to the count", () => {
    const h = fakeHost();
    const table = new MokshapatTable(h.host, { code: "ABCD" });
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.handle("b", "setOptions", { options: { mode: "classic" } });
    expect(table.options.mode).toBe("mokshapat"); // only the host
    table.handle("a", "setOptions", { options: { mode: "classic", players: 3, finish: "bounce" } });
    expect(table.options).toMatchObject({ mode: "classic", players: 3, finish: "bounce" });
    table.handle("a", "setOptions", { options: { players: 2 } });
    expect(table.options.players).toBe(2);
    table.handle("a", "setOptions", { options: { players: 3 } });
    table.handle("a", "start", {});
    expect(table.game!.players.map((p) => p.isBot)).toEqual([false, false, true]);
    expect(table.seats[3]).toBeNull();
    expect(table.game!.options.mode).toBe("classic");
  });

  it("won't drop below the number of people seated", () => {
    const h = fakeHost();
    const table = new MokshapatTable(h.host, { code: "ABCD" });
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.join("c", "Chandra");
    table.handle("a", "setOptions", { options: { players: 2 } });
    expect(table.options.players).toBe(4);
    expect(h.oops.length).toBe(1);
  });

  it("only lets the player whose turn it is roll, and waits for the move to show", () => {
    const h = fakeHost();
    const table = new MokshapatTable(h.host, {
      code: "ABCD",
      options: { players: 2, sixAgain: false },
    });
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.handle("a", "start", {});
    table.handle("b", "roll", {});
    expect(h.oops).toContain("Wait for your turn.");
    h.setRolls([4]);
    table.handle("a", "roll", {});
    expect(table.game!.players[0].pos).toBe(4);
    expect(table.movingUntil).not.toBeNull();
    h.advance(T.die + 4 * T.step + 2 * T.step);
    expect(table.movingUntil).toBeNull();
    expect(table.game!.turn).toBe(1);
    expect(table.deadline).not.toBeNull();
  });

  it("rolls for a person who waits too long", () => {
    const h = fakeHost();
    const table = new MokshapatTable(h.host, { code: "ABCD", options: { players: 2 } });
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.handle("a", "start", {});
    h.advance(T.turn + 10);
    expect(table.game!.rolls).toBe(1);
  });

  it("plays a whole solo game against bots to the end", () => {
    const h = fakeHost(3);
    const table = new MokshapatTable(h.host, { code: "SOLO" });
    table.join("me", "Me");
    table.handle("me", "start", {});
    expect(table.game!.players).toHaveLength(4);
    for (let i = 0; i < 5000 && table.game!.phase === "playing"; i++) h.advance(T.turn + 5000);
    expect(table.game!.phase).toBe("finished");
    expect(h.finished).toHaveLength(1);
    expect(h.chat.at(-1)!.text).toMatch(/wins/);
    table.handle("me", "playAgain", {});
    expect(table.game).toBeNull();
    expect(table.seats.filter(Boolean)).toHaveLength(1);
  });

  it("hands a leaver's token to a bot, and lets a newcomer take a bot's token", () => {
    const h = fakeHost();
    const table = new MokshapatTable(h.host, { code: "ABCD", options: { players: 2 } });
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.handle("a", "start", {});
    table.leave("b");
    expect(table.seats[1]!.kind).toBe("bot");
    table.join("c", "Chandra");
    expect(table.seats[1]!.name).toBe("Chandra");
    expect(table.game!.players[1].name).toBe("Chandra");
  });

  it("quick play keeps the standard rules; startWithBots fills the empty seats", () => {
    const h = fakeHost();
    const table = new MokshapatTable(h.host, {
      code: "QUIK",
      quick: true,
      options: { mode: "classic" },
    });
    expect(table.options.mode).toBe("mokshapat");
    table.join("a", "Asha");
    table.handle("a", "setOptions", { options: { mode: "classic" } });
    expect(table.options.mode).toBe("mokshapat");
    table.startWithBots();
    expect(table.game).not.toBeNull();
    expect(table.game!.players.filter((p) => p.isBot)).toHaveLength(3);
    table.startWithBots(); // no second start
    expect(table.game!.rolls).toBe(0);
  });
});
