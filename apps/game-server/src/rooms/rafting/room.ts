/**
 * An online raft: 4 paddles, bots in any empty seat. Joined through the
 * shared lobby: a private raft with a code, or quick play with strangers.
 * The table (seats, fixed-step physics, bots) lives in @khelghar/rafting's
 * RaftTable; this room connects it to Colyseus and runs its 20 Hz loop.
 *
 * Players only send strokes and pulls; the raft's path is worked out here,
 * so everyone sees the same river and nobody can steer for someone else.
 */
import { type Client, Room } from "@colyseus/core";
import type { LobbyJoinOptions } from "@khelghar/lobby";
import {
  type ClientMessages,
  type JoinOptions,
  makeTiming,
  RaftTable,
  SEATS,
  type ServerMessages,
} from "@khelghar/rafting";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

/** RAFT_SPEED=10 makes the countdown 10x shorter (tests). */
const SPEED = Number(process.env.RAFT_SPEED ?? 1) || 1;
const RECONNECT_SECONDS = Math.max(1, Math.round(60 / SPEED));

const MESSAGES: (keyof ClientMessages)[] = [
  "setGrade",
  "start",
  "stroke",
  "pull",
  "chat",
  "playAgain",
];

export class RaftingRoom extends Room {
  maxClients = SEATS;

  private table!: RaftTable;
  private lobby!: Lobby;
  private readonly lobbyGame: LobbyGame = {
    seats: SEATS,
    humanCount: () => this.table.humanCount(),
    isPlaying: () => this.table.isPlaying(),
    startWithBots: () => this.table.startRun(),
    changed: () => this.sendTables(),
  };

  async onCreate(options: Partial<JoinOptions & LobbyJoinOptions>) {
    const code = claimCode();
    this.roomId = code;
    this.table = new RaftTable(
      {
        now: () => Date.now(),
        every: (ms, fn) => {
          const t = this.clock.setInterval(fn, ms);
          return () => t.clear();
        },
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        rng: Math.random,
        changed: () => this.sendTables(),
        snap: (s) => this.broadcast("snap", s satisfies ServerMessages["snap"]),
        chat: (line) => this.broadcast("chat", line satisfies ServerMessages["chat"]),
        started: () => this.lobby.started(),
        backToLobby: () => this.lobby.backToWaiting(),
        oops: (clientId, text) =>
          this.clients
            .find((c) => c.sessionId === clientId)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        finished: (result, table) => {
          void onGameFinished({
            game: "rafting",
            code: table.code,
            rounds: 1,
            players: result.seats.map((s, seat) => ({
              seat,
              name: s.name,
              kind: s.kind,
              // Co-op: everyone shares the run time; lower is better.
              score: Math.round(result.time * 10) / 10,
            })),
            winners: result.medal === "none" ? [] : result.seats.map((_, i) => i),
          }).catch((e) => console.error("saving scores failed", e));
        },
      },
      { code, grade: options?.grade, timing: makeTiming(SPEED) },
    );
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => this.table.handle(client.sessionId, type, msg));
    }
    this.lobby = new Lobby(this, this.lobbyGame, "rafting", options);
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
      // Didn't come back in time: onLeave hands the paddle to a bot.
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
    for (const client of this.clients) {
      client.send("table", this.table.viewFor(client.sessionId) satisfies ServerMessages["table"]);
    }
  }
}
