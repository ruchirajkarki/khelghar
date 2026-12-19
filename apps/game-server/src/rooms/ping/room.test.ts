import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, type Room } from "@colyseus/sdk";
import { ROOM_NAME, beatTimes, getTrack, type RaceView } from "@khelghar/ping";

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
  view: RaceView | null = null;
  oops: string[] = [];
  /** Local time of t = 0, from the server's countdown. */
  t0 = 0;
  constructor(public room: Room) {
    room.onMessage("race", (v: RaceView) => {
      this.view = v;
      if (v.phase === "countdown" && v.startsInMs !== undefined) this.t0 = Date.now() + v.startsInMs;
    });
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
  }
  async until(check: (v: RaceView) => boolean, ms = 45_000) {
    const start = Date.now();
    while (!this.view || !check(this.view)) {
      if (Date.now() - start > ms) throw new Error("timed out waiting for race");
      await new Promise((r) => setTimeout(r, 10));
    }
    return this.view;
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);

describe("online ping race", () => {
  it(
    "races two friends to the same beat and the server scores their taps",
    async () => {
      const host = new Player(await sdk().create(ROOM_NAME, { name: "Subash" }));
      const code = (await host.until((v) => !!v.code)).code;
      expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
      const friend = new Player(await sdk().joinById(code, { name: "Asha" }));
      await host.until((v) => v.racers.length === 2);

      friend.room.send("start", {});
      await new Promise((r) => setTimeout(r, 100));
      expect(friend.oops).toContain("Only the host can start.");

      host.room.send("start", {});
      await host.until((v) => v.phase === "countdown");
      await friend.until((v) => v.phase === "countdown");

      // Both tap along with their own clocks: Subash on every beat, Asha every other beat.
      const beats = beatTimes(getTrack(undefined).bpm);
      const play = async (p: Player, every: number) => {
        for (const [i, b] of beats.entries()) {
          const wait = p.t0 + b - Date.now();
          if (wait > 0) await new Promise((r) => setTimeout(r, wait));
          if (i % every === 0) p.room.send("tap", { t: Date.now() - p.t0 });
        }
      };
      await Promise.all([play(host, 1), play(friend, 2)]);
      const done = await host.until((v) => v.phase === "results");
      expect(done.racers.map((r) => [r.name, r.place])).toEqual([
        ["Subash", 1],
        ["Asha", 2],
      ]);
      expect(done.racers[0].perfect + done.racers[0].good).toBeGreaterThanOrEqual(beats.length - 2);
      expect(done.racers[0].peakCm).toBeGreaterThan(done.racers[1].peakCm);
    },
    60_000,
  );
});
