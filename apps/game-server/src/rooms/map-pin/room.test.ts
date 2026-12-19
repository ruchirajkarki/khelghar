import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, type Room } from "@colyseus/sdk";
import { ROOM_NAME, scorePin, type LonLat, type TableView } from "@khelghar/map-pin";

process.env.MAP_PIN_SPEED = "10";
const { defineServer } = await import("@colyseus/core");
const { WebSocketTransport } = await import("@colyseus/ws-transport");
const { lobbyRoom } = await import("../../lobby");
const { MapPinRoom } = await import("./room");

const PORT = 3300 + Math.floor(Math.random() * 200);
const server = defineServer({
  transport: new WebSocketTransport(),
  rooms: { [ROOM_NAME]: lobbyRoom(MapPinRoom) },
});

beforeAll(async () => {
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

class Player {
  view: TableView | null = null;
  oops: string[] = [];
  seen: TableView[] = [];
  constructor(public room: Room) {
    room.onMessage("table", (v: TableView) => {
      this.view = v;
      this.seen.push(v);
    });
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
  }
  async until(check: (v: TableView) => boolean, ms = 30_000) {
    const start = Date.now();
    while (!this.view || !check(this.view)) {
      if (Date.now() - start > ms) throw new Error("timed out waiting for the table");
      await new Promise((r) => setTimeout(r, 10));
    }
    return this.view;
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);
const KATHMANDU: LonLat = [85.324, 27.717];
const POKHARA: LonLat = [83.986, 28.21];

describe("online map pin race", () => {
  it(
    "plays two friends through the host's rules, scoring on the server and hiding answers",
    async () => {
      const host = new Player(await sdk().create(ROOM_NAME, { name: "Subash", mode: "private" }));
      const code = (await host.until((v) => !!v.lobby.code)).lobby.code;
      const friend = new Player(await sdk().joinById(code, { name: "Asha" }));
      await host.until((v) => v.players.length === 2);

      friend.room.send("settings", { count: 5 });
      friend.room.send("start", {});
      await new Promise((r) => setTimeout(r, 100));
      expect(friend.oops).toContain("Only the host can start.");
      expect(host.view!.settings.count).toBe(10);

      host.room.send("settings", { count: 5, categories: ["district", "lake"], seconds: 30 });
      await friend.until((v) => v.settings.count === 5 && v.settings.seconds === 30);
      host.room.send("start", {});

      for (let r = 0; r < 5; r++) {
        const open = await friend.until((v) => v.stage === "pinning" && v.round === r);
        expect(open.current).not.toHaveProperty("at");
        expect(["district", "lake"]).toContain(open.current!.category);
        friend.room.send("pin", { at: [77.2, 28.6] }); // Delhi: refused
        await new Promise((r) => setTimeout(r, 30));
        expect(friend.oops).toContain("Drop your pin inside Nepal.");
        friend.room.send("pin", { at: POKHARA });
        await host.until((v) => v.players.find((p) => p.name === "Asha")!.pinned);
        // The host can't see where Asha pinned, only that she did.
        expect(JSON.stringify({ ...host.view, history: [] })).not.toContain(String(POKHARA[0]));
        host.room.send("pin", { at: KATHMANDU });
        const shown = await host.until((v) => v.history.length === r + 1);
        const reveal = shown.history[r];
        expect(reveal.results.find((x) => x.seat === 0)).toMatchObject(scorePin(reveal.target, KATHMANDU));
        expect(reveal.results.find((x) => x.seat === 1)).toMatchObject(scorePin(reveal.target, POKHARA));
      }
      const end = await host.until((v) => v.stage === "finished");
      const totals = end.history.reduce((t, h) => t + h.results[0].points, 0);
      expect(end.players[0].total).toBe(totals);
      expect(end.winners.length).toBeGreaterThan(0);

      host.room.send("again", {});
      await friend.until((v) => v.stage === "lobby");
      expect(friend.view!.players.every((p) => p.total === 0)).toBe(true);
      await host.room.leave();
      await friend.room.leave();
    },
    60_000,
  );

  it(
    "starts solo at once with 3 bots that pin on their own",
    async () => {
      const me = new Player(await sdk().create(ROOM_NAME, { name: "Asha", mode: "solo", settings: { count: 5 } }));
      const open = await me.until((v) => v.stage === "pinning");
      expect(open.players.map((p) => p.kind)).toEqual(["human", "bot", "bot", "bot"]);
      for (let r = 0; r < 5; r++) {
        await me.until((v) => v.stage === "pinning" && v.round === r);
        await me.until((v) => v.players.filter((p) => p.kind === "bot").every((p) => p.pinned));
        me.room.send("pin", { at: KATHMANDU });
        await me.until((v) => v.history.length === r + 1);
      }
      const end = await me.until((v) => v.stage === "finished");
      for (const h of end.history) for (const res of h.results) expect(res.pin).not.toBeNull();
      await me.room.leave();
    },
    60_000,
  );
});
