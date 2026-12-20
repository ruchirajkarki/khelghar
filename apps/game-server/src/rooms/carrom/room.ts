/**
 * An online carrom table: 2 or 4 seats, a short join code, bots in any
 * empty seat. The host picks the rules in the lobby (they lock when the
 * match starts). Table logic lives in @khelghar/carrom's CarromTable; this
 * room only connects it to Colyseus.
 *
 * The server is the authority: it runs every shot through the same
 * deterministic physics the browser uses for the replay, and its result is
 * what counts.
 *
 * Ways in come from the shared lobby: private (friends join with the code,
 * the host's rules) and quick play (strangers, standard rules; bots fill in
 * after a wait). Solo carrom runs in the browser, with no server.
 */
import { type Client, Room } from "@colyseus/core";
import {
  CarromTable,
  type ClientMessages,
  type JoinOptions,
  MAX_SEATS,
  makeTiming,
  matchWinners,
  type ServerMessages,
  seatsOfTeam,
} from "@khelghar/carrom";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

/** CARROM_SPEED=10 makes every timer 10x faster (tests). */
const SPEED = Number(process.env.CARROM_SPEED ?? 1) || 1;
const RECONNECT_SECONDS = Math.max(1, Math.round(60 / SPEED));

const MESSAGES: (keyof ClientMessages)[] = [
  "setRules",
  "start",
  "shoot",
  "aim",
  "chat",
  "playAgain",
];

export class CarromRoom extends Room {
  maxClients = MAX_SEATS;

  private table!: CarromTable;
  private lobby!: Lobby;

  async onCreate(options: Partial<JoinOptions>) {
    const code = claimCode();
    this.roomId = code;
    const quick = options?.mode === "quick";
    const table = () => this.table;
    const lobbyGame: LobbyGame = {
      get seats() {
        return table().rules.seats;
      },
      humanCount: () => table().humanCount(),
      isPlaying: () => table().game !== null,
      startWithBots: () => table().startWithBots(),
      changed: () => this.sendTables(),
    };
    this.table = new CarromTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        rng: Math.random,
        changed: () => this.sendTables(),
        started: () => this.lobby?.started(),
        waiting: () => this.lobby?.backToWaiting(),
        lobby: () => this.lobby?.info() ?? null,
        chat: (line) => this.broadcast("chat", line satisfies ServerMessages["chat"]),
        aim: (aim) => {
          const from = this.table.seats[aim.seat]?.clientId;
          for (const c of this.clients) {
            if (c.sessionId !== from) c.send("aim", aim satisfies ServerMessages["aim"]);
          }
        },
        oops: (clientId, text) =>
          this.clients
            .find((c) => c.sessionId === clientId)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        finished: (game, table) => {
          const winners = matchWinners(game).flatMap((w) =>
            game.rules.variant === "classic" ? seatsOfTeam(game.rules, w) : [w],
          );
          void onGameFinished({
            game: "carrom",
            code: table.code,
            rounds: game.board,
            players: game.players.map((p, seat) => ({
              seat,
              name: p.name,
              kind: p.isBot ? "bot" : "human",
              score: game.rules.variant === "classic" ? game.score[seat % 2] : game.score[seat],
            })),
            winners,
          }).catch((e) => console.error("saving scores failed", e));
        },
      },
      { code, rules: options?.rules, quick, timing: makeTiming(SPEED) },
    );
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => this.table.handle(client.sessionId, type, msg));
    }
    this.lobby = new Lobby(this, lobbyGame, "carrom", options);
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
    this.lobby?.dispose();
    releaseCode(this.table.code);
  }

  private sendTables() {
    for (const client of this.clients) {
      client.send("table", this.table.viewFor(client.sessionId) satisfies ServerMessages["table"]);
    }
  }
}
