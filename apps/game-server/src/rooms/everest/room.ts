/**
 * An online Everest expedition: 4 roles, a short join code, bots in any
 * empty role. The table logic (roles, days, bots, timers) lives in
 * @khelghar/everest's EverestTable; this room only connects it to Colyseus.
 *
 * The weather for the whole climb is decided here, with a secure random
 * source, and only the guide's view carries the coming days.
 *
 * Rooms made with { quick: true } are public, so quick play
 * (joinOrCreate) can match strangers into them until the climb starts.
 * Every other room is private: friends join with the code.
 */
import { randomInt } from "node:crypto";
import { type Client, Room } from "@colyseus/core";
import {
  type ClientMessages,
  EverestTable,
  type JoinOptions,
  makeTiming,
  makeWeather,
  SEATS,
  type ServerMessages,
} from "@khelghar/everest";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { listenForReports, sendVoice } from "../../lobby";

/** EVEREST_SPEED=10 makes every timer 10x faster (tests). */
const SPEED = Number(process.env.EVEREST_SPEED ?? 1) || 1;
const RECONNECT_SECONDS = Math.max(1, Math.round(60 / SPEED));

const MESSAGES: (keyof ClientMessages)[] = [
  "takeRole",
  "start",
  "choose",
  "ready",
  "continue",
  "chat",
  "playAgain",
];

const secureRandom = () => randomInt(2 ** 31) / 2 ** 31;

export class EverestRoom extends Room {
  /** Names by session, for voice tickets on reconnect. */
  private talkNames = new Map<string, string>();
  private voiceMode: "private" | "quick" = "private";
  maxClients = SEATS;

  private table!: EverestTable;

  onCreate(options: Partial<JoinOptions> & { quick?: boolean }) {
    listenForReports(this, "everest");
    if (options?.quick) this.voiceMode = "quick";
    const code = claimCode();
    this.roomId = code;
    if (!options?.quick) void this.setPrivate(true);
    this.table = new EverestTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        rng: Math.random,
        weather: (days) => makeWeather(days, secureRandom),
        changed: () => {
          if (this.table?.game) void this.lock();
          else if (this.table) void this.unlock();
          this.sendTables();
        },
        chat: (line) => this.broadcast("chat", line satisfies ServerMessages["chat"]),
        oops: (clientId, text) =>
          this.clients
            .find((c) => c.sessionId === clientId)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        finished: (result, table) => {
          void onGameFinished({
            game: "everest",
            code: table.code,
            rounds: result.days,
            players: result.climbers.map((c) => ({
              seat: c.seat,
              name: c.name,
              kind: c.kind,
              score: c.summited ? result.points : 0,
            })),
            winners: result.climbers.filter((c) => c.summited).map((c) => c.seat),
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
    this.table.join(client.sessionId, options?.name, options?.role);
    client.send("chatHistory", this.table.chatLines satisfies ServerMessages["chatHistory"]);
    this.sendTables();
    this.welcome(client, String(options?.name || "Player"));
  }

  async onDrop(client: Client) {
    this.table.drop(client.sessionId);
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave hands the role to a bot.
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

  /** Each player gets their own view: only the guide sees the forecast. */
  private sendTables() {
    for (const client of this.clients) {
      client.send("table", this.table.viewFor(client.sessionId) satisfies ServerMessages["table"]);
    }
  }

  /** Voice ticket (and table talk) for someone at the table, as lobby games get. */
  private welcome(client: Client, name: string) {
    this.talkNames.set(client.sessionId, name);

    void sendVoice(client, { game: "everest", code: this.roomId, name, mode: this.voiceMode });
  }
}
