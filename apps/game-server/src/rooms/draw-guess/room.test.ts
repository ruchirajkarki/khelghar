import { defineServer } from "@colyseus/core";
import { Client, type Room } from "@colyseus/sdk";
import { WebSocketTransport } from "@colyseus/ws-transport";
import {
  type ChatLine,
  type DrawOp,
  ROOM_NAME,
  type RoomView,
  type ServerMessages,
  type Stroke,
  WORDS,
} from "@khelghar/draw-guess";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rooms } from "../index";

const PORT = 2900 + Math.floor(Math.random() * 200);
const server = defineServer({ transport: new WebSocketTransport(), rooms });

beforeAll(async () => {
  await server.listen(PORT);
});
afterAll(async () => {
  await server.gracefullyShutdown(false);
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A test player: keeps everything the room sent them. */
class Player {
  view: RoomView | null = null;
  views: RoomView[] = [];
  chat: ChatLine[] = [];
  whispers: ServerMessages["whisper"][] = [];
  oops: string[] = [];
  ops: DrawOp[] = [];
  strokes: Stroke[] = [];
  constructor(public room: Room) {
    room.onMessage("room", (v: RoomView) => {
      this.view = v;
      this.views.push(v);
    });
    room.onMessage("chat", (l: ChatLine) => this.chat.push(l));
    room.onMessage("chatHistory", (h: ChatLine[]) => (this.chat = [...h]));
    room.onMessage("whisper", (w: ServerMessages["whisper"]) => this.whispers.push(w));
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
    room.onMessage("draw", (op: DrawOp) => this.ops.push(op));
    room.onMessage("drawing", (d: { strokes: Stroke[] }) => (this.strokes = d.strokes));
  }
  get id() {
    return this.view!.you!;
  }
  async until(check: (v: RoomView) => boolean, ms = 15_000) {
    const start = Date.now();
    while (!this.view || !check(this.view)) {
      if (Date.now() - start > ms) throw new Error("timed out waiting for the room");
      await wait(20);
    }
    return this.view;
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);
const create = async (name: string) =>
  new Player(await sdk().create(ROOM_NAME, { name, rounds: 2, turnSeconds: 60 }));
const join = async (code: string, name: string) => new Player(await sdk().joinById(code, { name }));

async function threeFriends() {
  const host = await create("Asha");
  const { code } = await host.until((v) => !!v.code);
  const b = await join(code, "Bimal");
  const c = await join(code, "Chandra");
  await host.until((v) => v.people.length === 3);
  return { host, b, c, code };
}

const leaveAll = (...ps: Player[]) => Promise.all(ps.map((p) => p.room.leave()));

describe("draw and guess rooms", () => {
  it("needs 3 players, and only the host can start", async () => {
    const host = await create("Asha");
    const { code } = await host.until((v) => !!v.code);
    expect(code).toMatch(/^[A-Z]{4}$/);
    const b = await join(code, "Bimal");
    await host.until((v) => v.people.length === 2);
    host.room.send("start", {});
    await wait(150);
    expect(host.oops.at(-1)).toMatch(/at least 3/);
    const c = await join(code, "Chandra");
    await c.until((v) => v.people.length === 3);
    c.room.send("start", {});
    await wait(150);
    expect(c.oops).toContain("Only the host can start.");
    host.room.send("start", {});
    const v = await host.until((v) => v.stage === "playing");
    expect(v.game!.rounds).toBe(2);
    expect(v.game!.turnMs).toBe(60_000);
    await leaveAll(host, b, c);
  });

  it("only the drawer sees the word; a right guess scores and stays hidden", async () => {
    const { host, b, c } = await threeFriends();
    host.room.send("start", {});
    const players = [host, b, c];
    await Promise.all(players.map((p) => p.until((v) => v.game?.phase === "drawing")));

    const drawer = players.find((p) => p.view!.game!.you!.isDrawer)!;
    const [g1, g2] = players.filter((p) => p !== drawer);
    const word = drawer.view!.game!.turn!.word!;
    expect(word).toBeTruthy();
    expect(WORDS.some((w) => w.text === word)).toBe(true);

    // Nothing a guesser was sent so far contains the word.
    for (const g of [g1, g2]) {
      expect(g.view!.game!.turn!.word).toBeNull();
      expect(JSON.stringify(g.views)).not.toContain(`"${word}"`);
    }

    // A wrong guess is seen by everyone.
    g1.room.send("chat", { text: "zzzz" });
    await g2.until(() => g2.chat.some((l) => l.text === "zzzz"));

    // The right guess: the guesser hears so privately; others only see that they got it.
    await wait(450);
    g1.room.send("chat", { text: word.toLowerCase() });
    await g1.until((v) => v.game!.you!.hasGuessed);
    expect(g1.whispers.at(-1)!.text).toMatch(/You got it! \+\d+/);
    expect(g1.view!.game!.turn!.word).toBe(word);
    await g2.until((v) => v.game!.turn!.guessed.length === 1);
    expect(g2.chat.some((l) => l.kind === "correct")).toBe(true);
    expect(g2.chat.some((l) => l.text.toLowerCase() === word.toLowerCase())).toBe(false);
    expect(g2.view!.game!.turn!.word).toBeNull();

    // After guessing, g1's chat goes only to the drawer, not to g2.
    await wait(450);
    g1.room.send("chat", { text: "nice drawing" });
    await drawer.until(() =>
      drawer.chat.some((l) => l.text === "nice drawing" && l.kind === "solved"),
    );
    await wait(150);
    expect(g2.chat.some((l) => l.text === "nice drawing")).toBe(false);

    // The last guesser ends the turn, and the word is shown to all.
    g2.room.send("chat", { text: word });
    const v = await g2.until((v) => v.game!.phase === "turnEnd");
    expect(v.game!.endReason).toBe("allGuessed");
    expect(v.game!.turn!.mask).toBe(word);
    const scores = Object.fromEntries(v.game!.players.map((p) => [p.id, p.score]));
    expect(scores[g1.id]).toBeGreaterThan(scores[g2.id]);
    expect(scores[drawer.id]).toBe(50);
    await leaveAll(host, b, c);
  });

  it("sends the drawer's strokes live, and only the drawer may draw", async () => {
    const { host, b, c } = await threeFriends();
    host.room.send("start", {});
    const players = [host, b, c];
    await Promise.all(players.map((p) => p.until((v) => v.game?.phase === "drawing")));
    const drawer = players.find((p) => p.view!.game!.you!.isDrawer)!;
    const [g1, g2] = players.filter((p) => p !== drawer);

    drawer.room.send("draw", { t: "start", id: 1, color: 3, size: 10, x: 100, y: 100 });
    drawer.room.send("draw", { t: "add", id: 1, pts: [120, 110, 140, 130] });
    g1.room.send("draw", { t: "clear" }); // not their turn: ignored
    drawer.room.send("draw", { t: "start", id: 2, color: 1, size: 7, x: 1, y: 1 }); // bad size: dropped
    await g2.until(() => g2.ops.length >= 2);
    await wait(200);
    expect(g2.ops).toEqual([
      { t: "start", id: 1, color: 3, size: 10, x: 100, y: 100 },
      { t: "add", id: 1, pts: [120, 110, 140, 130] },
    ]);
    expect(drawer.ops).toEqual([]); // not echoed back

    // Someone who joins mid-turn gets the picture so far.
    const late = await join(host.view!.code, "Dipa");
    await late.until((v) => v.game?.players.length === 4);
    await wait(100);
    expect(late.strokes).toEqual([
      { id: 1, color: 3, size: 10, points: [100, 100, 120, 110, 140, 130] },
    ]);
    expect(late.view!.game!.turn!.word).toBeNull();
    await leaveAll(host, b, c, late);
  });

  it("moves on to the next drawer when the drawer leaves", async () => {
    const { host, b, c } = await threeFriends();
    const d = await join(host.view!.code, "Dipa");
    await host.until((v) => v.people.length === 4);
    host.room.send("start", {});
    const players = [host, b, c, d];
    await Promise.all(players.map((p) => p.until((v) => v.game?.phase === "drawing")));
    const drawer = players.find((p) => p.view!.game!.you!.isDrawer)!;
    const rest = players.filter((p) => p !== drawer);
    const firstDrawerId = drawer.id;
    await drawer.room.leave();
    const v = await rest[0].until((v) => v.game!.phase === "turnEnd");
    expect(v.game!.endReason).toBe("drawerLeft");
    expect(rest[0].chat.some((l) => l.kind === "note" && /The word was/.test(l.text))).toBe(true);
    const next = await rest[0].until((v) => v.game!.phase === "drawing", 10_000);
    expect(next.game!.turn!.drawerId).not.toBe(firstDrawerId);
    await leaveAll(...rest);
  });
});
