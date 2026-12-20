import { Client, type Room } from "@colyseus/sdk";
import { type GridSync, ROOM_NAME, type Snapshot, type TableView } from "@khelghar/holi";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Short, fast matches. Set before the room module loads.
process.env.HOLI_SPEED = "4";
process.env.HOLI_MATCH_SECONDS = "6";
const { defineServer } = await import("@colyseus/core");
const { WebSocketTransport } = await import("@colyseus/ws-transport");
const { rooms } = await import("../index");

const PORT = 3300 + Math.floor(Math.random() * 200);
const server = defineServer({ transport: new WebSocketTransport(), rooms });

beforeAll(async () => {
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

class Player {
  table: TableView | null = null;
  snap: Snapshot | null = null;
  grids: GridSync[] = [];
  snaps = 0;
  constructor(public room: Room) {
    room.onMessage("table", (t: TableView) => (this.table = t));
    room.onMessage("snap", (s: Snapshot) => {
      this.snap = s;
      this.snaps++;
    });
    room.onMessage("grid", (g: GridSync) => this.grids.push(g));
    room.onMessage("chat", () => {});
    room.onMessage("chatHistory", () => {});
    room.onMessage("oops", () => {});
  }
  async until<T>(check: () => T | false | null | undefined, ms = 20_000): Promise<T> {
    const start = Date.now();
    for (;;) {
      const v = check();
      if (v) return v;
      if (Date.now() - start > ms) throw new Error("timed out");
      await new Promise((r) => setTimeout(r, 20));
    }
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);

describe("online Holi", () => {
  it("friends join by code on opposite teams, bots fill the rest, the server runs the match to the end", async () => {
    const host = new Player(
      await sdk().create(ROOM_NAME, { name: "Subash", team: 0, teamSize: 2 }),
    );
    const code = (await host.until(() => host.table?.code))!;
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    const friend = new Player(await sdk().joinById(code, { name: "Asha", team: 1 }));
    await friend.until(() => friend.table?.mySeat === 4);

    host.room.send("start", {});
    await host.until(() => host.table?.stage === "playing");
    expect(host.table!.seats.map((s) => s?.kind ?? null)).toEqual([
      "human",
      "bot",
      null,
      null,
      "human",
      "bot",
      null,
      null,
    ]);
    expect(friend.grids.length).toBeGreaterThan(0);

    // Run right, spraying, and see the server move us.
    let seq = 0;
    const timer = setInterval(() => {
      host.room.send("input", {
        seq: ++seq,
        mx: 1,
        my: 0,
        ax: 1,
        ay: 0,
        fire: true,
        throwAt: null,
      });
    }, 50);
    const moved = await host.until(() => {
      const me = host.snap?.runners.find((r) => r.id === 0);
      return me && host.snap!.phase === "playing" && me.x > 6 ? me : null;
    });
    expect(moved.q).toBeGreaterThan(0);
    // Both clients see the same tick stream.
    expect(friend.snaps).toBeGreaterThan(10);
    await host.until(() => host.table?.stage === "over");
    clearInterval(timer);
    const result = host.table!.result!;
    expect(result.coverage[0] + result.coverage[1]).toBeGreaterThan(0);
    expect(result.players).toHaveLength(4);

    host.room.send("playAgain", {});
    await friend.until(() => friend.table?.stage === "lobby");
    expect(friend.table!.seats.filter((s) => s?.kind === "bot")).toHaveLength(0);
    await host.room.leave();
    await friend.room.leave();
  });

  it("a late joiner takes over a bot and gets the whole paint grid", async () => {
    const host = new Player(await sdk().create(ROOM_NAME, { name: "Host", teamSize: 2 }));
    const code = (await host.until(() => host.table?.code))!;
    host.room.send("start", {});
    await host.until(() => host.snap && host.snap.tick > 30);
    const late = new Player(await sdk().joinById(code, { name: "Late" }));
    await late.until(() => late.table?.mySeat != null);
    const g = await late.until(() => late.grids[0]);
    expect(g.grid.length).toBeGreaterThan(1000);
    expect(late.table!.seats.filter((s) => s?.kind === "human")).toHaveLength(2);
    await host.room.leave();
    await late.room.leave();
  });

  it("quick play matches strangers into a public room, private rooms stay out, and bots fill in", async () => {
    const priv = new Player(await sdk().create(ROOM_NAME, { name: "Private", mode: "private" }));
    await priv.until(() => priv.table);
    const a = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "A", mode: "quick" }));
    const b = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "B", mode: "quick" }));
    const ta = await a.until(() => a.table);
    const tb = await b.until(() => b.table?.code === ta.code && b.table);
    expect(tb.quick).toBe(true);
    expect(ta.code).not.toBe(priv.table!.code);
    // Nobody else comes, so bots fill the empty slots and it starts by itself.
    const t = await a.until(() => a.table?.stage === "playing" && a.table);
    expect(t.seats.filter((s) => s?.kind === "bot").length).toBe(4);
    // Strangers don't land mid-match: a new quick player gets a new room.
    const c = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "C", mode: "quick" }));
    const tc = await c.until(() => c.table);
    expect(tc.code).not.toBe(ta.code);
    for (const p of [priv, a, b, c]) await p.room.leave();
  });

  it("solo on the server starts at once with bots", async () => {
    const solo = new Player(
      await sdk().create(ROOM_NAME, { name: "Solo", mode: "solo", teamSize: 2 }),
    );
    const t = await solo.until(() => solo.table?.stage === "playing" && solo.table);
    expect(t.seats.filter((s) => s?.kind === "bot").length).toBe(3);
    await solo.room.leave();
  });
});
