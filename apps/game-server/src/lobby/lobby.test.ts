import { defineServer } from "@colyseus/core";
import { Client, type Room } from "@colyseus/sdk";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { ROOM_NAME as BAGHCHAL, type BaghchalTable } from "@khelghar/baghchal";
import type { TalkLine, VoiceGrant } from "@khelghar/lobby";
import { ROOM_NAME as RMCS, type TableView } from "@khelghar/rmcs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rooms } from "../rooms";

const PORT = 3100 + Math.floor(Math.random() * 200);
const server = defineServer({ transport: new WebSocketTransport(), rooms });
beforeAll(async () => {
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

const sdk = () => new Client(`ws://localhost:${PORT}`);

class Seat<T> {
  table: T | null = null;
  voice: VoiceGrant | null = null;
  talk: TalkLine[] = [];
  constructor(public room: Room) {
    room.onMessage("talk", (l: TalkLine) => this.talk.push(l));
    room.onMessage("talkHistory", (ls: TalkLine[]) => (this.talk = [...ls]));
    room.onMessage("table", (t: T) => (this.table = t));
    room.onMessage("voice", (v: VoiceGrant) => (this.voice = v));
    room.onMessage("lobby", () => {});
    room.onMessage("chat", () => {});
    room.onMessage("chatHistory", () => {});
    room.onMessage("oops", () => {});
  }
  async until(check: (t: T) => boolean, ms = 10_000) {
    const start = Date.now();
    while (!this.table || !check(this.table)) {
      if (Date.now() - start > ms) throw new Error("timed out");
      await new Promise((r) => setTimeout(r, 20));
    }
    return this.table;
  }
}

const bagh = async (how: "create" | "joinOrCreate", opts: object) =>
  new Seat<BaghchalTable>(await sdk()[how](BAGHCHAL, { name: "P", ...opts }));

function jwtPayload(token: string) {
  return JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
}

describe("shared lobby", () => {
  it("solo starts at once against the computer, which answers moves", async () => {
    const me = await bagh("create", { mode: "solo", side: "goat", level: "easy" });
    const t = await me.until((t) => t.stage === "playing");
    expect(t.mySide).toBe("goat");
    expect(t.players.tiger?.kind).toBe("bot");
    me.room.send("move", { move: { type: "place", to: 12 } });
    const after = await me.until((t) => t.state.moveCount >= 2);
    expect(after.state.turn).toBe("goat");
    expect(me.voice).toEqual({ enabled: false, reason: "solo" });
    await me.room.leave();
  });

  it("private rooms are joined by code and never matched by quick play", async () => {
    const host = await bagh("create", { mode: "private", side: "tiger" });
    const t = await host.until((t) => t.players.tiger !== null);
    expect(t.lobby.mode).toBe("private");
    expect(t.stage).toBe("waiting");

    const stranger = await bagh("joinOrCreate", { mode: "quick" });
    const st = await stranger.until((t) => t.lobby.mode === "quick");
    expect(st.code).not.toBe(t.code);

    const friend = new Seat<BaghchalTable>(await sdk().joinById(t.code, { name: "Friend" }));
    const ft = await friend.until((t) => t.stage === "playing");
    expect(ft.mySide).toBe("goat");
    expect(ft.players.tiger?.kind).toBe("human");

    // Friends get voice with mics on.
    expect(friend.voice).toMatchObject({ enabled: true, startMuted: false });
    const claims = jwtPayload((friend.voice as { token: string }).token);
    expect(claims.video.room).toBe(`baghchal-${t.code}`);
    expect(claims.name).toBe("Friend");

    await Promise.all([host.room.leave(), stranger.room.leave(), friend.room.leave()]);
  });

  it("quick play matches two strangers into one table", async () => {
    const a = await bagh("joinOrCreate", { mode: "quick" });
    const at = await a.until((t) => t.lobby.humans === 1);
    expect(at.lobby.botsAt).not.toBeNull();
    const b = await bagh("joinOrCreate", { mode: "quick" });
    const bt = await b.until((t) => t.stage === "playing");
    expect(bt.code).toBe(at.code);
    expect(bt.players.tiger?.kind).toBe("human");
    expect(bt.players.goat?.kind).toBe("human");
    // Strangers start muted.
    expect(b.voice).toMatchObject({ enabled: true, startMuted: true });

    // A started quick-play table is locked: the next stranger gets a new one.
    const c = await bagh("joinOrCreate", { mode: "quick" });
    const ct = await c.until((t) => t.lobby.humans === 1);
    expect(ct.code).not.toBe(at.code);
    await Promise.all([a.room.leave(), b.room.leave(), c.room.leave()]);
  });

  it("quick play fills in with a bot when nobody else comes", async () => {
    const a = await bagh("joinOrCreate", { mode: "quick" });
    await a.until((t) => t.stage === "waiting");
    const t = await a.until((t) => t.stage === "playing", 5000);
    const other = t.mySide === "tiger" ? t.players.goat : t.players.tiger;
    expect(other?.kind).toBe("bot");
    await a.room.leave();
  });

  it("works for Raja Mantri Chor Sipahi: two strangers, bots in the other two seats", async () => {
    const a = new Seat<TableView>(await sdk().joinOrCreate(RMCS, { name: "Asha", mode: "quick" }));
    await a.until((t) => t.seats.some((s) => s?.isYou));
    const b = new Seat<TableView>(
      await sdk().joinOrCreate(RMCS, { name: "Bikash", mode: "quick" }),
    );
    const bt = await b.until((t) => t.stage === "playing", 5000);
    expect(bt.code).toBe(a.table!.code);
    expect(bt.seats.filter((s) => s?.kind === "human")).toHaveLength(2);
    expect(bt.seats.filter((s) => s?.kind === "bot")).toHaveLength(2);
    expect(bt.lobby.mode).toBe("quick");
    await Promise.all([a.room.leave(), b.room.leave()]);
  });

  it("solo Raja Mantri Chor Sipahi starts straight away with 3 bots", async () => {
    const me = new Seat<TableView>(await sdk().create(RMCS, { name: "Solo", mode: "solo" }));
    const t = await me.until((t) => t.stage === "playing");
    expect(t.seats.filter((s) => s?.kind === "bot")).toHaveLength(3);
    await me.room.leave();
  });

  it("table talk reaches everyone, is tidied, rate limited and kept for late joiners", async () => {
    const host = new Seat<TableView>(await sdk().create(RMCS, { name: "Hari", mode: "private" }));
    const code = host.room.roomId;
    const guest = new Seat<TableView>(await sdk().joinById(code, { name: "Sita" }));
    const waitFor = async (seat: Seat<TableView>, n: number) => {
      const start = Date.now();
      while (seat.talk.length < n) {
        if (Date.now() - start > 5000) throw new Error("timed out");
        await new Promise((r) => setTimeout(r, 20));
      }
    };

    host.room.send("talk", { text: "  Ramro!   khel   " });
    await waitFor(guest, 1);
    expect(guest.talk[0]).toMatchObject({ kind: "player", name: "Hari", text: "Ramro! khel" });
    expect(guest.talk[0].from).toBe(host.room.sessionId);

    // Six quick lines from one person: the sixth is dropped.
    for (let i = 1; i <= 6; i++) guest.room.send("talk", { text: `line ${i}` });
    await waitFor(host, 6);
    await new Promise((r) => setTimeout(r, 200));
    expect(host.talk.filter((l) => l.name === "Sita").map((l) => l.text)).toEqual([
      "line 1",
      "line 2",
      "line 3",
      "line 4",
      "line 5",
    ]);

    // Someone who sits down later gets what was said.
    const late = new Seat<TableView>(await sdk().joinById(code, { name: "Ram" }));
    await waitFor(late, 6);
    expect(late.talk.map((l) => l.text)).toContain("Ramro! khel");

    await late.room.leave();
    await guest.room.leave();
    await host.room.leave();
  });
});
