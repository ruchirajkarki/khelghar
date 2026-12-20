import { Client, type Room } from "@colyseus/sdk";
import { kindsFor, ROOM_NAME, SPOTS, type TableView } from "@khelghar/lukamari";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Run this game's timers 40x faster. Set before the room module loads.
process.env.LK_SPEED = "40";
process.env.LOBBY_QUICK_WAIT_MS = "300";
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
  oops: string[] = [];
  /** Every view this player was sent, to check nothing leaked. */
  seen: TableView[] = [];
  constructor(public room: Room) {
    room.onMessage("table", (t: TableView) => {
      this.table = t;
      this.seen.push(t);
    });
    room.onMessage("chat", () => {});
    room.onMessage("chatHistory", () => {});
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
  }
  async until(check: (t: TableView) => boolean, ms = 20_000) {
    const start = Date.now();
    while (!this.table || !check(this.table)) {
      if (Date.now() - start > ms) throw new Error("timed out waiting for table");
      await new Promise((r) => setTimeout(r, 15));
    }
    return this.table;
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);

describe("online lukamari", () => {
  it("plays a game with a friend and bots, and the seeker never learns who is where", async () => {
    const host = new Player(await sdk().create(ROOM_NAME, { name: "Subash" }));
    const code = (await host.until((t) => !!t.code)).code;
    expect(code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    const friend = new Player(await sdk().joinById(code, { name: "Asha" }));
    await friend.until((t) => t.mySeat === 1);
    friend.room.send("start", {});
    await new Promise((r) => setTimeout(r, 100));
    expect(friend.oops).toContain("Only the host can start.");

    host.room.send("start", {});
    const t = await host.until((t) => t.stage === "playing");
    expect(t.seats.map((s) => s?.kind)).toEqual(["human", "human", "bot", "bot"]);

    // Both people play simply: hide in the first free place, seek by tapping props.
    const play = (p: Player) => {
      const tick = setInterval(() => {
        const g = p.table?.game;
        if (!g) return;
        if (g.role === "hider" && g.phase === "hiding" && g.me?.spot === null) {
          const taken = new Set(g.props.map((x) => x.spot));
          const spot = SPOTS.find((s) => !taken.has(s.id) && s.id > 20 + p.table!.mySeat! * 3)!;
          p.room.send("hide", { spot: spot.id, kind: kindsFor(spot.zone)[0] });
        }
        if (g.role === "seeker" && g.phase === "seeking") {
          const tried = new Set(g.misses);
          const prop = g.props.find((x) => !tried.has(x.spot));
          if (prop) p.room.send("guess", { spot: prop.spot });
        }
      }, 40);
      return () => clearInterval(tick);
    };
    const stops = [play(host), play(friend)];
    const end = await host.until((t) => t.game?.phase === "finished", 60_000);
    stops.forEach((s) => s());

    expect(end.game!.totalRounds).toBe(4);
    expect(end.game!.scores.some((s) => s > 0)).toBe(true);

    // While seeking, a seeker's view never says who is inside a prop.
    for (const p of [host, friend]) {
      const seekerViews = p.seen.filter(
        (v) =>
          v.game?.role === "seeker" && (v.game.phase === "hiding" || v.game.phase === "seeking"),
      );
      expect(seekerViews.length).toBeGreaterThan(0);
      for (const v of seekerViews) {
        expect(JSON.stringify(v.game!.props)).not.toMatch(/who/);
        expect(v.game!.me).toBeNull();
        if (v.game!.phase === "hiding") expect(v.game!.props).toEqual([]);
      }
      // As a hider, they could see their friends.
      const hiderView = p.seen.find((v) => v.game?.role === "hider" && v.game.phase === "seeking");
      expect(hiderView?.game?.props.some((x) => x.who !== undefined)).toBe(true);
    }
    await host.room.leave();
    await friend.room.leave();
  }, 90_000);

  it("quick play waits a moment, then bots fill the other places", async () => {
    const p = new Player(await sdk().joinOrCreate(ROOM_NAME, { name: "Stranger", mode: "quick" }));
    const t = await p.until((t) => t.stage === "playing", 5_000);
    expect(t.seats.filter((s) => s?.kind === "bot")).toHaveLength(3);
    await p.room.leave();
  });
});
