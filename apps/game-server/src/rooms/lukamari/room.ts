/**
 * An online lukamari courtyard: 4 places, a short join code, bots in any
 * empty place. The table logic (rounds, timers, bots) lives in
 * @khelghar/lukamari's LukamariTable; this room connects it to Colyseus and
 * the shared lobby (private rooms by code, quick play with bots topping up,
 * voice chat). Solo games run in the browser and never reach the server.
 *
 * Each player is sent only their own view, so the seeker's browser never
 * learns which props are players.
 */
import { type Client, Room } from "@colyseus/core";
import {
  type ClientMessages,
  type JoinOptions,
  LukamariTable,
  makeTiming,
  SEATS,
  type ServerMessages,
} from "@khelghar/lukamari";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

/** LK_SPEED=10 makes every timer 10x faster (tests). */
const SPEED = Number(process.env.LK_SPEED ?? 1) || 1;
const RECONNECT_SECONDS = Math.max(1, Math.round(60 / SPEED));

const MESSAGES: (keyof ClientMessages)[] = ["start", "hide", "guess", "sneak", "chat", "playAgain"];

export class LukamariRoom extends Room {
  maxClients = SEATS;

  private table!: LukamariTable;
  private lobby!: Lobby;

  async onCreate(options: Partial<JoinOptions>) {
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
    const game: LobbyGame = {
      seats: SEATS,
      humanCount: () => this.table.humanCount,
      isPlaying: () => this.table.isPlaying(),
      startWithBots: () => this.table.startNow(),
      changed: () => this.sendTables(),
    };
    this.lobby = new Lobby(this, game, "lukamari", options);
    await this.lobby.created();

    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => {
        const wasPlaying = this.table.isPlaying();
        this.table.handle(client.sessionId, type, msg);
        if (!wasPlaying && this.table.isPlaying()) this.lobby.started();
        if (wasPlaying && !this.table.isPlaying()) this.lobby.backToWaiting();
      });
    }
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    const seat = this.table.join(client.sessionId, options?.name);
    client.send("chatHistory", this.table.chatLines satisfies ServerMessages["chatHistory"]);
    this.sendTables();
    await this.lobby.joined(client, this.table.seats[seat]?.name ?? "Player");
  }

  async onDrop(client: Client) {
    this.table.drop(client.sessionId);
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave hands the place to a bot.
    }
  }

  async onReconnect(client: Client) {
    this.table.reconnect(client.sessionId);
    client.send("chatHistory", this.table.chatLines satisfies ServerMessages["chatHistory"]);
    const seat = this.table.seatOf(client.sessionId);
    await this.lobby.reconnected(
      client,
      (seat !== null && this.table.seats[seat]?.name) || "Player",
    );
  }

  onLeave(client: Client) {
    this.table.leave(client.sessionId);
    this.lobby.left();
  }

  onDispose() {
    this.table.dispose();
    this.lobby.dispose();
    releaseCode(this.table.code);
  }

  /** Each player gets their own view: the seeker sees props, never names. */
  private sendTables() {
    if (!this.table) return;
    for (const client of this.clients) {
      client.send("table", this.table.viewFor(client.sessionId) satisfies ServerMessages["table"]);
    }
  }
}
