/**
 * An online Chariot Pull table. The run (judging pulls, moving the
 * chariot, bots, timers) lives in @khelghar/chariot-pull's ChariotTable;
 * this room connects it to Colyseus and the shared lobby (solo, private
 * room by code, quick play with bots filling in).
 */
import { type Client, Room } from "@colyseus/core";
import {
  ChariotTable,
  type ClientMessages,
  type JoinOptions,
  MAX_TEAM,
  type ServerMessages,
} from "@khelghar/chariot-pull";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

const RECONNECT_SECONDS = 30;
const MESSAGES: (keyof ClientMessages)[] = ["setOptions", "start", "tap", "again"];

export class ChariotPullRoom extends Room {
  maxClients = MAX_TEAM;

  private table!: ChariotTable;
  private lobby!: Lobby;

  async onCreate(options: Partial<JoinOptions>) {
    const code = claimCode();
    this.roomId = code;
    const room = this;
    const game: LobbyGame = {
      get seats() {
        return room.table.options.team;
      },
      humanCount: () => this.table.humanCount(),
      isPlaying: () => this.table.isPlaying(),
      startWithBots: () => this.table.start(null),
      changed: () => this.sendViews(),
    };
    this.table = new ChariotTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        changed: () => this.sendViews(),
        oops: (id, text) =>
          this.clients
            .find((c) => c.sessionId === id)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        started: () => this.lobby?.started(),
        backToWaiting: () => this.lobby?.backToWaiting(),
        lobby: () => this.lobby?.info() ?? null,
        finished: (result, table) => {
          const players = table
            .viewFor(null)
            .seats.flatMap((s, seat) =>
              s
                ? [{ seat, name: s.name, kind: s.kind, score: s.stats.perfect + s.stats.good }]
                : [],
            );
          void onGameFinished({
            game: "chariot-pull",
            code: table.code,
            rounds: 1,
            players,
            // Co-op: everyone wins together, or nobody does.
            winners: result.arrived ? players.map((p) => p.seat) : [],
          }).catch((e) => console.error("saving scores failed", e));
        },
      },
      { code, options: options?.options },
    );
    this.lobby = new Lobby(this, game, "chariot-pull", options);
    await this.lobby.created();
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => this.table.handle(client.sessionId, type, msg));
    }
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    this.table.join(client.sessionId, options?.name);
    const name = this.table.viewFor(client.sessionId).seats.find((s) => s?.isYou)?.name ?? "Player";
    await this.lobby.joined(client, name);
  }

  async onDrop(client: Client) {
    this.table.drop(client.sessionId);
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave gives their spot to a bot.
    }
  }

  async onReconnect(client: Client) {
    this.table.reconnect(client.sessionId);
    const name = this.table.viewFor(client.sessionId).seats.find((s) => s?.isYou)?.name ?? "Player";
    await this.lobby.reconnected(client, name);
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

  private sendViews() {
    if (!this.table) return;
    for (const client of this.clients) {
      client.send("table", this.table.viewFor(client.sessionId) satisfies ServerMessages["table"]);
    }
  }
}
