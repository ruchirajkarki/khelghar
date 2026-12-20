import { Client, type Room } from "@colyseus/sdk";
import { makeTrail, placeAt, ROOM_NAME, type TripView } from "@khelghar/safari";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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
  view: TripView | null = null;
  oops: string[] = [];
  t0 = 0;
  constructor(public room: Room) {
    room.onMessage("trip", (v: TripView) => {
      this.view = v;
      if (v.startsInMs !== undefined && v.phase === "countdown")
        this.t0 = Date.now() + v.startsInMs;
    });
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
    room.onMessage("lobby", () => {});
    room.onMessage("voice", () => {});
  }
  async until(check: (v: TripView) => boolean, ms = 20_000) {
    const start = Date.now();
    while (!this.view || !check(this.view)) {
      if (Date.now() - start > ms) throw new Error("timed out waiting for the trip");
      await new Promise((r) => setTimeout(r, 10));
    }
    return this.view;
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);

describe("online safari", () => {
  it("a host sets the rules, starts with bots and the server judges a photo", async () => {
    const host = new Player(await sdk().create(ROOM_NAME, { name: "Subash", rules: { film: 8 } }));
    const code = (await host.until((v) => !!v.code)).code;
    const friend = new Player(await sdk().joinById(code, { name: "Asha" }));
    await host.until((v) => v.players.length === 2);
    expect(host.view!.rules.film).toBe(8);

    friend.room.send("setRules", { rules: { length: 120 } });
    host.room.send("setRules", { rules: { length: 60 } });
    await host.until((v) => v.rules.length === 60);
    expect(friend.oops).toContain("Only the host can change the rules.");

    host.room.send("startWithBots", {});
    const v = await host.until((x) => x.phase === "countdown" && !!x.seed);
    expect(v.players.length).toBe(4);
    expect(v.players.filter((p) => p.isBot)).toHaveLength(2);

    // Photograph the first animal at its best moment, by the local clock.
    const trail = makeTrail(v.seed!, v.lengthMs);
    const first = trail.sightings[0];
    const at = placeAt(first, first.peakAt)!;
    const wait = host.t0 + first.peakAt - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    host.room.send("shot", { t: Date.now() - host.t0, x: at.x, y: at.y });
    const after = await host.until((x) => x.yourPhotos.length === 1);
    expect(after.yourPhotos[0].species).toBe(first.species);
    expect(after.yourPhotos[0].score).toBeGreaterThan(0);

    await host.room.leave();
    await friend.room.leave();
  }, 30_000);
});
