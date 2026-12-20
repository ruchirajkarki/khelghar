import { Client, type Room } from "@colyseus/sdk";
import { ROOM_NAME, type Snap, type TableView } from "@khelghar/rafting";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Shorter countdown in tests. Set before the room module loads.
process.env.RAFT_SPEED = "10";
process.env.LOBBY_QUICK_WAIT_MS = "300";
const { defineServer } = await import("@colyseus/core");
const { WebSocketTransport } = await import("@colyseus/ws-transport");
// Only this game's room, so another game's work in progress can't break this test.
const { lobbyRoom } = await import("../../lobby");
const { RaftingRoom } = await import("./room");
const rooms = { [ROOM_NAME]: lobbyRoom(RaftingRoom) };

const PORT = 3100 + Math.floor(Math.random() * 200);
const server = defineServer({ transport: new WebSocketTransport(), rooms });

beforeAll(async () => {
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

class Paddler {
  table: TableView | null = null;
  snaps: Snap[] = [];
  oops: string[] = [];
  constructor(public room: Room) {
    room.onMessage("table", (t: TableView) => (this.table = t));
    room.onMessage("snap", (s: Snap) => this.snaps.push(s));
    room.onMessage("chat", () => {});
    room.onMessage("chatHistory", () => {});
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
  }
  async until(check: () => boolean, ms = 10_000) {
    const start = Date.now();
    while (!check()) {
      if (Date.now() - start > ms) throw new Error("timed out");
      await new Promise((r) => setTimeout(r, 20));
    }
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);

describe("online rafting", () => {
  it("two friends share a raft, bots take the other paddles, and strokes reach the server", async () => {
    const host = new Paddler(
      await sdk().create(ROOM_NAME, { name: "Subash", grade: "II", mode: "private" }),
    );
    await host.until(() => !!host.table?.code);
    const code = host.table!.code;
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    const friend = new Paddler(await sdk().joinById(code, { name: "Asha" }));
    await friend.until(() => friend.table?.mySeat === 1);

    host.room.send("start", {});
    await friend.until(() => friend.table?.phase === "running");
    expect(friend.table!.seats.map((s) => s?.kind)).toEqual(["human", "human", "bot", "bot"]);
    expect(friend.table!.seed).toBe(host.table!.seed);

    friend.room.send("stroke", { dir: 1 });
    await friend.until(() =>
      friend.snaps.some((s) => s.events.some((e) => e.kind === "stroke" && e.seat === 1)),
    );
    // Both see the same raft.
    await new Promise((r) => setTimeout(r, 200));
    const a = host.snaps.at(-1)!;
    const b = friend.snaps.find((s) => s.t === a.t);
    expect(b?.raft).toEqual(a.raft);

    await host.room.leave();
    await friend.room.leave();
  });

  it("quick play pairs strangers and bots fill the rest after a short wait", async () => {
    const a = new Paddler(await sdk().joinOrCreate(ROOM_NAME, { name: "Mina", mode: "quick" }));
    const b = new Paddler(await sdk().joinOrCreate(ROOM_NAME, { name: "Ravi", mode: "quick" }));
    expect(b.room.roomId).toBe(a.room.roomId);
    await a.until(() => a.table?.phase === "running");
    expect(a.table!.seats.map((s) => s?.kind)).toEqual(["human", "human", "bot", "bot"]);
    await a.room.leave();
    await b.room.leave();
  });
});
