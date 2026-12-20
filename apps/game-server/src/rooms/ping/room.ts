/**
 * An online ping race: up to 8 friends swing to the same beat for 30
 * seconds. The race logic (judging taps, scoring, the timers) lives in
 * @khelghar/ping's PingRace; this room only connects it to Colyseus.
 */
import { type Client, Room } from "@colyseus/core";
import {
  type ClientMessages,
  type JoinOptions,
  MAX_PLAYERS,
  PingRace,
  type ServerMessages,
} from "@khelghar/ping";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";

const RECONNECT_SECONDS = 30;
const MESSAGES: (keyof ClientMessages)[] = ["start", "tap"];

export class PingRoom extends Room {
  maxClients = MAX_PLAYERS;

  private race!: PingRace;

  onCreate() {
    const code = claimCode();
    this.roomId = code;
    this.race = new PingRace(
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
        finished: (results, race) => {
          void onGameFinished({
            game: "ping",
            code: race.code,
            rounds: 1,
            players: results.map((r, i) => ({
              seat: i,
              name: r.name,
              kind: "human",
              score: r.peakCm,
            })),
            winners: results.flatMap((r, i) => (r.place === 1 ? [i] : [])),
          }).catch((e) => console.error("saving scores failed", e));
        },
      },
      { code },
    );
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => this.race.handle(client.sessionId, type, msg));
    }
  }

  onJoin(client: Client, options: Partial<JoinOptions>) {
    this.race.join(client.sessionId, options?.name);
  }

  async onDrop(client: Client) {
    this.race.drop(client.sessionId);
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave removes them.
    }
  }

  onReconnect(client: Client) {
    this.race.reconnect(client.sessionId);
  }

  onLeave(client: Client) {
    this.race.leave(client.sessionId);
  }

  onDispose() {
    this.race.dispose();
    releaseCode(this.race.code);
  }

  private sendViews() {
    for (const client of this.clients) {
      client.send("race", this.race.viewFor(client.sessionId) satisfies ServerMessages["race"]);
    }
  }
}
