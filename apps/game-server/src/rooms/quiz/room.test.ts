import { Client, type Room } from "@colyseus/sdk";
import { BUILT_IN_QUESTIONS, ROOM_NAME, type RoomView } from "@khelghar/quiz";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// Run this game's timers 20x faster. Set before the room module loads.
process.env.QUIZ_SPEED = "20";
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

/** A test player: keeps every room view they were sent. */
class Player {
  view: RoomView | null = null;
  seen: RoomView[] = [];
  oops: string[] = [];
  constructor(public room: Room) {
    room.onMessage("room", (v: RoomView) => {
      this.view = v;
      this.seen.push(v);
    });
    room.onMessage("oops", (o: { text: string }) => this.oops.push(o.text));
  }
  async until(check: (v: RoomView) => boolean, ms = 15_000) {
    const start = Date.now();
    while (!this.view || !check(this.view)) {
      if (Date.now() - start > ms) throw new Error("timed out waiting for the room");
      await new Promise((r) => setTimeout(r, 10));
    }
    return this.view;
  }
}

const sdk = () => new Client(`ws://localhost:${PORT}`);
const create = async (name: string, category = "mixed") =>
  new Player(await sdk().create(ROOM_NAME, { name, category }));
const join = async (code: string, name: string) => new Player(await sdk().joinById(code, { name }));

/** The right answer for the open question, found the way a cheater would have to: not at all. */
const rightOption = (v: RoomView) => {
  const prompt = v.game!.question!.prompt;
  const sample = v.game!.question!.sample?.text;
  const q = BUILT_IN_QUESTIONS.find((x) => x.prompt === prompt && x.sample?.text === sample)!;
  return v.game!.question!.options.indexOf(q.options[q.answer]);
};

describe("quiz rooms", () => {
  it("makes a code friends join with, and needs two players to start", async () => {
    const host = await create("Subash", "languages");
    const v = await host.until((v) => v.players.length === 1);
    expect(v.code).toMatch(/^[A-HJ-NP-Z]{4}$/);
    expect(v.category).toBe("languages");
    expect(v.counts.languages).toBeGreaterThanOrEqual(10);
    expect(v.players[0]).toMatchObject({ name: "Subash", isHost: true, isYou: true });

    host.room.send("start", {});
    await new Promise((r) => setTimeout(r, 100));
    expect(host.oops.at(-1)).toMatch(/at least 2 players/);

    const friend = await join(v.code, "Subash");
    const fv = await friend.until((v) => v.players.length === 2);
    expect(fv.players[1]).toMatchObject({ name: "Subash 2", isHost: false, isYou: true });

    friend.room.send("setCategory", { category: "food" });
    friend.room.send("start", {});
    await new Promise((r) => setTimeout(r, 100));
    expect(friend.oops).toContain("Only the host can start.");
    expect(host.view!.category).toBe("languages");

    await friend.room.leave();
    await host.room.leave();
  });

  it("plays a whole game: faster right answers win, answers stay hidden", async () => {
    const host = await create("Asha", "geography");
    const code = (await host.until((v) => !!v.code)).code;
    const friend = await join(code, "Bimal");
    await host.until((v) => v.players.length === 2);

    host.room.send("start", {});
    await host.until((v) => v.stage === "playing");

    for (let i = 0; i < 10; i++) {
      const ready = await host.until((v) => v.game!.index === i && v.game!.phase !== "reveal");
      expect(ready.game!.category).toBe("geography");
      const open = await host.until((v) => v.game!.index === i && v.game!.phase === "question");
      // Before the reveal, nobody is sent the answer.
      expect(open.game!.answer).toBeNull();
      const right = rightOption(open);
      host.room.send("answer", { index: i, choice: right });
      await new Promise((r) => setTimeout(r, 30));
      friend.room.send("answer", { index: i, choice: (right + 1) % 4 });
      // Everyone answered, so the question closes early.
      const shown = await friend.until((v) => v.game!.index === i && v.game!.phase === "reveal");
      expect(shown.game!.answer).toBe(right);
      expect(shown.game!.scoreboard.find((r) => r.name === "Bimal")!.last!.correct).toBe(false);
    }

    const end = await host.until((v) => v.game?.phase === "finished");
    const board = end.game!.scoreboard;
    expect(board[0]).toMatchObject({ name: "Asha", rank: 1 });
    expect(board[0].score).toBeGreaterThanOrEqual(5000);
    expect(board[1]).toMatchObject({ name: "Bimal", score: 0 });

    // No view sent before a reveal carried the answer or a prompt in "ready".
    for (const v of [...host.seen, ...friend.seen]) {
      if (v.game && v.game.phase === "ready") expect(v.game.question).toBeNull();
      if (v.game && v.game.phase === "question") expect(v.game.answer).toBeNull();
    }

    host.room.send("playAgain", {});
    await host.until((v) => v.stage === "lobby");
    await friend.room.leave();
    await host.room.leave();
  });

  it("one answer each; the question closes on time even if someone never answers", async () => {
    const host = await create("Chandra", "food");
    const code = (await host.until((v) => !!v.code)).code;
    const friend = await join(code, "Dipa");
    await host.until((v) => v.players.length === 2);
    host.room.send("start", {});
    const open = await host.until((v) => v.game?.phase === "question");
    host.room.send("answer", { index: 0, choice: 0 });
    host.room.send("answer", { index: 0, choice: 1 });
    await new Promise((r) => setTimeout(r, 100));
    expect(host.oops).toContain("You already answered.");
    expect(host.view!.game!.myChoice).toBe(0);
    // Dipa sees that Chandra answered, but not what.
    const dv = await friend.until((v) =>
      v.game!.scoreboard.some((r) => r.name === "Chandra" && r.answered),
    );
    expect(dv.game!.scoreboard.find((r) => r.name === "Chandra")!.last).toBeNull();
    // Dipa never answers; time runs out (15 s at 20x speed is 750 ms).
    const shown = await host.until((v) => v.game?.phase === "reveal", 3000);
    expect(shown.game!.scoreboard.find((r) => r.name === "Dipa")!.last).toBeNull();
    expect(open.game!.index).toBe(0);
    await friend.room.leave();
    await host.room.leave();
  });
});
