import { Client, type Room } from "@colyseus/sdk";
import { type AimView, ROOM_NAME, type TableView } from "@khelghar/carrom";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

process.env.CARROM_SPEED = "20";
process.env.LOBBY_QUICK_WAIT_MS = "400";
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
  aims: AimView[] = [];
  oops: string[] = [];
  constructor(public room: Room) {
    room.onMessage("table", (t: TableView) => (this.table = t));
    room.onMessage("aim", (a: AimView) => this.aims.push(a));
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

describe("online carrom", () => {
  it("host's rules reach the friend, the server plays the shot, aim is shared", async () => {
    const host = new Player(
      await sdk().create(ROOM_NAME, { name: "Subash", rules: { pointsToWin: 13, turnSeconds: 0 } }),
    );
    const code = (await host.until((t) => !!t.code)).code;
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    const friend = new Player(await sdk().joinById(code, { name: "Asha" }));
    const seen = await friend.until((t) => t.mySeat === 1);
    expect(seen.rules.pointsToWin).toBe(13);

    host.room.send("setRules", { rules: { foulPenalty: 2 } });
    await friend.until((t) => t.rules.foulPenalty === 2);

    host.room.send("start", {});
    await friend.until((t) => t.stage === "playing");
    host.room.send("aim", { t: 0.4, dx: 0, dy: -1, pull: 0.5 });
    const start = Date.now();
    while (!friend.aims.length && Date.now() - start < 3000)
      await new Promise((r) => setTimeout(r, 20));
    expect(friend.aims[0]).toMatchObject({ seat: 0, t: 0.4 });

    host.room.send("shoot", { shot: { t: 0.5, dx: 0, dy: -1, power: 0.9 } });
    const after = await friend.until((t) => t.game?.lastShot?.n === 1);
    expect(after.game!.lastShot!.start).toHaveLength(20);
    await friend.room.leave();
    await host.room.leave();
  });

  it("quick play finds an open public table", async () => {
    const a = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "A", mode: "quick" }));
    const code = (await a.until((t) => !!t.code)).code;
    const b = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "B", mode: "quick" }));
    const tb = await b.until((t) => t.mySeat !== null);
    expect(tb.code).toBe(code);
    expect(tb.rulesLocked).toBe(true);
    // A full 2-seat quick table starts at once.
    await b.until((t) => t.stage === "playing");
    await a.room.leave();
    await b.room.leave();
  });

  it("quick play alone: bots fill the empty seat after the wait", async () => {
    const a = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "Solo", mode: "quick" }));
    const t0 = await a.until((t) => t.lobby?.botsAt != null);
    expect(t0.lobby?.mode).toBe("quick");
    const t = await a.until((t) => t.stage === "playing");
    expect(t.seats[1]?.kind).toBe("bot");
    await a.room.leave();
  });
});
