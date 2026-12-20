/**
 * An online Mokshapat table: up to 4 tokens, a short join code, bots in any
 * seat people don't take. The table logic (seats, house rules, turns, bots,
 * timers) lives in @khelghar/mokshapat's MokshapatTable; this room only
 * connects it to Colyseus.
 *
 * The server rolls the die with a secure random source, so nobody can fake
 * a roll. Ways in come from the shared lobby: solo (bots take the other
 * seats at once), private (friends join with the code, host's house rules)
 * and quick play (strangers, standard rules; bots fill in after a wait).
 */
import { randomInt } from "node:crypto";
import { type Client, Room } from "@colyseus/core";
import {
  type ClientMessages,
  type JoinOptions,
  MokshapatTable,
  makeTiming,
  SEATS,
  type ServerMessages,
} from "@khelghar/mokshapat";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

/** MOKSHAPAT_SPEED=10 makes every timer 10x faster (tests). */
const SPEED = Number(process.env.MOKSHAPAT_SPEED ?? 1) || 1;
const RECONNECT_SECONDS = Math.max(1, Math.round(60 / SPEED));

const MESSAGES: (keyof ClientMessages)[] = ["setOptions", "start", "roll", "chat", "playAgain"];

export class MokshapatRoom extends Room {
  maxClients = SEATS;

  private table!: MokshapatTable;
  private lobby!: Lobby;

  async onCreate(options: Partial<JoinOptions>) {
    const code = claimCode();
    this.roomId = code;
    const quick = options?.mode === "quick";
    const table = () => this.table;
    const lobbyGame: LobbyGame = {
      // The lobby waits for as many people as the table has tokens.
      get seats() {
        return table().options.players;
      },
      humanCount: () => table().seats.filter((s) => s?.kind === "human").length,
      isPlaying: () => table().game !== null,
      startWithBots: () => table().startWithBots(),
      changed: () => this.sendTables(),
    };
    this.table = new MokshapatTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        rng: Math.random,
        roll: () => 1 + randomInt(6),
        changed: () => this.sendTables(),
        started: () => this.lobby?.started(),
        waiting: () => this.lobby?.backToWaiting(),
        lobby: () => this.lobby?.info() ?? null,
        chat: (line) => this.broadcast("chat", line satisfies ServerMessages["chat"]),
        oops: (clientId, text) =>
          this.clients
            .find((c) => c.sessionId === clientId)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        finished: (summary, table) => {
          void onGameFinished({
            game: "mokshapat",
            code: table.code,
            rounds: summary.rolls,
            players: summary.standings.map((s) => ({
              seat: Number(s.playerId),
              name: s.name,
              kind: s.isBot ? "bot" : "human",
              score: s.pos,
            })),
            winners: summary.standings.filter((s) => s.place === 1).map((s) => Number(s.playerId)),
          }).catch((e) => console.error("saving scores failed", e));
        },
      },
      { code, options: options?.options, quick, timing: makeTiming(SPEED) },
    );
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => this.table.handle(client.sessionId, type, msg));
    }
    this.lobby = new Lobby(this, lobbyGame, "mokshapat", options);
    await this.lobby.created();
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    const seat = this.table.join(client.sessionId, options?.name);
    client.send("chatHistory", this.table.chatLines satisfies ServerMessages["chatHistory"]);
    this.sendTables();
    await this.lobby.joined(client, this.table.seats[seat]!.name);
  }

  async onDrop(client: Client) {
    this.table.drop(client.sessionId);
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave hands the token to a bot.
    }
  }

  async onReconnect(client: Client) {
    this.table.reconnect(client.sessionId);
    client.send("chatHistory", this.table.chatLines satisfies ServerMessages["chatHistory"]);
    const seat = this.table.seatOf(client.sessionId);
    if (seat !== null) await this.lobby.reconnected(client, this.table.seats[seat]!.name);
  }

  onLeave(client: Client) {
    this.table.leave(client.sessionId);
    this.lobby.left();
  }

  onDispose() {
    this.table.dispose();
    this.lobby?.dispose();
    releaseCode(this.table.code);
  }

  /** Everyone sees the same board; only isYou and mySeat differ. */
  private sendTables() {
    for (const client of this.clients) {
      client.send("table", this.table.viewFor(client.sessionId) satisfies ServerMessages["table"]);
    }
  }
}
