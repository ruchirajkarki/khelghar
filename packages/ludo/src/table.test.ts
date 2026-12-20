import { describe, expect, it } from "vitest";
import { BASE } from "./board";
import type { ChatLine } from "./protocol";
import { DEFAULT_RULES, type GameSummary } from "./rules";
import { LudoTable, makeTiming, type TableHost } from "./table";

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
  let started = 0;
  let waiting = 0;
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
    started: () => started++,
    waiting: () => waiting++,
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
  return {
    host,
    chat,
    oops,
    finished,
    advance,
    setRolls: (r: number[]) => (nextRolls = r),
    counts: () => ({ started, waiting }),
  };
}

const T = makeTiming();

describe("a Ludo table", () => {
  it("seats people, lets only the host set house rules, and fills seats with bots", () => {
    const h = fakeHost();
    const table = new LudoTable(h.host, { code: "ABCD", rules: { tokens: 3 } });
    expect(table.rules.tokens).toBe(3);
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.handle("b", "setRules", { rules: { blocks: true } });
    expect(table.rules.blocks).toBe(false);
    table.handle("a", "setRules", { rules: { blocks: true, players: 3, turnSeconds: 99 } });
    expect(table.rules).toMatchObject({ blocks: true, players: 3, tokens: 3, turnSeconds: 20 });
    table.handle("a", "start", {});
    expect(h.counts().started).toBe(1);
    const g = table.game!;
    expect(g.players.map((p) => p.isBot)).toEqual([false, false, true]);
    expect(g.players.map((p) => p.corner)).toEqual([0, 1, 2]);
    expect(g.rules.blocks).toBe(true);
    expect(table.seats[3]).toBeNull();
  });

  it("won't drop below the number of people seated, and locks the rules once started", () => {
    const h = fakeHost();
    const table = new LudoTable(h.host, { code: "ABCD" });
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.join("c", "Chandra");
    table.handle("a", "setRules", { rules: { players: 2 } });
    expect(table.rules.players).toBe(4);
    expect(h.oops.at(-1)).toContain("3 people");
    table.handle("a", "setRules", { rules: { players: 3 } });
    table.handle("a", "start", {});
    table.handle("a", "setRules", { rules: { tokens: 2 } });
    expect(table.rules.tokens).toBe(4);
    expect(table.game!.rules.tokens).toBe(4);
  });

  it("only the host starts; names are made unique", () => {
    const h = fakeHost();
    const table = new LudoTable(h.host, { code: "ABCD" });
    table.join("a", "Asha");
    table.join("b", "asha");
    expect(table.seats[1]!.name).toBe("asha 2");
    table.handle("b", "start", {});
    expect(table.game).toBeNull();
    expect(h.oops).toContain("Only the host can start.");
  });

  it("quick play always uses the standard rules", () => {
    const h = fakeHost();
    const table = new LudoTable(h.host, { code: "QUIK", quick: true, rules: { tokens: 2 } });
    expect(table.rules).toEqual(DEFAULT_RULES);
    table.join("a", "Asha");
    table.handle("a", "setRules", { rules: { tokens: 2 } });
    expect(table.rules.tokens).toBe(4);
  });

  it("partners always seat four", () => {
    const h = fakeHost();
    const table = new LudoTable(h.host, { code: "ABCD", rules: { players: 4, teams: true } });
    table.join("a", "Asha");
    table.startWithBots();
    expect(table.game!.players).toHaveLength(4);
    expect(table.game!.rules.teams).toBe(true);
    expect(h.chat.some((l) => l.text.includes("Partners:"))).toBe(true);
  });

  it("plays a turn: roll, choose, move; refuses out-of-turn actions", () => {
    const h = fakeHost();
    const table = new LudoTable(h.host, { code: "ABCD", rules: { players: 2 } });
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.handle("a", "start", {});
    table.handle("b", "roll", {});
    expect(h.oops).toContain("Wait for your turn.");
    // A 6 with every token in the yard: one possible move, made for you.
    h.setRolls([6]);
    table.handle("a", "roll", {});
    expect(table.game!.phase).toBe("move");
    expect(table.busyUntil).not.toBeNull();
    table.handle("a", "roll", {}); // busy: ignored
    h.advance(T.die);
    expect(table.game!.players[0].tokens[0]).toBe(0);
    h.advance(5_000);
    // Rolled a 6, so Asha rolls again: two choices now (the token out, or another out).
    h.setRolls([6]);
    table.handle("a", "roll", {});
    h.advance(T.die);
    expect(table.game!.phase).toBe("move");
    expect(table.game!.legal).toHaveLength(2);
    table.handle("b", "move", { token: 0 }); // not Bimal's turn
    expect(table.game!.phase).toBe("move");
    table.handle("a", "move", { token: 0 });
    expect(table.game!.players[0].tokens[0]).toBe(6);
    expect(table.game!.lastMove!.path).toHaveLength(6);
  });

  it("plays for a person who runs out of time, and sooner when they've dropped", () => {
    const h = fakeHost();
    const table = new LudoTable(h.host, { code: "ABCD", rules: { players: 2, turnSeconds: 10 } });
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.handle("a", "start", {});
    expect(table.deadline).toBe(10_000);
    h.setRolls([3]);
    h.advance(10_000);
    expect(table.game!.rolls).toBe(1);
    h.advance(T.die + T.noMove + 1);
    expect(table.game!.turn).toBe(1);
    table.drop("b");
    expect(table.deadline).toBe(h.host.now() + T.droppedTurn);
    h.setRolls([2]);
    h.advance(T.droppedTurn);
    expect(table.game!.rolls).toBe(2);
    table.reconnect("b");
  });

  it("with no clock, waits for a person as long as they like", () => {
    const h = fakeHost();
    const table = new LudoTable(h.host, { code: "ABCD", rules: { players: 2, turnSeconds: 0 } });
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.handle("a", "start", {});
    expect(table.deadline).toBeNull();
    h.advance(600_000);
    expect(table.game!.rolls).toBe(0);
  });

  it("a whole solo game against bots runs to the end", () => {
    const h = fakeHost(7);
    const table = new LudoTable(h.host, {
      code: "SOLO",
      rules: { players: 4, tokens: 2, turnSeconds: 10 },
    });
    table.join("me", "Me");
    table.handle("me", "start", {});
    for (let i = 0; i < 5000 && table.game!.phase !== "finished"; i++) h.advance(1_000);
    expect(table.game!.phase).toBe("finished");
    expect(h.finished).toHaveLength(1);
    expect(h.finished[0].standings).toHaveLength(4);
    expect(h.chat.some((l) => l.text.includes("wins!"))).toBe(true);
    // Back to the lobby: bots leave, people stay.
    table.handle("me", "playAgain", {});
    expect(table.game).toBeNull();
    expect(table.seats.filter(Boolean)).toHaveLength(1);
    expect(h.counts().waiting).toBe(1);
  });

  it("a leaver's side is played by a bot; a late friend takes over a bot", () => {
    const h = fakeHost();
    const table = new LudoTable(h.host, { code: "ABCD", rules: { players: 3 } });
    table.join("a", "Asha");
    table.join("b", "Bimal");
    table.handle("a", "start", {});
    table.leave("a");
    expect(table.seats[0]).toMatchObject({ kind: "bot", name: "Asha" });
    expect(table.game!.players[0].isBot).toBe(true);
    expect(table.viewFor("b").seats[1]!.isHost).toBe(true);
    const seat = table.join("c", "Chandra");
    expect(seat).toBe(0);
    expect(table.game!.players[0]).toMatchObject({ name: "Chandra", isBot: false });
    expect(table.game!.players[0].tokens.every((t) => t === BASE)).toBe(true);
    const v = table.viewFor("c");
    expect(v.mySeat).toBe(0);
    expect(v.seats[0]!.isYou).toBe(true);
    expect(v.stage).toBe("playing");
  });

  it("a full table refuses more people; leaving the lobby frees the seat", () => {
    const h = fakeHost();
    const table = new LudoTable(h.host, { code: "ABCD" });
    for (const id of ["a", "b", "c", "d"]) table.join(id, id);
    expect(() => table.join("e", "e")).toThrow();
    table.leave("d");
    expect(table.seats[3]).toBeNull();
    table.join("e", "e");
    expect(table.seats[3]!.name).toBe("e");
  });

  it("chat is trimmed and rate limited", () => {
    const h = fakeHost();
    const table = new LudoTable(h.host, { code: "ABCD" });
    table.join("a", "Asha");
    const before = h.chat.length;
    table.handle("a", "chat", { text: "  namaste  " });
    table.handle("a", "chat", { text: "again" });
    table.handle("a", "chat", { text: "   " });
    expect(h.chat.slice(before).map((l) => l.text)).toEqual(["namaste"]);
    h.advance(T.chatGap);
    table.handle("a", "chat", { text: "x".repeat(500) });
    expect(h.chat.at(-1)!.text).toHaveLength(120);
  });
});
