import { Client, type Room } from "@colyseus/sdk";
import { type ChatLine, ROOM_NAME, type TableView } from "@khelghar/ludo";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Run this game's timers 20x faster, and quick play's wait short. Set before the room module loads.
process.env.LUDO_SPEED = "20";
process.env.LOBBY_QUICK_WAIT_MS = "800";
const { defineServer } = await import("@colyseus/core");
const { WebSocketTransport } = await import("@colyseus/ws-transport");
const { rooms } = await import("../index");

const PORT = 4600 + Math.floor(Math.random() * 200);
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
  async until(check: (t: TableView) => boolean, ms = 20_000) {
    const start = Date.now();
    while (!this.table || !check(this.table)) {
      if (Date.now() - start > ms) throw new Error("timed out waiting for table");
      await new Promise((r) => setTimeout(r, 20));
    }
    return this.table;
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);

describe("online Ludo", () => {
  it("makes a private code with house rules; a friend joins; the server rolls", async () => {
    const host = new Player(
      await sdk().create(ROOM_NAME, {
        name: "Subash",
        mode: "private",
        rules: { tokens: 2, players: 3, blocks: true },
      }),
    );
    const code = (await host.until((t) => !!t.code)).code;
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    const friend = new Player(await sdk().joinById(code, { name: "Asha" }));
    await friend.until((t) => t.mySeat === 1);
    expect(friend.table!.rules).toMatchObject({ tokens: 2, players: 3, blocks: true });

    host.room.send("start", {});
    let t = await host.until((t) => t.stage === "playing");
    expect(t.seats.map((s) => s?.kind ?? null)).toEqual(["human", "human", "bot", null]);
    friend.room.send("roll", {});
    await new Promise((r) => setTimeout(r, 150));
    expect(friend.oops).toContain("Wait for your turn.");
    host.room.send("roll", {});
    t = await host.until((t) => (t.game?.rolls ?? 0) >= 1);
    const roll = t.game!.lastRoll!.value;
    expect(roll).toBeGreaterThanOrEqual(1);
    expect(roll).toBeLessThanOrEqual(6);
    await friend.room.leave();
    await host.room.leave();
  });

  it("quick play matches strangers into one public room", async () => {
    const a = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "A", mode: "quick" }));
    const b = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "B", mode: "quick" }));
    const ta = await a.until((t) => t.seats.filter(Boolean).length === 2);
    expect(ta.quick).toBe(true);
    expect(ta.lobby?.mode).toBe("quick");
    expect(b.room.roomId).toBe(a.room.roomId);
    // Starts by itself, bots in the empty seats.
    const t = await a.until((t) => t.stage === "playing");
    expect(t.game!.players).toHaveLength(4);
    expect(t.rules.tokens).toBe(4);
    await a.room.leave();
    await b.room.leave();
  });

  it("solo starts at once with bots", async () => {
    const p = new Player(
      await sdk().create(ROOM_NAME, { name: "Solo", mode: "solo", rules: { players: 3 } }),
    );
    const t = await p.until((t) => t.stage === "playing");
    expect(t.game!.players.map((x) => x.isBot)).toEqual([false, true, true]);
    await p.room.leave();
  });

  it("a private room never shows up for quick play", async () => {
    const p = new Player(await sdk().create(ROOM_NAME, { name: "P", mode: "private" }));
    await p.until((t) => !!t.code);
    const q = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "Q", mode: "quick" }));
    expect(q.room.roomId).not.toBe(p.room.roomId);
    await p.room.leave();
    await q.room.leave();
  });
});
