import { defineServer } from "@colyseus/core";
import { Client, type Room } from "@colyseus/sdk";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME, type TableView } from "@khelghar/antakshari";
import type { VoiceGrant } from "@khelghar/lobby";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rooms } from "../index";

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
  voice: VoiceGrant | null = null;
  constructor(public room: Room) {
    room.onMessage("table", (t: TableView) => (this.table = t));
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
    room.onMessage("voice", (v: VoiceGrant) => (this.voice = v));
    room.onMessage("lobby", () => {});
  }
  async until(check: (t: TableView) => boolean, ms = 10_000) {
    const start = Date.now();
    while (!this.table || !check(this.table)) {
      if (Date.now() - start > ms)
        throw new Error(`timed out; last phase ${this.table?.game?.phase}`);
      await new Promise((r) => setTimeout(r, 20));
    }
    return this.table;
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);
const host = async (name: string, settings = {}) =>
  new Player(await sdk().create(ROOM_NAME, { name, settings, mode: "quick" }));
const join = async (code: string, name: string) => new Player(await sdk().joinById(code, { name }));

describe("online antakshari", () => {
  it("is always a friends room: a code to share and mics on", async () => {
    const a = await host("Subash");
    const t = await a.until((t) => t.seats.some(Boolean));
    expect(t.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(t.lobby.mode).toBe("private");
    await a.until(() => a.voice !== null);
    expect(a.voice).toMatchObject({ enabled: true, startMuted: false });
    await a.room.leave();
  });

  it("needs two singers; the host sets the rules", async () => {
    const a = await host("Asha");
    const t = await a.until((t) => t.seats.some(Boolean));
    a.room.send("start", {});
    await new Promise((r) => setTimeout(r, 150));
    expect(a.oops.at(-1)).toMatch(/at least 2/);
    const b = await join(t.code, "Bina");
    b.room.send("settings", { lives: 1 }); // not the host: ignored
    a.room.send("settings", { thinkSeconds: 15, alphabet: "latin" });
    const t2 = await a.until((t) => t.settings.thinkSeconds === 15);
    expect(t2.settings).toMatchObject({ alphabet: "latin", lives: 3 });
    await a.room.leave();
    await b.room.leave();
  });

  it("plays a turn: sing, name the last letter, vote, next singer gets it", async () => {
    const a = await host("Asha", { alphabet: "devanagari" });
    const t = await a.until((t) => t.seats.some(Boolean));
    const b = await join(t.code, "Bina");
    const c = await join(t.code, "Chandra");
    await a.until((t) => t.seats.filter(Boolean).length === 3);
    a.room.send("start", {});
    const started = await a.until((t) => t.game?.phase === "think");
    const singer = [a, b, c][started.game!.players[started.game!.turn].seat];
    const others = [a, b, c].filter((p) => p !== singer);

    others[0].room.send("sing", {}); // not their turn
    singer.room.send("sing", {});
    await a.until((t) => t.game?.phase === "sing");
    singer.room.send("done", { letter: "म" });
    const voting = await a.until((t) => t.game?.phase === "vote");
    expect(voting.game!.voters).toHaveLength(2);
    others[0].room.send("vote", { yes: true }); // 1 of 2 is half: counts at once
    const result = await a.until((t) => t.game?.phase === "result");
    expect(result.game!.last).toMatchObject({ outcome: "counted", endLetter: "म" });
    const next = await a.until((t) => t.game?.phase === "think" && t.game.turn === 1);
    expect(next.game!.choices).toEqual(["म"]);
    expect(next.log.join(" ")).toMatch(/song counts/);
    await Promise.all([a, b, c].map((p) => p.room.leave()));
  });

  it("a singer who doesn't start in time loses a life", async () => {
    const a = await host("Asha", { thinkSeconds: 5 });
    const t = await a.until((t) => t.seats.some(Boolean));
    const b = await join(t.code, "Bina");
    a.room.send("start", {});
    const r = await a.until((t) => t.game?.phase === "result", 5_000);
    expect(r.game!.last?.outcome).toBe("too-slow");
    expect(r.game!.players[0].lives).toBe(2);
    await a.room.leave();
    await b.room.leave();
  });

  it("when one of two singers leaves, the other wins", async () => {
    const a = await host("Asha");
    const t = await a.until((t) => t.seats.some(Boolean));
    const b = await join(t.code, "Bina");
    a.room.send("start", {});
    await a.until((t) => t.game?.phase === "think");
    await b.room.leave();
    const done = await a.until((t) => t.game?.phase === "finished", 5_000);
    expect(done.game!.winners).toEqual([0]);
    a.room.send("playAgain", {});
    const back = await a.until((t) => t.stage === "lobby");
    expect(back.seats.filter(Boolean)).toHaveLength(1);
    await a.room.leave();
  });
});
