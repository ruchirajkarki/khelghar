/**
 * An online Lakhe chase table: up to 8 runners, a short join code, bots in
 * any empty place, and the shared lobby (solo, private room, quick play).
 * The table logic (rounds, the clock, bots) lives in @khelghar/lakhe-chase's
 * LakheTable; this room only connects it to Colyseus.
 *
 * The server is the authority: browsers only send their stick and dash, and
 * every runner's position comes from the server's own clock about 20 times
 * a second ("snap"). Nothing in this game is secret, so everyone gets the
 * same snapshot.
 */
import { type Client, Room } from "@colyseus/core";
import {
  type ClientMessages,
  cleanName,
  type JoinOptions,
  LakheTable,
  makeTiming,
  SEATS,
  type ServerMessages,
} from "@khelghar/lakhe-chase";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

/** LC_SPEED=10 makes the waits and rounds 10x shorter (tests). */
const SPEED = Number(process.env.LC_SPEED ?? 1) || 1;
const RECONNECT_SECONDS = Math.max(1, Math.round(60 / SPEED));

const MESSAGES: (keyof ClientMessages)[] = [
  "start",
  "settings",
  "stick",
  "dash",
  "chat",
  "playAgain",
];

export class LakheChaseRoom extends Room {
  maxClients = SEATS;

  private table!: LakheTable;
  private lobby!: Lobby;

  async onCreate(options: Partial<JoinOptions>) {
    const code = claimCode();
    this.roomId = code;
    // Quick play tables use the default rules.
    const settings = options?.mode === "quick" ? undefined : options?.settings;
    this.table = new LakheTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        rng: Math.random,
        changed: () => this.sendTables(),
        snap: (s) => this.broadcast("snap", s satisfies ServerMessages["snap"]),
        chat: (line) => this.broadcast("chat", line satisfies ServerMessages["chat"]),
        oops: (clientId, text) =>
          this.clients
            .find((c) => c.sessionId === clientId)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        started: () => this.lobby?.started(),
        waiting: () => this.lobby?.backToWaiting(),
        finished: (summary, table) => {
          void onGameFinished({
            game: "lakhe-chase",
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
      { code, timing: makeTiming(SPEED), settings: settings ?? undefined },
    );
    const table = this.table;
    const game: LobbyGame = {
      get seats() {
        return table.size;
      },
      humanCount: () => table.humanCount(),
      isPlaying: () => table.isPlaying(),
      startWithBots: () => table.startWithBots(),
      changed: () => this.sendTables(),
    };
    this.lobby = new Lobby(this, game, "lakhe-chase", options);
    await this.lobby.created();
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => this.table.handle(client.sessionId, type, msg));
    }
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    const seat = this.table.join(client.sessionId, cleanName(options?.name));
    client.send("chatHistory", this.table.chatLines satisfies ServerMessages["chatHistory"]);
    this.sendTables();
    await this.lobby.joined(client, this.table.seats[seat]!.name);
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
    if (seat !== null) await this.lobby.reconnected(client, this.table.seats[seat]!.name);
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

  private sendTables() {
    // The table size is a setting here, so the lobby's seat count can change.
    if (this.lobby) this.broadcast("lobby", this.lobby.info());
    for (const client of this.clients) {
      client.send("table", this.table.viewFor(client.sessionId) satisfies ServerMessages["table"]);
    }
  }
}
