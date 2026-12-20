/**
 * An online Holi colour battle: two teams of 2 to 4, bots in every empty
 * slot. The table logic (seats, bots, the fixed-tick match) lives in
 * @khelghar/holi's HoliTable; this room connects it to Colyseus and to the
 * shared lobby (solo, private room with a code, quick play).
 *
 * The server is the authority: it runs every tick of the match (movement,
 * balloons, the paint grid, dizziness) and sends everyone the same snapshot.
 * Browsers only send their controls.
 *
 * In a private room a friend who arrives mid-match takes over a bot.
 */
import { type Client, Room } from "@colyseus/core";
import {
  type ClientMessages,
  HoliTable,
  type JoinOptions,
  makeTiming,
  SEATS,
  type ServerMessages,
} from "@khelghar/holi";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

/** HOLI_SPEED=10 makes the match run 10x faster (tests). */
const SPEED = Number(process.env.HOLI_SPEED ?? 1) || 1;
/** HOLI_MATCH_SECONDS shortens matches (tests). */
const MATCH_SECONDS = Number(process.env.HOLI_MATCH_SECONDS ?? 180) || 180;
const RECONNECT_SECONDS = 30;

const MESSAGES: (keyof ClientMessages)[] = [
  "setTeam",
  "setSize",
  "start",
  "input",
  "chat",
  "playAgain",
];

export class HoliRoom extends Room {
  maxClients = SEATS;

  private table!: HoliTable;
  /** Solo, private room or quick play (the shared lobby). */
  private lobby!: Lobby;

  async onCreate(options: Partial<JoinOptions>) {
    const code = claimCode();
    this.roomId = code;
    const table = (this.table = new HoliTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        rng: Math.random,
        changed: () => {
          // Quick-play rooms are locked and unlocked by the lobby. Elsewhere a
          // friend may take over a bot mid-match, so lock only when full.
          if (this.lobby?.mode === "private") {
            if (table.hasRoom()) void this.unlock();
            else void this.lock();
          } else if (this.lobby?.mode === "solo") {
            void this.lock();
          }
          this.sendTables();
        },
        snap: (s) => this.broadcast("snap", s satisfies ServerMessages["snap"]),
        grid: (clientId, sync) => {
          if (clientId === null) this.broadcast("grid", sync satisfies ServerMessages["grid"]);
          else this.clients.find((c) => c.sessionId === clientId)?.send("grid", sync);
        },
        chat: (line) => this.broadcast("chat", line satisfies ServerMessages["chat"]),
        oops: (clientId, text) =>
          this.clients
            .find((c) => c.sessionId === clientId)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        started: () => this.lobby?.started(),
        backToLobby: () => this.lobby?.backToWaiting(),
        finished: (result, t) => {
          void onGameFinished({
            game: "holi",
            code: t.code,
            rounds: 1,
            players: result.players.map((p) => ({
              seat: p.seat,
              name: p.name,
              kind: p.kind,
              score: Math.round(result.coverage[p.team] * 100),
            })),
            winners:
              result.winner === "draw"
                ? []
                : result.players.filter((p) => p.team === result.winner).map((p) => p.seat),
          }).catch((e) => console.error("saving scores failed", e));
        },
      },
      {
        code,
        quick: options?.mode === "quick",
        teamSize: options?.teamSize,
        timing: makeTiming(SPEED, { matchSeconds: MATCH_SECONDS }),
      },
    ));
    const game: LobbyGame = {
      get seats() {
        return table.capacity;
      },
      humanCount: () => table.humanCount(),
      isPlaying: () => table.stage === "playing",
      startWithBots: () => table.start(),
      changed: () => this.sendTables(),
    };
    this.lobby = new Lobby(this, game, "holi", options);
    await this.lobby.created();
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => this.table.handle(client.sessionId, type, msg));
    }
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    const seat = this.table.join(client.sessionId, options?.name, options?.team);
    client.send("chatHistory", this.table.chatLines satisfies ServerMessages["chatHistory"]);
    this.sendTables();
    await this.lobby.joined(client, this.table.seats[seat]!.name);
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
    if (!this.table) return;
    for (const client of this.clients) {
      client.send("table", this.table.viewFor(client.sessionId) satisfies ServerMessages["table"]);
    }
  }
}
