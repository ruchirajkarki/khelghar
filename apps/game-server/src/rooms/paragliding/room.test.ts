import { Client, type Room } from "@colyseus/sdk";
import { type RaceView, ROOM_NAME, SPEED, STEP_MS } from "@khelghar/paragliding";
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
  view: RaceView | null = null;
  oops: string[] = [];
  t0 = 0;
  constructor(public room: Room) {
    room.onMessage("race", (v: RaceView) => {
      this.view = v;
      if (v.startsInMs !== undefined && v.phase === "countdown")
        this.t0 = Date.now() + v.startsInMs;
    });
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
    room.onMessage("lobby", () => {});
    room.onMessage("voice", () => {});
  }
  async until(check: (v: RaceView) => boolean, ms = 20_000) {
    const start = Date.now();
    while (!this.view || !check(this.view)) {
      if (Date.now() - start > ms) throw new Error("timed out waiting for race");
      await new Promise((r) => setTimeout(r, 10));
    }
    return this.view;
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);

describe("online paragliding race", () => {
  it("lets the host set the rules, launches friends together and flies their inputs", async () => {
    const host = new Player(
      await sdk().create(ROOM_NAME, {
        name: "Subash",
        mode: "private",
        options: { course: "short" },
      }),
    );
    const code = (await host.until((v) => !!v.code)).code;
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(host.view!.options.course).toBe("short");
    const friend = new Player(await sdk().joinById(code, { name: "Asha" }));
    await host.until((v) => v.pilots.length === 2);

    friend.room.send("setOptions", { wind: "strong" });
    friend.room.send("start", {});
    await new Promise((r) => setTimeout(r, 150));
    expect(friend.oops).toEqual([
      "Only the host can change the rules.",
      "Only the host can start.",
    ]);

    host.room.send("setOptions", { wind: "calm", bots: 1 });
    await friend.until((v) => v.options.wind === "calm" && v.options.bots === 1);
    host.room.send("start", {});
    const v = await friend.until((x) => x.phase === "countdown");
    expect(v.seed).toBe((await host.until((x) => x.phase === "countdown")).seed);
    expect(v.pilots.filter((p) => p.isBot)).toHaveLength(1);

    await host.until((x) => x.phase === "flying");
    const step = Math.floor((Date.now() - host.t0) / STEP_MS);
    host.room.send("input", { s: Math.max(0, step), c: SPEED });
    const later = await host.until((x) => (x.pilots.find((p) => p.isYou)?.step ?? 0) > step + 20);
    const me = later.pilots.find((p) => p.isYou)!;
    const pal = later.pilots.find((p) => p.name === "Asha")!;
    expect(me.control).toBe(SPEED);
    expect(me.x).toBeGreaterThan(pal.x);

    await friend.room.leave();
    await host.room.leave();
  });

  it("matches quick-play strangers into one race", async () => {
    const a = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "Ram", mode: "quick" }));
    const b = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "Hari", mode: "quick" }));
    expect(b.room.roomId).toBe(a.room.roomId);
    // Bots fill to 4 after the (short, in tests) quick-play wait.
    const v = await a.until((x) => x.phase !== "lobby");
    expect(v.pilots).toHaveLength(4);
    await a.room.leave();
    await b.room.leave();
  });
});
