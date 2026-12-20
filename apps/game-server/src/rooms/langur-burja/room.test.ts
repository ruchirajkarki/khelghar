import { Client, type Room } from "@colyseus/sdk";
import { type ChatLine, ROOM_NAME, type TableView } from "@khelghar/langur-burja";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Run this game's timers 20x faster. Set before the room module loads.
process.env.LB_SPEED = "20";
const { defineServer } = await import("@colyseus/core");
const { WebSocketTransport } = await import("@colyseus/ws-transport");
const { rooms } = await import("../index");

const PORT = 2900 + Math.floor(Math.random() * 200);
const server = defineServer({ transport: new WebSocketTransport(), rooms });

beforeAll(async () => {
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

class Player {
  table: TableView | null = null;
  chat: ChatLine[] = [];
  oops: string[] = [];
  constructor(public room: Room) {
    room.onMessage("table", (t: TableView) => (this.table = t));
    room.onMessage("chat", (l: ChatLine) => this.chat.push(l));
    room.onMessage("chatHistory", (h: ChatLine[]) => (this.chat = [...h]));
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
  }
  async until(check: (t: TableView) => boolean, ms = 15_000) {
    const start = Date.now();
    while (!this.table || !check(this.table)) {
      if (Date.now() - start > ms) throw new Error("timed out waiting for table");
      await new Promise((r) => setTimeout(r, 20));
    }
    return this.table;
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);
const create = async (name: string, rounds = 5) =>
  new Player(await sdk().create(ROOM_NAME, { name, rounds }));
const join = async (code: string, name: string) => new Player(await sdk().joinById(code, { name }));

describe("online Langur Burja", () => {
  it("makes a code a friend can join, and bots fill the other seats", async () => {
    const host = await create("Subash");
    const code = (await host.until((t) => !!t.code)).code;
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    const friend = await join(code, "Asha");
    await friend.until((t) => t.mySeat === 1);
    friend.room.send("start", {});
    await new Promise((r) => setTimeout(r, 150));
    expect(friend.oops).toContain("Only the host can start.");

    host.room.send("start", {});
    const t = await host.until((t) => t.stage === "playing");
    expect(t.seats.map((s) => s?.kind)).toEqual(["human", "human", "bot", "bot"]);
    expect(t.game?.players.every((p) => p.points === 1000)).toBe(true);
    await friend.room.leave();
    await host.room.leave();
  });

  it("everyone sees the bets, and the server rolls and pays out", async () => {
    const a = await create("A");
    const code = (await a.until((t) => !!t.code)).code;
    const b = await join(code, "B");
    await b.until((t) => t.mySeat === 1);
    a.room.send("start", {});
    await a.until((t) => t.game?.phase === "betting");
    a.room.send("bet", { face: "crown", amount: 100 });
    const seen = await b.until((t) => t.game?.players[0].bets.crown === 100);
    expect(seen.game?.lastRoll).toBeNull();
    a.room.send("ready", { ready: true });
    b.room.send("ready", { ready: true });
    const r = await a.until((t) => t.game?.phase === "result");
    const roll = r.game!.lastRoll!;
    expect(roll).toHaveLength(6);
    const matches = roll.filter((f) => f === "crown").length;
    expect(r.game!.players[0].points).toBe(matches >= 2 ? 1000 + 100 * matches : 900);
    await a.room.leave();
    await b.room.leave();
  });

  it("plays a whole game against bots and says who won", async () => {
    const me = await create("Subash", 5);
    await me.until((t) => t.mySeat === 0);
    me.room.send("start", {});
    let lastRound = 0;
    for (;;) {
      const t = await me.until(
        (t) =>
          t.game?.phase === "finished" ||
          (t.game?.phase === "betting" && t.game.round !== lastRound),
        20_000,
      );
      if (t.game!.phase === "finished") break;
      lastRound = t.game!.round;
      me.room.send("bet", { face: "heart", amount: 50 });
      me.room.send("ready", { ready: true });
    }
    const end = me.table!.game!;
    expect(end.history).toHaveLength(5);
    expect(me.chat.some((l) => l.text.startsWith("Game over!"))).toBe(true);
    me.room.send("playAgain", {});
    const lobby = await me.until((t) => t.stage === "lobby");
    expect(lobby.seats.filter(Boolean)).toHaveLength(1);
    await me.room.leave();
  });

  it("a bot takes over a seat when its player leaves", async () => {
    const a = await create("A");
    const code = (await a.until((t) => !!t.code)).code;
    const b = await join(code, "B");
    await b.until((t) => t.mySeat === 1);
    a.room.send("start", {});
    await b.until((t) => t.stage === "playing");
    await b.room.leave();
    const t = await a.until((t) => t.seats[1]?.kind === "bot");
    expect(t.seats[1]?.name).toBe("B");
    await a.room.leave();
  });

  it("says when a code doesn't exist", async () => {
    await expect(sdk().joinById("ZZZZ", { name: "X" })).rejects.toBeTruthy();
  });
});
