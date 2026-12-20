/**
 * An online "drop the pin on Nepal" race. Everyone gets the same places in
 * the same order with the same clock; the server keeps the answers, checks
 * every pin and scores it. The rules and the table are in @khelghar/map-pin.
 *
 * Ways in come from the shared lobby: private (a room code for friends; the
 * host picks the rules), quick play (matched with strangers on the standard
 * rules; bots top up to 4 after a short wait) and solo (you and 3 bots).
 */
import { type Client, type Delayed, Room } from "@colyseus/core";
import {
  BOT_NAMES,
  botPin,
  type ClientMessages,
  cleanSettings,
  DEFAULT_SETTINGS,
  type JoinOptions,
  type LonLat,
  MAX_SEATS,
  MapPinRace,
  REVEAL_MS,
  type ServerMessages,
} from "@khelghar/map-pin";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

/** MAP_PIN_SPEED=10 makes every timer 10x faster (tests). */
const SPEED = Number(process.env.MAP_PIN_SPEED ?? 1) || 1;
const RECONNECT_SECONDS = Math.max(1, Math.round(60 / SPEED));
/** When everyone has pinned, wait this long before showing the answer. */
const ALL_IN_MS = 400 / SPEED;
const SHOW_ANSWER_MS = REVEAL_MS / SPEED;
/** Quick play and "start with bots" fill the table up to this many players. */
const BOT_TABLE = 4;
const NAME_MAX = 16;

function cleanName(x: unknown) {
  return typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, NAME_MAX) : "";
}

export class MapPinRoom extends Room {
  maxClients = MAX_SEATS;

  private race = new MapPinRace();
  private seatOf = new Map<string, number>();
  private timers: Delayed[] = [];
  private botMiss = new Map<number, number>();
  private games = 0;
  private lobby!: Lobby;
  private game!: LobbyGame;

  async onCreate(options: Partial<JoinOptions>) {
    this.roomId = claimCode();
    this.race.settings = cleanSettings({ ...DEFAULT_SETTINGS, ...(options?.settings ?? {}) });
    const quick = options?.mode === "quick";
    if (quick) this.race.settings = { ...DEFAULT_SETTINGS };
    this.game = {
      seats: quick ? BOT_TABLE : MAX_SEATS,
      humanCount: () => this.race.players.filter((p) => p.kind === "human" && p.connected).length,
      isPlaying: () => this.race.stage === "pinning" || this.race.stage === "reveal",
      startWithBots: () => this.start(true),
      changed: () => this.sendTables(),
    };
    this.lobby = new Lobby(this, this.game, "map-pin", options);
    await this.lobby.created();

    this.onMessage("pin", (client, msg: Partial<ClientMessages["pin"]>) => {
      const seat = this.seatOf.get(client.sessionId);
      if (seat === undefined) return;
      const at = msg?.at;
      if (!Array.isArray(at) || at.length !== 2) return;
      if (!this.race.pin(seat, [Number(at[0]), Number(at[1])], Date.now())) {
        if (this.race.stage === "pinning" && !this.race.hasPinned(seat)) {
          this.oops(client, "Drop your pin inside Nepal.");
        }
        return;
      }
      this.afterPin();
    });

    this.onMessage("settings", (client, msg: Partial<ClientMessages["settings"]>) => {
      if (!this.isHost(client) || this.lobby.mode === "quick") return;
      if (this.race.stage !== "lobby" && this.race.stage !== "finished") return;
      this.race.setSettings(cleanSettings({ ...this.race.settings, ...(msg ?? {}) }));
      this.sendTables();
    });

    this.onMessage("start", (client) => {
      if (!this.isHost(client)) return this.oops(client, "Only the host can start.");
      if (this.race.stage !== "lobby") return;
      this.start(false);
    });

    this.onMessage("again", (client) => {
      if (!this.isHost(client) || this.race.stage !== "finished") return;
      this.backToLobby();
    });
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    const name = this.uniqueName(cleanName(options?.name) || "Player");
    const p = this.race.addPlayer(name, "human");
    if (!p) throw new Error("This table is full.");
    this.seatOf.set(client.sessionId, p.seat);
    this.sendTables();
    await this.lobby.joined(client, name);
  }

  async onDrop(client: Client) {
    const p = this.playerOf(client);
    if (!p) return;
    p.connected = false;
    this.afterPin(); // they may have been the last one we were waiting for
    this.sendTables();
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave handles the seat.
    }
  }

  async onReconnect(client: Client) {
    const p = this.playerOf(client);
    if (!p) return;
    p.connected = true;
    this.sendTables();
    await this.lobby.reconnected(client, p.name);
  }

  onLeave(client: Client) {
    const p = this.playerOf(client);
    this.seatOf.delete(client.sessionId);
    if (!p) return;
    if (this.race.stage === "lobby") {
      this.race.removePlayer(p.seat);
    } else {
      // Keep their score on the board; they just stop pinning.
      p.connected = false;
      this.afterPin();
    }
    this.lobby.left();
    this.sendTables();
  }

  onDispose() {
    this.clearTimers();
    this.lobby.dispose();
    releaseCode(this.roomId);
  }

  // ---- game flow -------------------------------------------------------

  private start(withBots: boolean) {
    if (this.race.stage !== "lobby" && this.race.stage !== "finished") return;
    if (this.race.stage === "finished") this.race.reset();
    if (withBots || this.lobby.mode === "solo") {
      const taken = new Set(this.race.players.map((p) => p.name));
      const names = BOT_NAMES.filter((n) => !taken.has(n));
      while (this.race.players.length < BOT_TABLE && names.length) {
        const bot = this.race.addPlayer(names.shift()!, "bot");
        if (bot) this.botMiss.set(bot.seat, 30 + Math.random() * 50);
      }
    }
    this.games++;
    this.race.start(`${this.roomId}:${this.games}:${Math.random()}`, Date.now());
    this.lobby.started();
    this.openedRound();
  }

  /** A place just opened: set its clock and let the bots think. */
  private openedRound() {
    this.clearTimers();
    const ms = this.race.endsAt - Date.now();
    this.later(ms, () => this.close());
    const target = this.race.current();
    if (target) {
      for (const p of this.race.players) {
        if (p.kind !== "bot") continue;
        const miss = this.botMiss.get(p.seat) ?? 50;
        const think = (1500 + Math.random() * this.race.settings.seconds * 600) / SPEED;
        this.later(Math.min(think, ms - 200), () => {
          if (this.race.current()?.id !== target.id) return;
          if (this.race.pin(p.seat, botPin(target, Math.random, miss), Date.now())) this.afterPin();
        });
      }
    }
    this.sendTables();
  }

  private afterPin() {
    if (this.race.stage !== "pinning") return this.sendTables();
    if (this.race.allPinned()) {
      this.clearTimers();
      this.later(ALL_IN_MS, () => this.close());
    }
    this.sendTables();
  }

  private close() {
    if (this.race.stage !== "pinning") return;
    this.clearTimers();
    this.race.closeRound(Date.now());
    this.later(SHOW_ANSWER_MS, () => this.next());
    this.sendTables();
  }

  private next() {
    if (this.race.stage !== "reveal") return;
    this.race.openNext(Date.now());
    if (!this.race.current()) return this.finished();
    this.openedRound();
  }

  private finished() {
    this.clearTimers();
    const winners = this.race.winners();
    void onGameFinished({
      game: "map-pin",
      code: this.roomId,
      rounds: this.race.targets.length,
      players: this.race.players.map((p) => ({
        seat: p.seat,
        name: p.name,
        kind: p.kind,
        score: p.total,
      })),
      winners,
    });
    this.sendTables();
  }

  private backToLobby() {
    this.clearTimers();
    // People who left for good, and bots, give their seats back.
    for (const p of [...this.race.players]) {
      if (p.kind === "bot" || ![...this.seatOf.values()].includes(p.seat))
        this.race.removePlayer(p.seat);
    }
    this.race.reset();
    this.lobby.backToWaiting();
    this.sendTables();
  }

  // ---- helpers ---------------------------------------------------------

  private isHost(client: Client) {
    return this.seatOf.get(client.sessionId) === this.race.host();
  }

  private playerOf(client: Client) {
    const seat = this.seatOf.get(client.sessionId);
    return seat === undefined ? undefined : this.race.player(seat);
  }

  private uniqueName(name: string) {
    const taken = new Set(this.race.players.map((p) => p.name));
    if (!taken.has(name)) return name;
    for (let i = 2; ; i++)
      if (!taken.has(`${name} ${i}`)) return `${name} ${i}`.slice(0, NAME_MAX + 3);
  }

  private later(ms: number, fn: () => void) {
    this.timers.push(this.clock.setTimeout(fn, Math.max(0, ms)));
  }

  private clearTimers() {
    for (const t of this.timers) t.clear();
    this.timers = [];
  }

  private oops(client: Client, text: string) {
    client.send("oops", { text } satisfies ServerMessages["oops"]);
  }

  private sendTables() {
    if (!this.lobby) return;
    const lobby = this.lobby.info();
    for (const client of this.clients) {
      const seat = this.seatOf.get(client.sessionId);
      if (seat === undefined) continue;
      client.send("table", {
        ...this.race.viewFor(seat),
        lobby,
        sentAt: Date.now(),
      } satisfies ServerMessages["table"]);
    }
  }
}

export type { LonLat };
