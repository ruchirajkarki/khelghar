import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Short rounds for this file; the room reads it when it loads.
process.env.MOMO_ROUND_MS = "4000";

const { defineServer } = await import("@colyseus/core");
const { WebSocketTransport } = await import("@colyseus/ws-transport");
const { Client } = await import("@colyseus/sdk");
const { ROOM_NAME } = await import("@khelghar/momo-shop");
const { rooms } = await import("../index");

import type { Room } from "@colyseus/sdk";
import type { GameState, RoomView } from "@khelghar/momo-shop";

// A port range no other room test uses.
const PORT = 4300 + Math.floor(Math.random() * 200);
const server = defineServer({ transport: new WebSocketTransport(), rooms });

beforeAll(async () => {
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

class Cook {
  room: RoomView | null = null;
  game: GameState | null = null;
  oops: string[] = [];
  constructor(public r: Room) {
    r.onMessage("room", (v: RoomView) => (this.room = v));
    r.onMessage("game", (g: GameState) => (this.game = g));
    r.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
  }
  async until(check: (c: Cook) => boolean, ms = 10_000) {
    const start = Date.now();
    while (!check(this)) {
      if (Date.now() - start > ms) throw new Error("timed out");
      await new Promise((r) => setTimeout(r, 20));
    }
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);

describe("online kitchen", () => {
  // Timing-sensitive under load (real timers, a busy CI box): retried before it fails.
  it("friends join by code, the host starts, and the server runs the kitchen", {
    retry: 2,
  }, async () => {
    const host = new Cook(await sdk().create(ROOM_NAME, { name: "Subash", level: 2 }));
    await host.until((c) => !!c.room?.code);
    const code = host.room!.code;
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(host.room!.level).toBe(2);

    const friend = new Cook(await sdk().joinById(code, { name: "Subash" }));
    await friend.until((c) => c.room?.mySeat === 1);
    expect(friend.room!.seats[1]?.name).toBe("Subash 2");

    friend.r.send("start", {});
    await friend.until((c) => c.oops.length > 0);
    expect(friend.oops).toContain("Only the host can start.");

    host.r.send("start", {});
    await friend.until((c) => c.game !== null);
    expect(friend.game!.players.map((p) => p.seat)).toEqual([0, 1]);
    expect(friend.game!.level).toBe(2);

    // Doors open after the countdown; the friend folds and passes a tray.
    await friend.until((c) => c.game?.phase === "playing");
    friend.r.send("act", { type: "go", station: "fold" });
    await friend.until((c) => c.game?.players.find((p) => p.seat === 1)?.at === "fold");
    // Keep folding until a tray lands in hand. A tap inside the server's tap gap
    // is ignored, so a fixed number of presses can come up one short.
    for (let i = 0; i < 40 && !friend.game?.players.find((p) => p.seat === 1)?.hand; i++) {
      friend.r.send("act", { type: "use" });
      await new Promise((r) => setTimeout(r, 150));
    }
    await friend.until((c) => !!c.game?.players.find((p) => p.seat === 1)?.hand);
    friend.r.send("act", { type: "pass" });
    await host.until((c) => !!c.game?.pass.some(Boolean));
    host.r.send("act", { type: "pass" });
    await host.until((c) => !!c.game?.players.find((p) => p.seat === 0)?.hand);

    // Junk is ignored.
    friend.r.send("act", { type: "teleport" });

    await host.until((c) => c.game?.phase === "done");
    host.r.send("again", {});
    await friend.until((c) => c.room?.stage === "lobby");
    await friend.r.leave();
    await host.r.leave();
  });

  it("a late friend joins a kitchen that's already cooking", async () => {
    const host = new Cook(await sdk().create(ROOM_NAME, { name: "Asha" }));
    await host.until((c) => !!c.room?.code);
    host.r.send("start", {});
    await host.until((c) => c.game !== null);
    const late = new Cook(await sdk().joinById(host.room!.code, { name: "Bimal" }));
    await late.until((c) => (c.game?.players.length ?? 0) === 2);
    await host.r.leave();
    await late.until((c) => c.room?.seats[1]?.isHost === true);
    await late.r.leave();
  });
});
