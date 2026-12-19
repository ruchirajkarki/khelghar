/**
 * An online lukamari courtyard: 4 places, a short join code, bots in any
 * empty place. The table logic (rounds, timers, bots) lives in
 * @khelghar/lukamari's LukamariTable; this room only connects it to Colyseus.
 *
 * Each player is sent only their own view, so the seeker's browser never
 * learns which props are players.
 */
import { Room, type Client } from "@colyseus/core";
import {
  LukamariTable,
  SEATS,
  makeTiming,
  type ClientMessages,
  type JoinOptions,
  type ServerMessages,
} from "@khelghar/lukamari";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";

/** LK_SPEED=10 makes every timer 10x faster (tests). */
const SPEED = Number(process.env.LK_SPEED ?? 1) || 1;
const RECONNECT_SECONDS = Math.max(1, Math.round(60 / SPEED));

const MESSAGES: (keyof ClientMessages)[] = ["start", "hide", "guess", "sneak", "chat", "playAgain"];

export class LukamariRoom extends Room {
  maxClients = SEATS;

  private table!: LukamariTable;

  onCreate() {
    const code = claimCode();
    this.roomId = code;
    this.table = new LukamariTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        rng: Math.random,
        changed: () => this.sendTables(),
        chat: (line) => this.broadcast("chat", line satisfies ServerMessages["chat"]),
        oops: (clientId, text) =>
          this.clients
            .find((c) => c.sessionId === clientId)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        finished: (summary, table) => {
          void onGameFinished({
            game: "lukamari",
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
      { code, timing: makeTiming(SPEED) },
    );
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => this.table.handle(client.sessionId, type, msg));
    }
  }

  onJoin(client: Client, options: Partial<JoinOptions>) {
    this.table.join(client.sessionId, options?.name);
    client.send("chatHistory", this.table.chatLines satisfies ServerMessages["chatHistory"]);
    this.sendTables();
  }

  async onDrop(client: Client) {
    this.table.drop(client.sessionId);
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave hands the place to a bot.
    }
  }

  onReconnect(client: Client) {
    this.table.reconnect(client.sessionId);
    client.send("chatHistory", this.table.chatLines satisfies ServerMessages["chatHistory"]);
  }

  onLeave(client: Client) {
    this.table.leave(client.sessionId);
  }

  onDispose() {
    this.table.dispose();
    releaseCode(this.table.code);
  }

  /** Each player gets their own view: the seeker sees props, never names. */
  private sendTables() {
    for (const client of this.clients) {
      client.send("table", this.table.viewFor(client.sessionId) satisfies ServerMessages["table"]);
    }
  }
}
