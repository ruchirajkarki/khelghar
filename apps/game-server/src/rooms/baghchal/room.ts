/**
 * An online Baghchal table: two seats (tigers and goats). The server is the
 * authority: it checks every move with @khelghar/baghchal's rules.
 *
 * Ways in come from the shared lobby: solo (the computer takes the other
 * side at once), private (a friend joins with the code) and quick play
 * (matched with a stranger, or the computer after a short wait).
 */
import { type Client, type Delayed, Room } from "@colyseus/core";
import {
  applyMove,
  type BaghchalTable,
  bestMove,
  createInitialState,
  type GameState,
  isLegal,
  type JoinOptions,
  LEVELS,
  type Level,
  type Move,
  type ServerMessages,
  type Side,
  type SideView,
} from "@khelghar/baghchal";
import { claimCode, releaseCode } from "../../codes";
import { onGameFinished } from "../../hooks";
import { Lobby, type LobbyGame } from "../../lobby";

/** BAGHCHAL_SPEED=10 makes every timer 10x faster (tests). */
const SPEED = Number(process.env.BAGHCHAL_SPEED ?? 1) || 1;
const BOT_THINK_MS = Math.round(700 / SPEED);
const RECONNECT_SECONDS = Math.max(1, Math.round(60 / SPEED));
const NAME_MAX = 16;

interface Seat {
  name: string;
  kind: "human" | "bot";
  sessionId: string | null;
  connected: boolean;
}

const SIDES: Side[] = ["tiger", "goat"];

function cleanName(x: unknown) {
  return typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, NAME_MAX) : "";
}

export class BaghchalRoom extends Room {
  maxClients = 2;

  private seats: Record<Side, Seat | null> = { tiger: null, goat: null };
  private gs: GameState = createInitialState();
  private lastMove: Move | null = null;
  private playing = false;
  private level: Level = "medium";
  private wantSide: Side | "random" = "random";
  private botTimer: Delayed | null = null;
  private lobby!: Lobby;

  private readonly game: LobbyGame = {
    seats: 2,
    humanCount: () => SIDES.filter((s) => this.seats[s]?.kind === "human").length,
    isPlaying: () => this.playing,
    startWithBots: () => this.start(),
    changed: () => this.sendTables(),
  };

  async onCreate(options: Partial<JoinOptions>) {
    const code = claimCode();
    this.roomId = code;
    if (LEVELS.some((l) => l.id === options?.level)) this.level = options!.level!;
    if (options?.side === "tiger" || options?.side === "goat") this.wantSide = options.side;
    this.lobby = new Lobby(this, this.game, "baghchal", options);
    await this.lobby.created();

    this.onMessage("move", (client, msg: { move?: Move }) => {
      const side = this.sideOf(client);
      if (!this.playing || !side) return;
      if (this.gs.turn !== side) return this.oops(client, "Wait for your turn.");
      const move = msg?.move;
      if (!move || typeof move !== "object" || !isLegal(this.gs, move)) {
        return this.oops(client, "That move isn't allowed.");
      }
      this.play(move);
    });

    this.onMessage("playAgain", (client) => {
      if (this.playing || !this.sideOf(client)) return;
      // Swap sides for the rematch.
      this.seats = { tiger: this.seats.goat, goat: this.seats.tiger };
      // Seats a bot took over stay with the bot only if nobody is waiting.
      if (this.lobby.mode !== "solo" && this.game.humanCount() < 2) {
        for (const s of SIDES) if (this.seats[s]?.kind === "bot") this.seats[s] = null;
      }
      this.gs = createInitialState();
      this.lastMove = null;
      if (this.seats.tiger && this.seats.goat) this.start();
      else this.lobby.backToWaiting();
      this.sendTables();
    });
  }

  async onJoin(client: Client, options: Partial<JoinOptions>) {
    const name = this.uniqueName(cleanName(options?.name) || "Player");
    const side = this.freeSide();
    if (!side) throw new Error("This table is full.");
    this.seats[side] = { name, kind: "human", sessionId: client.sessionId, connected: true };
    if (this.game.humanCount() === 2) this.start();
    this.sendTables();
    await this.lobby.joined(client, name);
  }

  async onDrop(client: Client) {
    const side = this.sideOf(client);
    if (!side) return;
    this.seats[side]!.connected = false;
    this.sendTables();
    try {
      await this.allowReconnection(client, RECONNECT_SECONDS);
    } catch {
      // Didn't come back in time: onLeave hands the seat over.
    }
  }

  async onReconnect(client: Client) {
    const side = this.sideOf(client);
    if (!side) return;
    this.seats[side]!.connected = true;
    this.sendTables();
    await this.lobby.reconnected(client, this.seats[side]!.name);
  }

  onLeave(client: Client) {
    const side = this.sideOf(client);
    if (!side) return;
    if (this.playing) {
      // Keep the game going for whoever is left: the computer plays on.
      this.seats[side] = { ...this.seats[side]!, kind: "bot", sessionId: null, connected: true };
      this.scheduleBot();
    } else {
      this.seats[side] = null;
    }
    this.lobby.left();
    this.sendTables();
  }

  onDispose() {
    this.botTimer?.clear();
    this.lobby.dispose();
    releaseCode(this.roomId);
  }

  // ---- game flow -------------------------------------------------------

  private start() {
    if (this.playing) return;
    const label = LEVELS.find((l) => l.id === this.level)!.label;
    for (const s of SIDES) {
      if (!this.seats[s]) {
        this.seats[s] = {
          name: `Computer (${label})`,
          kind: "bot",
          sessionId: null,
          connected: true,
        };
      }
    }
    this.gs = createInitialState();
    this.lastMove = null;
    this.playing = true;
    this.lobby.started();
    this.scheduleBot();
    this.sendTables();
  }

  private play(move: Move) {
    this.gs = applyMove(this.gs, move);
    this.lastMove = move;
    if (this.gs.winner) this.finish();
    else this.scheduleBot();
    this.sendTables();
  }

  private scheduleBot() {
    this.botTimer?.clear();
    this.botTimer = null;
    if (!this.playing || this.gs.winner) return;
    if (this.seats[this.gs.turn]?.kind !== "bot") return;
    this.botTimer = this.clock.setTimeout(() => {
      this.botTimer = null;
      if (!this.playing || this.seats[this.gs.turn]?.kind !== "bot") return;
      this.play(bestMove(this.gs, this.level));
    }, BOT_THINK_MS);
  }

  private finish() {
    this.playing = false;
    this.botTimer?.clear();
    const winner = this.gs.winner!;
    void onGameFinished({
      game: "baghchal",
      code: this.roomId,
      rounds: 1,
      players: SIDES.map((s, seat) => ({
        seat,
        name: this.seats[s]!.name,
        kind: this.seats[s]!.kind,
        score: s === winner ? 1 : 0,
      })),
      winners: [SIDES.indexOf(winner)],
    }).catch((e) => console.error("saving result failed", e));
  }

  // ---- helpers ---------------------------------------------------------

  private freeSide(): Side | null {
    const open = SIDES.filter((s) => !this.seats[s]);
    if (open.length === 0) {
      // A late friend takes over a computer seat.
      return SIDES.find((s) => this.seats[s]?.kind === "bot") ?? null;
    }
    if (open.length === 1) return open[0];
    if (this.wantSide !== "random") return this.wantSide;
    return Math.random() < 0.5 ? "tiger" : "goat";
  }

  private sideOf(client: Client): Side | null {
    return SIDES.find((s) => this.seats[s]?.sessionId === client.sessionId) ?? null;
  }

  private uniqueName(name: string) {
    const other = SIDES.map((s) => this.seats[s]?.name.toLowerCase());
    return other.includes(name.toLowerCase()) ? `${name.slice(0, NAME_MAX - 2)} 2` : name;
  }

  private oops(client: Client, text: string) {
    client.send("oops", { text } satisfies ServerMessages["oops"]);
  }

  private tableFor(client: Client): BaghchalTable {
    const me = this.sideOf(client);
    const view = (s: Side): SideView | null => {
      const seat = this.seats[s];
      return seat
        ? { name: seat.name, kind: seat.kind, connected: seat.connected, isYou: s === me }
        : null;
    };
    return {
      code: this.roomId,
      stage: this.playing ? "playing" : this.gs.winner ? "over" : "waiting",
      players: { tiger: view("tiger"), goat: view("goat") },
      mySide: me,
      state: this.gs,
      lastMove: this.lastMove,
      lobby: this.lobby.info(),
    };
  }

  private sendTables() {
    for (const client of this.clients) client.send("table", this.tableFor(client));
  }
}
