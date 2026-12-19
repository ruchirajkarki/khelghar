/**
 * An online Chitwan safari: friends ride the same trail and compare photo
 * albums at the end. The trip logic (judging photos, bots, timers) lives in
 * @khelghar/safari's SafariTrip; this room connects it to Colyseus and the
 * shared lobby (private rooms by code, quick play with bots topping up).
 * Solo safaris run in the browser and never reach the server.
 */
import { Room, type Client } from "@colyseus/core";
import {
  MAX_PLAYERS,
  SafariTrip,
  TABLE_SEATS,
  nepalDateKey,
  type ClientMessages,
  type JoinOptions,
  type ServerMessages,
} from "@khelghar/safari";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

const RECONNECT_SECONDS = 30;
const MESSAGES: (keyof ClientMessages)[] = ["start", "setRules", "shot"];

export class SafariRoom extends Room {
  maxClients = MAX_PLAYERS;

  private trip!: SafariTrip;
  private lobby!: Lobby;

  async onCreate(options: Partial<JoinOptions>) {
    const code = claimCode();
    this.roomId = code;
    this.trip = new SafariTrip(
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
        newSeed: () => Math.random().toString(36).slice(2, 10),
        today: () => nepalDateKey(),
        finished: (results, trip) => {
          void onGameFinished({
            game: "safari",
            code: trip.code,
            rounds: 1,
            players: results.map((r, i) => ({
              seat: i,
              name: r.name,
              kind: r.isBot ? "bot" : "human",
              score: r.total,
            })),
            winners: results.flatMap((r, i) => (r.place === 1 ? [i] : [])),
          }).catch((e) => console.error("saving scores failed", e));
        },
      },
      { code, rules: options?.rules },
    );
    // Quick play fills a jeep of 4 (bots top up); friends can bring up to 8.
    const seats = options?.mode === "quick" ? TABLE_SEATS : MAX_PLAYERS;
    this.maxClients = seats;
    const game: LobbyGame = {
      seats,
      humanCount: () => this.trip.humanCount,
      isPlaying: () => this.trip.isRiding(),
      startWithBots: () => {
        if (this.trip.isRiding()) return;
        this.trip.fillWithBots();
        this.trip.start(null);
      },
      changed: () => this.sendViews(),
    };
    this.lobby = new Lobby(this, game, "safari", options);
    await this.lobby.created();

    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => {
        const wasRiding = this.trip.isRiding();
        this.trip.handle(client.sessionId, type, msg);
        if (!wasRiding && this.trip.isRiding()) this.lobby.started();
      });
    }
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    this.trip.join(client.sessionId, options?.name);
    await this.lobby.joined(client, this.trip.nameOf(client.sessionId));
  }

  async onDrop(client: Client) {
    this.trip.drop(client.sessionId);
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave removes them.
    }
  }

  async onReconnect(client: Client) {
    this.trip.reconnect(client.sessionId);
    await this.lobby.reconnected(client, this.trip.nameOf(client.sessionId));
  }

  onLeave(client: Client) {
    this.trip.leave(client.sessionId);
    this.lobby.left();
  }

  onDispose() {
    this.trip.dispose();
    this.lobby.dispose();
    releaseCode(this.trip.code);
  }

  private sendViews() {
    if (!this.trip) return;
    for (const client of this.clients) {
      client.send("trip", this.trip.viewFor(client.sessionId) satisfies ServerMessages["trip"]);
    }
  }
}
