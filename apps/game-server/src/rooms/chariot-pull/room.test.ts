import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, type Room } from "@colyseus/sdk";
import { ROOM_NAME, type TableView } from "@khelghar/chariot-pull";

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
  oops: string[] = [];
  constructor(public room: Room) {
    room.onMessage("table", (t: TableView) => (this.table = t));
    room.onMessage("lobby", () => {});
    room.onMessage("voice", () => {});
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

describe("online Chariot Pull", () => {
  it("friends join by code, the host sets the rules, bots fill the ropes, pulls are judged", async () => {
    const host = new Player(
      await sdk().create(ROOM_NAME, { mode: "private", name: "Subash", options: { team: 4 } }),
    );
    const code = (await host.until((t) => !!t.code)).code;
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    const friend = new Player(await sdk().joinById(code, { name: "Asha" }));
    await friend.until((t) => t.mySeat === 1);

    friend.room.send("setOptions", { route: "full" });
    await new Promise((r) => setTimeout(r, 100));
    expect(friend.oops.length).toBeGreaterThan(0);
    host.room.send("setOptions", { route: "short", difficulty: "easy" });
    await host.until((t) => t.options.route === "short" && t.options.difficulty === "easy");

    host.room.send("start", {});
    const t = await host.until((t) => t.phase === "countdown");
    expect(t.seats.map((s) => s?.kind)).toEqual(["human", "human", "bot", "bot"]);
    expect(t.startsInMs).toBeGreaterThan(0);

    // Pull on beat 0 by our own clock; the table judges it.
    const ms = 60_000 / t.bpm;
    await new Promise((r) => setTimeout(r, t.startsInMs!));
    host.room.send("tap", { t: 5, action: "pull" });
    const judged = await host.until((t) => (t.run?.beat ?? -1) >= 0, 5000);
    expect(judged.seats[0]!.judge).toMatch(/perfect|good/);
    expect(judged.seats[1]!.judge).toBe("miss");
    expect(ms).toBeGreaterThan(400);

    await host.room.leave();
    await friend.room.leave();
  });

  it("solo starts at once with bots", async () => {
    const me = new Player(await sdk().create(ROOM_NAME, { mode: "solo", name: "Subash" }));
    const t = await me.until((t) => t.phase === "countdown");
    expect(t.seats.filter((s) => s?.kind === "bot")).toHaveLength(t.options.team - 1);
    expect(t.lobby?.mode).toBe("solo");
    await me.room.leave();
  });

  it("quick play fills empty spots with bots after the wait", async () => {
    const me = new Player(await sdk().joinOrCreate(ROOM_NAME, { mode: "quick", name: "Subash" }));
    const t = await me.until((t) => t.phase === "countdown", 5000);
    expect(t.seats.every((s) => s !== null)).toBe(true);
    await me.room.leave();
  });
});
