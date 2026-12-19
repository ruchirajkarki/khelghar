import { describe, expect, it } from "vitest";
import { LbTable, makeTiming, type TableHost } from "./table";
import { rollDice, type Face, type GameSummary } from "./rules";
import type { ChatLine } from "./protocol";

/** A fake host with a hand-cranked clock. */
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
  let nextRoll: Face[] | null = null;
  const host: TableHost = {
    now: () => t,
    later(ms, fn) {
      const timer = { at: t + ms, fn, dead: false };
      timers.push(timer);
      return () => (timer.dead = true);
    },
    rng,
    roll: () => nextRoll ?? rollDice(rng),
    changed() {},
    chat: (l) => chat.push(l),
    oops: (_id, text) => oops.push(text),
    finished: (sum) => finished.push(sum),
  };
  /** Move the clock forward, firing timers in order. */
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
  return {
    host,
    chat,
    oops,
    finished,
    advance,
    setRoll: (r: Face[] | null) => (nextRoll = r),
  };
}

const T = makeTiming();

describe("a table", () => {
  it("seats people, makes the first one host, and fills empty seats with bots on start", () => {
    const h = fakeHost();
    const table = new LbTable(h.host, { code: "ABCD", rounds: 5 });
    expect(table.join("c1", "Subash")).toBe(0);
    expect(table.join("c2", "subash")).toBe(1);
    const v = table.viewFor("c2");
    expect(v.seats[1]).toMatchObject({ name: "subash 2", isYou: true, isHost: false });
    expect(v.seats[0]?.isHost).toBe(true);

    table.handle("c2", "start", {});
    expect(h.oops).toContain("Only the host can start.");
    table.handle("c1", "start", {});
    const g = table.viewFor("c1");
    expect(g.stage).toBe("playing");
    expect(g.seats.map((s) => s?.kind)).toEqual(["human", "human", "bot", "bot"]);
    expect(g.game?.players.map((p) => p.points)).toEqual([1000, 1000, 1000, 1000]);
    expect(g.game?.config.rounds).toBe(5);
  });

  it("takes bets, rolls when everyone is in, and pays out", () => {
    const h = fakeHost();
    const table = new LbTable(h.host, { code: "ABCD", rounds: 5 });
    table.join("me", "Me");
    table.handle("me", "start", {});
    table.handle("me", "bet", { face: "crown", amount: 100 });
    table.handle("me", "bet", { face: "heart", amount: 50 });
    table.handle("me", "bet", { face: "heart", amount: -20 });
    expect(table.game!.players[0].bets).toEqual({ crown: 100, heart: 30 });
    table.handle("me", "bet", { face: "spade", amount: 5000 });
    expect(h.oops).toContain("Not enough points for these bets");

    // Bots bet within a few seconds; then I lock in and the dice go.
    h.advance(T.botBet[1]);
    expect(table.game!.players.slice(1).every((p) => p.ready)).toBe(true);
    h.setRoll(["crown", "crown", "heart", "club", "club", "club"]);
    table.handle("me", "ready", { ready: true });
    expect(table.game!.phase).toBe("betting");
    h.advance(T.lastCall);
    expect(table.game!.phase).toBe("result");
    // Crown x2 pays 200; heart x1 isn't enough, so the 30 is lost.
    expect(table.game!.players[0].points).toBe(1000 + 200 - 30);
    // Next round starts by itself.
    h.advance(T.result);
    expect(table.game!.phase).toBe("betting");
    expect(table.game!.round).toBe(2);
  });

  it("rolls when betting time runs out, with whatever bets are down", () => {
    const h = fakeHost();
    const table = new LbTable(h.host, { code: "ABCD", rounds: 5 });
    table.join("me", "Me");
    table.handle("me", "start", {});
    table.handle("me", "bet", { face: "flag", amount: 40 });
    h.setRoll(["club", "club", "club", "club", "club", "club"]);
    h.advance(T.betting);
    expect(table.game!.phase).toBe("result");
    expect(table.game!.players[0].points).toBe(960);
  });

  it("plays a whole game with bots, reports it once, and can play again", () => {
    const h = fakeHost(5);
    const table = new LbTable(h.host, { code: "ABCD", rounds: 5 });
    table.join("me", "Me");
    table.handle("me", "start", {});
    for (let i = 0; i < 5; i++) {
      table.handle("me", "bet", { face: "diamond", amount: 50 });
      table.handle("me", "ready", { ready: true });
      h.advance(T.betting + T.result);
    }
    expect(table.game!.phase).toBe("finished");
    expect(table.game!.history).toHaveLength(5);
    expect(h.finished).toHaveLength(1);
    expect(h.finished[0]).toMatchObject({ game: "langur-burja", humans: 1, bots: 3 });
    expect(h.chat.some((l) => l.text.startsWith("Game over!"))).toBe(true);
    h.advance(60_000);
    expect(h.finished).toHaveLength(1);

    table.handle("me", "playAgain", {});
    expect(table.game).toBeNull();
    expect(table.seats.filter(Boolean)).toHaveLength(1);
  });

  it("a bot plays for someone who leaves, and a late friend takes the seat back", () => {
    const h = fakeHost();
    const table = new LbTable(h.host, { code: "ABCD", rounds: 5 });
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.handle("a", "start", {});
    table.handle("b", "bet", { face: "club", amount: 100 });
    table.leave("b");
    expect(table.seats[1]).toMatchObject({ kind: "bot", name: "Bimal" });
    h.advance(T.botBet[1]);
    expect(table.game!.players[1].ready).toBe(true);
    expect(table.game!.players[1].bets.club).toBe(100);

    expect(table.join("c", "Chandra")).toBe(1);
    expect(table.seats[1]).toMatchObject({ kind: "human", name: "Chandra" });
    expect(table.game!.players[1].isBot).toBe(false);
  });

  it("gives the host to the next person when the host leaves the lobby", () => {
    const h = fakeHost();
    const table = new LbTable(h.host, { code: "ABCD" });
    table.join("a", "A");
    table.join("b", "B");
    table.leave("a");
    expect(table.viewFor("b").seats[1]?.isHost).toBe(true);
    expect(table.rounds).toBe(10);
    table.handle("b", "setRounds", { rounds: 15 });
    expect(table.rounds).toBe(15);
  });

  it("is full at four people", () => {
    const h = fakeHost();
    const table = new LbTable(h.host, { code: "ABCD" });
    for (const id of ["1", "2", "3", "4"]) table.join(id, id);
    expect(() => table.join("5", "5")).toThrow(/full/);
  });

  it("cuts chat to 120 characters and slows down floods", () => {
    const h = fakeHost();
    const table = new LbTable(h.host, { code: "ABCD" });
    table.join("a", "A");
    table.handle("a", "chat", { text: "x".repeat(500) });
    table.handle("a", "chat", { text: "again" });
    const mine = h.chat.filter((l) => l.seat === 0);
    expect(mine).toHaveLength(1);
    expect(mine[0].text).toHaveLength(120);
  });
});
