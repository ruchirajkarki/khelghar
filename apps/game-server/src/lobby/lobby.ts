/**
 * The shared lobby, used by every game's room. One Lobby per room handles:
 *
 * - the three ways in: solo (start at once with bots), private (hidden from
 *   matchmaking, joined by code only) and quick play (matched with strangers;
 *   after QUICK_PLAY_WAIT_MS bots fill the empty seats),
 * - voice chat tickets (LiveKit) for each person who joins,
 * - player reports.
 *
 * A game's room implements LobbyGame (four small methods) and calls the
 * Lobby at a few points. See "Plugging a game into the lobby" in AGENTS.md.
 */
import type { Client, Delayed, Room } from "@colyseus/core";
import {
  isPlayMode,
  type LobbyInfo,
  type LobbyJoinOptions,
  type LobbyServerMessages,
  type PlayMode,
  QUICK_PLAY_WAIT_MS,
  REPORT_REASON_MAX,
  type ReportMessage,
} from "@khelghar/lobby";
import { onPlayerReported } from "../hooks";
import { voiceGrant } from "./voice";

/** What a game's room tells the lobby. */
export interface LobbyGame {
  /** Seats at the table (people plus bots). */
  readonly seats: number;
  /** People (not bots) seated now. */
  humanCount(): number;
  /** Is a game running right now? */
  isPlaying(): boolean;
  /** Put bots in every empty seat and start the game. */
  startWithBots(): void;
  /** The lobby's info changed (e.g. the bot countdown started): resend your table. */
  changed(): void;
}

/** LOBBY_QUICK_WAIT_MS overrides the wait (tests use a short one). */
const QUICK_WAIT =
  Number(process.env.LOBBY_QUICK_WAIT_MS ?? QUICK_PLAY_WAIT_MS) || QUICK_PLAY_WAIT_MS;

export class Lobby {
  readonly mode: PlayMode;
  private botsAt: number | null = null;
  private timer: Delayed | null = null;

  constructor(
    private room: Room,
    private game: LobbyGame,
    private gameName: string,
    options: LobbyJoinOptions | undefined,
  ) {
    this.mode = isPlayMode(options?.mode) ? options.mode : "private";
  }

  /** Call at the end of onCreate, after roomId is set to the room's code. */
  async created() {
    // Only quick-play rooms can be found by matchmaking. Solo and private
    // rooms are joined by code alone.
    if (this.mode !== "quick") await this.room.setPrivate(true);
    await this.room.setMetadata({ mode: this.mode });

    this.room.onMessage("report", (client, msg: Partial<ReportMessage>) => {
      const name = typeof msg?.name === "string" ? msg.name.slice(0, 40) : "";
      const reason = typeof msg?.reason === "string" ? msg.reason.slice(0, REPORT_REASON_MAX) : "";
      if (!name) return;
      void onPlayerReported({
        game: this.gameName,
        code: this.room.roomId,
        mode: this.mode,
        by: client.sessionId,
        name,
        reason,
      }).catch((e) => console.error("saving report failed", e));
    });

    this.room.onMessage("startWithBots", () => {
      if (this.mode === "solo" || this.game.isPlaying()) return;
      this.start();
    });
  }

  /** Call after a person has taken a seat. */
  async joined(client: Client, name: string) {
    client.send(
      "voice",
      (await voiceGrant({
        game: this.gameName,
        code: this.room.roomId,
        identity: client.sessionId,
        name,
        mode: this.mode,
      })) satisfies LobbyServerMessages["voice"],
    );
    this.waitOrStart();
  }

  /** Call after a person comes back from a dropped connection. */
  async reconnected(client: Client, name: string) {
    await this.joined(client, name);
  }

  /** Call after a person has left for good. */
  left() {
    if (this.game.isPlaying()) return;
    if (this.game.humanCount() === 0) this.cancelTimer();
    this.changed();
  }

  /** Call when the game starts, however it started. */
  started() {
    this.cancelTimer();
    // Strangers shouldn't land in the middle of a quick-play game.
    if (this.mode === "quick") void this.room.lock();
    this.changed();
  }

  /** Call when a finished table goes back to waiting for a new game. */
  backToWaiting() {
    if (this.mode === "quick") void this.room.unlock();
    this.waitOrStart();
  }

  info(): LobbyInfo {
    return {
      mode: this.mode,
      code: this.room.roomId,
      seats: this.game.seats,
      humans: this.game.humanCount(),
      botsAt: this.botsAt,
      playing: this.game.isPlaying(),
    };
  }

  dispose() {
    this.cancelTimer();
  }

  // ---------------------------------------------------------------------

  private waitOrStart() {
    if (this.game.isPlaying()) return this.changed();
    const humans = this.game.humanCount();
    if (this.mode === "solo" && humans > 0) return this.start();
    if (this.mode === "quick") {
      if (humans >= this.game.seats) return this.start();
      if (humans > 0 && !this.timer) {
        this.botsAt = Date.now() + QUICK_WAIT;
        this.timer = this.room.clock.setTimeout(() => {
          this.timer = null;
          if (!this.game.isPlaying() && this.game.humanCount() > 0) this.start();
        }, QUICK_WAIT);
      }
    }
    this.changed();
  }

  private start() {
    this.cancelTimer();
    this.game.startWithBots();
    // The game calls started() itself; this covers games that forget.
    if (this.game.isPlaying()) this.started();
  }

  private cancelTimer() {
    this.timer?.clear();
    this.timer = null;
    this.botsAt = null;
  }

  private changed() {
    this.room.broadcast("lobby", this.info() satisfies LobbyServerMessages["lobby"]);
    this.game.changed();
  }
}
