import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defineServer } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { Client, type Room } from "@colyseus/sdk";
import { ROOM_NAME, type ChatLine, type TableView } from "@khelghar/rmcs";
import { rooms } from "../index";

const PORT = 2700 + Math.floor(Math.random() * 200);
const server = defineServer({
  transport: new WebSocketTransport(),
  rooms,
});

beforeAll(async () => {
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

/** A test player: keeps the latest table they were sent and all chat. */
class Player {
  table: TableView | null = null;
  chat: ChatLine[] = [];
  oops: string[] = [];
  raw: unknown[] = [];
  constructor(public room: Room) {
    room.onMessage("table", (t: TableView) => {
      this.table = t;
      this.raw.push(t);
    });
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
const join = async (code: string, name: string) =>
  new Player(await sdk().joinById(code, { name }));

describe("online rooms", () => {
  it("makes a 4-letter code friends can join with", async () => {
    const host = await create("Subash");
    const t = await host.until((t) => t.seats[0] !== null);
    expect(t.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(t.stage).toBe("lobby");
    expect(t.seats[0]).toMatchObject({ name: "Subash", isHost: true, isYou: true });

    const friend = await join(t.code, "Subash");
    const ft = await friend.until((t) => t.mySeat !== null);
    expect(ft.mySeat).toBe(1);
    expect(ft.seats[1]?.name).toBe("Subash 2"); // names stay unique
    expect(ft.seats[1]?.isHost).toBe(false);
    await friend.room.leave();
    await host.room.leave();
  });

  it("only the host can start, and bots fill the empty seats", async () => {
    const host = await create("Asha");
    const code = (await host.until((t) => !!t.code)).code;
    const friend = await join(code, "Bimal");
    await friend.until((t) => t.mySeat === 1);
    friend.room.send("start", {});
    await new Promise((r) => setTimeout(r, 150));
    expect(friend.oops).toContain("Only the host can start.");

    host.room.send("start", {});
    const t = await host.until((t) => t.stage === "playing");
    expect(t.seats.map((s) => s?.kind)).toEqual(["human", "human", "bot", "bot"]);
    expect(t.game?.round).toBe(1);
    await friend.room.leave();
    await host.room.leave();
  });

  it("never sends anyone another player's hidden chit", async () => {
    const a = await create("A");
    const code = (await a.until((t) => !!t.code)).code;
    const b = await join(code, "B");
    await b.until((t) => t.mySeat === 1);
    a.room.send("start", {});
    for (const p of [a, b]) {
      await p.until((t) => t.game?.phase === "guess");
    }
    let checked = 0;
    for (const p of [a, b]) {
      for (const msg of p.raw as TableView[]) {
        const g = msg.game;
        if (!g || g.revealed) continue;
        // Past rounds are public; this round only my own chit may appear.
        const current = JSON.stringify({ ...g, history: [] });
        for (const role of ["raja", "mantri", "chor", "sipahi"]) {
          if (role !== g.myRole) expect(current).not.toContain(`"${role}"`);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(2);
    await a.room.leave();
    await b.room.leave();
  });

  it("plays a whole game: 1 person and 3 bots", async () => {
    const me = await create("Subash", 5);
    await me.until((t) => t.seats[0] !== null);
    me.room.send("start", {});
    let rounds = 0;
    let lastRound = 0;
    for (;;) {
      const t = await me.until(
        (t) =>
          t.game?.phase === "finished" ||
          (t.game?.round !== lastRound && t.game?.phase === "reveal") ||
          (t.game?.phase === "guess" && t.game.mantriSeat === t.mySeat),
      );
      const g = t.game!;
      if (g.phase === "finished") break;
      if (g.phase === "reveal") {
        lastRound = g.round;
        rounds++;
        if (g.rajaSeat === t.mySeat) {
          // Wait out the peek, then call.
          await new Promise((r) => setTimeout(r, 150));
          me.room.send("call", {});
        }
        continue;
      }
      // I'm the Mantri: pick the first suspect.
      me.room.send("guess", { seat: g.suspects![0] });
      await me.until((t) => t.game?.phase !== "guess");
    }
    const end = me.table!.game!;
    expect(rounds).toBe(5);
    expect(end.history).toHaveLength(5);
    expect(end.scores.reduce((a, b) => a + b, 0)).toBe(5 * 2300);
    expect(me.chat.some((l) => l.text.startsWith("Game over!"))).toBe(true);
    // Bots said something at some point.
    expect(me.chat.some((l) => l.seat !== null && l.seat !== 0)).toBe(true);

    me.room.send("playAgain", {});
    const lobby = await me.until((t) => t.stage === "lobby");
    expect(lobby.seats.filter(Boolean)).toHaveLength(1);
    await me.room.leave();
  });

  it("chat reaches everyone and is cut to 120 characters", async () => {
    const a = await create("A");
    const code = (await a.until((t) => !!t.code)).code;
    const b = await join(code, "B");
    await b.until((t) => t.mySeat === 1);
    a.room.send("chat", { text: "x".repeat(500) });
    await new Promise((r) => setTimeout(r, 200));
    const line = b.chat.find((l) => l.seat === 0);
    expect(line?.text).toHaveLength(120);
    expect(line?.name).toBe("A");
    await a.room.leave();
    await b.room.leave();
  });

  it("a bot takes over when a player leaves mid-game, and a late friend can take it back", async () => {
    const a = await create("A");
    const code = (await a.until((t) => !!t.code)).code;
    const b = await join(code, "B");
    await b.until((t) => t.mySeat === 1);
    a.room.send("start", {});
    await b.until((t) => t.stage === "playing");
    await b.room.leave();
    const t = await a.until((t) => t.seats[1]?.kind === "bot");
    expect(t.seats[1]?.name).toBe("B");

    const c = await join(code, "C");
    const ct = await c.until((t) => t.mySeat !== null);
    expect(ct.mySeat).toBe(1);
    expect(ct.game).not.toBeNull();
    await a.room.leave();
    await c.room.leave();
  });

  it("gives the host to the next person if the host leaves the lobby", async () => {
    const a = await create("A");
    const code = (await a.until((t) => !!t.code)).code;
    const b = await join(code, "B");
    await b.until((t) => t.mySeat === 1);
    await a.room.leave();
    const t = await b.until((t) => t.seats[0] === null);
    expect(t.seats[1]?.isHost).toBe(true);
    await b.room.leave();
  });

  it("a dropped player gets their seat back by reconnecting", async () => {
    const a = await create("A");
    const code = (await a.until((t) => !!t.code)).code;
    const b = await join(code, "B");
    await b.until((t) => t.mySeat === 1);
    const token = b.room.reconnectionToken;
    b.room.reconnection.enabled = false;
    b.room.connection.close();
    await a.until((t) => t.seats[1]?.connected === false);
    const back = new Player(await sdk().reconnect(token));
    const t = await back.until((t) => t.mySeat === 1);
    expect(t.seats[1]?.connected).toBe(true);
    expect(t.seats[1]?.name).toBe("B");
    await a.room.leave();
    await back.room.leave();
  });

  it("says when a code doesn't exist", async () => {
    await expect(sdk().joinById("ZZZZ", { name: "X" })).rejects.toBeTruthy();
  });
});
