import { Client, type Room } from "@colyseus/sdk";
import { METER_PERIOD, msForAccuracy, ROOM_NAME, type TableView } from "@khelghar/dandi-biyo";
import type { LobbyInfo } from "@khelghar/lobby";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Run this game's timers 20x faster. Set before the room module loads.
process.env.DANDI_SPEED = "20";
process.env.LOBBY_QUICK_WAIT_MS = "300";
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

type View = TableView & { lobby: LobbyInfo };

class Player {
  table: View | null = null;
  constructor(public room: Room) {
    room.onMessage("table", (t: View) => (this.table = t));
    room.onMessage("lobby", () => {});
    room.onMessage("voice", () => {});
    room.onMessage("oops", () => {});
  }
  async until(check: (t: View) => boolean, ms = 15_000) {
    const start = Date.now();
    while (!this.table || !check(this.table)) {
      if (Date.now() - start > ms) throw new Error("timed out waiting for table");
      await new Promise((r) => setTimeout(r, 20));
    }
    return this.table;
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);

describe("online dandi biyo", () => {
  it("friends join by code, the host sets rules, and a game plays to the end", async () => {
    const host = new Player(
      await sdk().create(ROOM_NAME, { name: "Subash", mode: "private", options: { innings: 1 } }),
    );
    const code = (await host.until((t) => !!t.code)).code;
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    const friend = new Player(await sdk().joinById(code, { name: "Asha" }));
    await friend.until((t) => t.you === 1);

    host.room.send("setOptions", { catchOut: false });
    await friend.until((t) => t.options.catchOut === false && t.options.innings === 1);
    host.room.send("start", {});
    await host.until((t) => t.stage === "playing" && t.game?.phase === "launch");

    // The friend fields; the striker doesn't see where.
    friend.room.send("field", { zone: "left-far" });
    const h = await host.until((t) => t.game!.fielders[0]!.ready);
    expect(h.game!.fielders[0]!.zone).toBeNull();

    host.room.send("launch", { lane: "right", ms: msForAccuracy(1, METER_PERIOD.launch) });
    await host.until((t) => t.game!.phase === "throw");
    // Nobody throws or guards in time: the table fills in and moves on.
    const end = await host.until((t) => t.game?.phase === "finished", 30_000);
    expect(end.players.every((p) => p.innings[0] !== null)).toBe(true);
    await host.room.leave();
    await friend.room.leave();
  });

  it("quick play fills empty seats with bots", async () => {
    const p = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "Solo", mode: "quick" }));
    const t = await p.until((t) => t.stage === "playing");
    expect(t.players).toHaveLength(4);
    expect(t.players.filter((x) => x.kind === "bot")).toHaveLength(3);
    await p.room.leave();
  });
});
