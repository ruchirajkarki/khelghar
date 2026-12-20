/**
 * An online dandi biyo table: 2 to 4 players take turns to bat while the
 * others field. Solo, private rooms and quick play come from the shared
 * lobby; bots fill empty seats when asked. The table logic (turns, bots,
 * timers, catches, throws) lives in @khelghar/dandi-biyo's DandiTable, and
 * the randomness is decided here on the server.
 */
import { type Client, Room } from "@colyseus/core";
import {
  type ClientMessages,
  cleanName,
  DandiTable,
  type JoinOptions,
  makeTiming,
  SEATS,
  type ServerMessages,
} from "@khelghar/dandi-biyo";
import type { LobbyInfo } from "@khelghar/lobby";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

/** DANDI_SPEED=10 makes every timer 10x faster (tests). */
const SPEED = Number(process.env.DANDI_SPEED ?? 1) || 1;
const RECONNECT_SECONDS = 30;

const MESSAGES: (keyof ClientMessages)[] = [
  "setOptions",
  "addBot",
  "removeBot",
  "start",
  "launch",
  "field",
  "throw",
  "guard",
  "strike",
  "playAgain",
];

export class DandiBiyoRoom extends Room {
  maxClients = SEATS;

  private table!: DandiTable;
  private lobby!: Lobby;
  private readonly lobbyGame: LobbyGame = {
    seats: SEATS,
    humanCount: () => this.table.humanCount(),
    isPlaying: () => this.table.isPlaying,
    startWithBots: () => this.table.startWithBots(),
    changed: () => this.sendTables(),
  };

  async onCreate(options: Partial<JoinOptions>) {
    const code = claimCode();
    this.roomId = code;
    this.table = new DandiTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        rng: Math.random,
        changed: () => this.sendTables(),
        oops: (id, text) =>
          this.clients
            .find((c) => c.sessionId === id)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        started: () => this.lobby?.started(),
        finished: (result, table) => {
          void onGameFinished({
            game: "dandi-biyo",
            code: table.code,
            rounds: result.innings,
            players: result.players.map((p) => ({
              seat: p.seat,
              name: p.name,
              kind: p.kind,
              score: p.total,
            })),
            winners: result.winners,
          }).catch((e) => console.error("saving scores failed", e));
        },
      },
      { code, options: options?.options, timing: makeTiming(SPEED) },
    );
    this.lobby = new Lobby(this, this.lobbyGame, "dandi-biyo", options);
    await this.lobby.created();
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => {
        const wasFinished = this.table.game?.phase === "finished";
        this.table.handle(client.sessionId, type, msg as never);
        // Back from the scores to the lobby: let quick play find this table again.
        if (type === "playAgain" && wasFinished && !this.table.game) this.lobby.backToWaiting();
      });
    }
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    this.table.join(client.sessionId, cleanName(options?.name) || "Player");
    await this.lobby.joined(client, this.table.nameOf(client.sessionId) ?? "Player");
  }

  async onDrop(client: Client) {
    this.table.drop(client.sessionId);
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave hands the seat to a bot.
    }
  }

  async onReconnect(client: Client) {
    this.table.reconnect(client.sessionId);
    await this.lobby.reconnected(client, this.table.nameOf(client.sessionId) ?? "Player");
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
    if (!this.table || !this.lobby) return;
    const lobby: LobbyInfo = this.lobby.info();
    for (const client of this.clients) {
      client.send("table", {
        ...this.table.viewFor(client.sessionId),
        lobby,
      } satisfies ServerMessages["table"] & { lobby: LobbyInfo });
    }
  }
}
