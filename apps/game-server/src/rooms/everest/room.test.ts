import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, type Room } from "@colyseus/sdk";
import { ROOM_NAME, type TableView } from "@khelghar/everest";

// Run this game's timers 20x faster. Set before the room module loads.
process.env.EVEREST_SPEED = "20";
const { defineServer } = await import("@colyseus/core");
const { WebSocketTransport } = await import("@colyseus/ws-transport");
const { rooms } = await import("../index");

const PORT = 3100 + Math.floor(Math.random() * 200);
const server = defineServer({ transport: new WebSocketTransport(), rooms });

beforeAll(async () => {
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

class Player {
  table: TableView | null = null;
  oops: string[] = [];
  constructor(public room: Room) {
    room.onMessage("table", (t: TableView) => (this.table = t));
    room.onMessage("chat", () => {});
    room.onMessage("chatHistory", () => {});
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

describe("online Everest", () => {
  it("makes a private code friends join; bots take the other roles; only the guide sees the forecast", async () => {
    const host = new Player(await sdk().create(ROOM_NAME, { name: "Subash", role: "oxygen" }));
    const code = (await host.until((t) => !!t.code)).code;
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    const friend = new Player(await sdk().joinById(code, { name: "Asha", role: "guide" }));
    await friend.until((t) => t.mySeat === 3);

    host.room.send("start", {});
    const t = await host.until((t) => t.stage === "playing");
    expect(t.seats.map((s) => s?.kind)).toEqual(["human", "bot", "bot", "human"]);
    expect(t.game!.forecast).toBeNull();
    const g = await friend.until((t) => t.stage === "playing");
    expect(g.game!.forecast).toHaveLength(2);
    expect(JSON.stringify(t)).not.toContain('"weather"');

    // Both push; the day plays out and the report comes.
    for (const p of [host, friend]) {
      p.room.send("choose", { plan: "push", action: null });
      p.room.send("ready", { ready: true });
    }
    const after = await host.until((t) => (t.game?.reports.length ?? 0) >= 1);
    expect(after.game!.reports[0].day).toBe(1);
    await host.room.leave();
    await friend.room.leave();
  });

  it("keeps private rooms out of quick play, and matches strangers in quick play", async () => {
    const priv = new Player(await sdk().create(ROOM_NAME, { name: "Private" }));
    const privCode = (await priv.until((t) => !!t.code)).code;
    const a = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "Stranger A", quick: true }));
    const b = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "Stranger B", quick: true }));
    const codeA = (await a.until((t) => !!t.code)).code;
    const codeB = (await b.until((t) => t.seats.filter(Boolean).length === 2)).code;
    expect(codeA).toBe(codeB);
    expect(codeA).not.toBe(privCode);
    for (const p of [priv, a, b]) await p.room.leave();
  });
});
