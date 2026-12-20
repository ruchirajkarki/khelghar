/**
 * An online paragliding race from Sarangkot. Up to 8 pilots, a short join
 * code, bots on request. Uses the shared lobby, so it also does solo (bots at
 * once) and quick play (strangers, bots fill to 4 if it's quiet).
 *
 * The race logic (inputs, the server's copy of every flight, scores) lives in
 * @khelghar/paragliding's GlideRace; this room only connects it to Colyseus.
 */
import { type Client, Room } from "@colyseus/core";
import type { LobbyJoinOptions } from "@khelghar/lobby";
import {
  type ClientMessages,
  cleanOptions,
  GlideRace,
  type JoinOptions,
  MAX_PLAYERS,
  QUICK_SEATS,
  type ServerMessages,
} from "@khelghar/paragliding";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

const RECONNECT_SECONDS = 30;
const MESSAGES: (keyof ClientMessages)[] = ["start", "setOptions", "input"];

export class ParaglidingRoom extends Room {
  maxClients = MAX_PLAYERS;

  private race!: GlideRace;
  private lobby!: Lobby;
  private readonly lobbyGame: LobbyGame = {
    seats: QUICK_SEATS,
    humanCount: () => this.race.humanCount(),
    isPlaying: () => this.race.isPlaying(),
    startWithBots: () => this.race.startWithBots(QUICK_SEATS),
    changed: () => this.sendViews(),
  };

  async onCreate(options: Partial<JoinOptions>) {
    const code = claimCode();
    this.roomId = code;
    this.race = new GlideRace(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        rng: Math.random,
        changed: () => this.sendViews(),
        oops: (id, text) =>
          this.clients
            .find((c) => c.sessionId === id)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        started: () => this.lobby?.started(),
        finished: (results, race) => {
          void onGameFinished({
            game: "paragliding",
            code: race.code,
            rounds: 1,
            players: results.map((r, i) => ({
              seat: i,
              name: r.name,
              kind: r.isBot ? "bot" : "human",
              score: r.score.total,
            })),
            winners: results.flatMap((r, i) => (r.place === 1 ? [i] : [])),
          }).catch((e) => console.error("saving scores failed", e));
        },
      },
      { code, options: cleanOptions(options?.options) },
    );
    this.lobby = new Lobby(this, this.lobbyGame, "paragliding", options as LobbyJoinOptions);
    await this.lobby.created();
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => this.race.handle(client.sessionId, type, msg));
    }
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    this.race.join(client.sessionId, options?.name);
    await this.lobby.joined(client, this.nameOf(client));
  }

  async onDrop(client: Client) {
    this.race.drop(client.sessionId);
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave removes them.
    }
  }

  async onReconnect(client: Client) {
    this.race.reconnect(client.sessionId);
    await this.lobby.reconnected(client, this.nameOf(client));
  }

  onLeave(client: Client) {
    this.race.leave(client.sessionId);
    this.lobby.left();
  }

  onDispose() {
    this.race.dispose();
    this.lobby.dispose();
    releaseCode(this.race.code);
  }

  private nameOf(client: Client) {
    return this.race.viewFor(client.sessionId).pilots.find((p) => p.isYou)?.name ?? "Pilot";
  }

  private sendViews() {
    if (!this.race) return;
    for (const client of this.clients) {
      client.send("race", this.race.viewFor(client.sessionId) satisfies ServerMessages["race"]);
    }
  }
}
