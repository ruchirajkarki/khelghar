import { Client, type Room } from "@colyseus/sdk";
import { buildChart, getSong, ROOM_NAME, type TableView } from "@khelghar/mask-dance";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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

class Dancer {
  table: TableView | null = null;
  oops: string[] = [];
  constructor(public room: Room) {
    room.onMessage("table", (t: TableView) => (this.table = t));
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
  }
  async until(check: (t: TableView) => boolean, ms = 10_000) {
    const start = Date.now();
    while (!this.table || !check(this.table)) {
      if (Date.now() - start > ms) throw new Error("timed out waiting for table");
      await new Promise((r) => setTimeout(r, 20));
    }
    return this.table;
  }
}

describe("mask dance room", () => {
  it("two friends join by code, the host starts, taps are judged on the server", async () => {
    const client = new Client(`ws://localhost:${PORT}`);
    const host = new Dancer(
      await client.create(ROOM_NAME, { name: "Asha", song: "indra-jatra", difficulty: "easy" }),
    );
    const code = (await host.until((t) => !!t.code)).code;
    expect(code).toMatch(/^[A-Z]{4}$/);
    const friend = new Dancer(await client.joinById(code, { name: "Bikash" }));
    await host.until((t) => t.seats.filter(Boolean).length === 2);

    friend.room.send("start", {});
    await new Promise((r) => setTimeout(r, 200));
    expect(friend.oops.length).toBe(1);

    host.room.send("setSong", { song: "lakhey-chase", difficulty: "easy" });
    await friend.until((t) => t.song === "lakhey-chase");
    host.room.send("start", {});
    const t = await friend.until((x) => x.stage === "playing" && x.startAt !== null);
    expect(t.startAt! - t.serverNow).toBeGreaterThan(3000);

    // A late joiner is turned away mid-song.
    await expect(client.joinById(code, { name: "Chandra" })).rejects.toBeTruthy();

    // Asha taps the first three notes right on time.
    const chart = buildChart(getSong("lakhey-chase"), "easy").slice(0, 3);
    const waitUntil = t.startAt! - t.serverNow + chart[2].time + 50;
    await new Promise((r) => setTimeout(r, waitUntil));
    host.room.send("taps", { taps: chart.map((n) => ({ lane: n.lane, t: n.time })) });
    const after = await host.until((x) => (x.seats[0]?.live?.score ?? 0) > 0);
    expect(after.seats[0]!.live!.combo).toBe(3);
    expect(after.seats[0]!.live!.last?.judgment).toBe("perfect");

    await host.room.leave();
    await friend.room.leave();
  }, 20_000);
});
