/**
 * An online mask dance-off: two dancers, a short join code, a bot in the
 * empty spot. The table logic (song, countdown, judging taps, bots) lives
 * in @khelghar/mask-dance's DanceOffTable; this room connects it to Colyseus.
 */
import { type Client, Room } from "@colyseus/core";
import {
  type ClientMessages,
  DanceOffTable,
  type JoinOptions,
  SEATS,
  type ServerMessages,
} from "@khelghar/mask-dance";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";

const RECONNECT_SECONDS = 30;
const MESSAGES: (keyof ClientMessages)[] = ["setSong", "start", "taps", "playAgain"];

export class MaskDanceRoom extends Room {
  maxClients = SEATS;

  private table!: DanceOffTable;

  onCreate(options: Partial<JoinOptions>) {
    const code = claimCode();
    this.roomId = code;
    this.table = new DanceOffTable(
      {
        now: () => Date.now(),
        later: (ms, fn) => {
          const t = this.clock.setTimeout(fn, ms);
          return () => t.clear();
        },
        rng: Math.random,
        changed: () => this.sendTables(),
        oops: (clientId, text) =>
          this.clients
            .find((c) => c.sessionId === clientId)
            ?.send("oops", { text } satisfies ServerMessages["oops"]),
        finished: ({ seats, results, winner }) => {
          void onGameFinished({
            game: "mask-dance",
            code,
            rounds: 1,
            players: seats.map((s, i) => ({
              seat: i,
              name: s.name,
              kind: s.kind,
              score: results[i].score,
            })),
            winners: winner === null ? [0, 1] : [winner],
          }).catch((e) => console.error("saving scores failed", e));
        },
      },
      { code, song: options?.song, difficulty: options?.difficulty },
    );
    for (const type of MESSAGES) {
      this.onMessage(type, (client, msg) => this.table.handle(client.sessionId, type, msg));
    }
  }

  onJoin(client: Client, options: Partial<JoinOptions>) {
    this.table.join(client.sessionId, options?.name);
    // Nobody can join mid-song.
    if (this.table.stage === "playing") void this.lock();
    this.sendTables();
  }

  async onDrop(client: Client) {
    this.table.drop(client.sessionId);
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave frees the spot.
    }
  }

  onReconnect(client: Client) {
    this.table.reconnect(client.sessionId);
  }

  onLeave(client: Client) {
    this.table.leave(client.sessionId);
  }

  onDispose() {
    this.table.dispose();
    releaseCode(this.table.code);
  }

  private sendTables() {
    for (const client of this.clients) {
      client.send("table", this.table.viewFor(client.sessionId) satisfies ServerMessages["table"]);
    }
  }
}
