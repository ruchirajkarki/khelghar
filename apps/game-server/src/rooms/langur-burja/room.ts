/**
 * An online Langur Burja table: 4 seats, a short join code, bots in any
 * empty seat. The table logic (seats, rounds, bots, timers) lives in
 * @khelghar/langur-burja's LbTable; this room only connects it to Colyseus.
 *
 * The server rolls the dice, with a secure random source, only when
 * betting closes, so nobody can fake or foresee a roll.
 */
import { randomInt } from "node:crypto";
import { type Client, Room } from "@colyseus/core";
import {
  type ClientMessages,
  DICE_COUNT,
  FACES,
  type JoinOptions,
  LbTable,
  makeTiming,
  SEATS,
  type ServerMessages,
} from "@khelghar/langur-burja";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { listenForReports, sendVoice } from "../../lobby";

/** LB_SPEED=10 makes every timer 10x faster (tests). */
const SPEED = Number(process.env.LB_SPEED ?? 1) || 1;
const RECONNECT_SECONDS = Math.max(1, Math.round(60 / SPEED));

const MESSAGES: (keyof ClientMessages)[] = [
  "setRounds",
  "start",
  "bet",
  "clearBets",
  "ready",
  "chat",
  "playAgain",
];

export class LangurBurjaRoom extends Room {
  /** Names by session, for voice tickets on reconnect. */
  private talkNames = new Map<string, string>();
  maxClients = SEATS;

  private table!: LbTable;

  onCreate(options: Partial<JoinOptions>) {
    listenForReports(this, "langur-burja");
    const code = claimCode();
    this.roomId = code;
    this.table = new LbTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        rng: Math.random,
        roll: () => Array.from({ length: DICE_COUNT }, () => FACES[randomInt(FACES.length)]),
        changed: () => this.sendTables(),
        chat: (line) => this.broadcast("chat", line satisfies ServerMessages["chat"]),
        oops: (clientId, text) =>
          this.clients
            .find((c) => c.sessionId === clientId)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        finished: (summary, table) => {
          void onGameFinished({
            game: "langur-burja",
            code: table.code,
            rounds: summary.rounds,
            players: summary.standings.map((s) => ({
              seat: Number(s.playerId),
              name: s.name,
              kind: s.isBot ? "bot" : "human",
              score: s.points,
            })),
            winners: summary.standings.filter((s) => s.place === 1).map((s) => Number(s.playerId)),
          }).catch((e) => console.error("saving scores failed", e));
        },
      },
      { code, rounds: options?.rounds, timing: makeTiming(SPEED) },
    );
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => this.table.handle(client.sessionId, type, msg));
    }
  }

  onJoin(client: Client, options: Partial<JoinOptions>) {
    this.table.join(client.sessionId, options?.name);
    client.send("chatHistory", this.table.chatLines satisfies ServerMessages["chatHistory"]);
    this.sendTables();
    this.welcome(client, String(options?.name || "Player"));
  }

  async onDrop(client: Client) {
    this.table.drop(client.sessionId);
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave hands the seat to a bot.
    }
  }

  onReconnect(client: Client) {
    this.welcome(client, this.talkNames.get(client.sessionId) ?? "Player");
    this.table.reconnect(client.sessionId);
    client.send("chatHistory", this.table.chatLines satisfies ServerMessages["chatHistory"]);
  }

  onLeave(client: Client) {
    this.talkNames.delete(client.sessionId);
    this.table.leave(client.sessionId);
  }

  onDispose() {
    this.table.dispose();
    releaseCode(this.table.code);
  }

  /** Everyone sees the same board; only "isYou" and mySeat differ. */
  private sendTables() {
    for (const client of this.clients) {
      client.send("table", this.table.viewFor(client.sessionId) satisfies ServerMessages["table"]);
    }
  }

  /** Voice ticket (and table talk) for someone at the table, as lobby games get. */
  private welcome(client: Client, name: string) {
    this.talkNames.set(client.sessionId, name);

    void sendVoice(client, { game: "langur-burja", code: this.roomId, name, mode: "private" });
  }
}
