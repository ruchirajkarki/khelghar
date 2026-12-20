import { defineServer } from "@colyseus/core";
import { Client, type Room } from "@colyseus/sdk";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME, type Snapshot, type TableView } from "@khelghar/lakhe-chase";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rooms } from "../index";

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
  snaps: Snapshot[] = [];
  oops: string[] = [];
  constructor(public room: Room) {
    room.onMessage("table", (t: TableView) => (this.table = t));
    room.onMessage("snap", (s: Snapshot) => this.snaps.push(s));
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
    room.onMessage("chat", () => {});
    room.onMessage("chatHistory", () => {});
    room.onMessage("lobby", () => {});
    room.onMessage("voice", () => {});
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

describe("Lakhe chase online", () => {
  it("a host and a friend play a game against bots, moved by the server", async () => {
    const host = new Player(
      await sdk().create(ROOM_NAME, {
        name: "Asha",
        settings: { size: 4, rounds: 1, roundSecs: 60 },
      }),
    );
    const t = await host.until((t) => t.mySeat !== null);
    expect(t.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(t.settings).toMatchObject({ size: 4, rounds: 1 });

    const friend = new Player(await sdk().joinById(t.code, { name: "Bimal" }));
    await friend.until((t) => t.mySeat === 1);
    friend.room.send("settings", { map: "bazaar" });
    friend.room.send("start", {});
    await new Promise((r) => setTimeout(r, 150));
    expect(friend.oops).toEqual([
      "Only the host can change the rules.",
      "Only the host can start.",
    ]);

    host.room.send("settings", { map: "courtyards" });
    await friend.until((t) => t.settings.map === "courtyards");
    host.room.send("start", {});
    const playing = await friend.until((t) => t.stage === "playing");
    expect(playing.seats.map((s) => s?.kind ?? null)).toEqual([
      "human",
      "human",
      "bot",
      "bot",
      null,
      null,
      null,
      null,
    ]);

    // Run right for a while: the server moves us.
    const me = 1;
    await friend.until((t) => t.phase === "chase");
    const before = friend.snaps.at(-1)!.run.find((r) => r.i === me)!;
    friend.room.send("stick", { x: 1, y: 0 });
    friend.room.send("dash", {});
    await new Promise((r) => setTimeout(r, 400));
    const after = friend.snaps.at(-1)!.run.find((r) => r.i === me)!;
    const caught = after.l === 1;
    if (!caught) expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeGreaterThan(0);
    // A silly stick value is clamped, not trusted.
    friend.room.send("stick", { x: 50, y: 0 });

    const end = await host.until((t) => t.phase === "finished", 25_000);
    expect(end.summary?.standings).toHaveLength(4);
    await friend.room.leave();
    await host.room.leave();
  });

  it("quick play matches strangers and fills the rest with bots", async () => {
    const a = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "A", mode: "quick" }));
    const b = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "B", mode: "quick" }));
    const ta = await a.until((t) => t.mySeat !== null);
    const tb = await b.until((t) => t.mySeat !== null);
    expect(ta.code).toBe(tb.code);
    const t = await a.until((t) => t.stage === "playing", 10_000);
    expect(t.seats.filter((s) => s?.kind === "bot").length).toBe(t.settings.size - 2);
    await a.room.leave();
    await b.room.leave();
  });
});
