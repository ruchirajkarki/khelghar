/**
 * One Mokshapat table: seats, host, house rules, chat, bots and turn timers.
 *
 * It knows nothing about networks. The game server wraps it in a Colyseus
 * room, and the web page wraps it for a solo game against bots. Both give
 * it a TableHost for time, randomness, the die and sending.
 */

import {
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  cleanName,
  SEATS,
  type TableView,
} from "./protocol";
import {
  applyRoll,
  cleanOptions,
  createGame,
  DEFAULT_OPTIONS,
  type GameState,
  type GameSummary,
  type Move,
  type Options,
  type PlayerCount,
  RuleError,
  summarize,
} from "./rules";

export interface Timing {
  /** A bot rolls after a pause in this range. */
  botRoll: readonly [number, number];
  /** A person who doesn't roll in time has it rolled for them. */
  turn: number;
  /** ...much sooner when they have dropped. */
  droppedTurn: number;
  /** Showing a move: the die tumbling, each square walked, a ladder or snake. */
  die: number;
  step: number;
  jump: number;
  chatGap: number;
}

/** Normal speed. speed=10 makes everything 10x faster (tests). */
export function makeTiming(speed = 1): Timing {
  const s = Math.max(0.01, speed || 1);
  const ms = (n: number) => Math.round(n / s);
  return {
    botRoll: [ms(600), ms(1_300)],
    turn: ms(20_000),
    droppedTurn: ms(4_000),
    die: ms(800),
    step: ms(230),
    jump: ms(1_000),
    chatGap: 600,
  };
}

/** How long the screens need to show a move. */
export function moveDuration(move: Move, t: Timing): number {
  return t.die + move.path.length * t.step + (move.jump ? t.jump : 0) + Math.round(t.step * 1.5);
}

export interface TableHost {
  now(): number;
  later(ms: number, fn: () => void): () => void;
  /** Randomness for bot timing, names and chat. */
  rng(): number;
  /** The die, 1..6. The server uses a secure random source. */
  roll(): number;
  changed(): void;
  chat(line: ChatLine): void;
  oops(clientId: string, text: string): void;
  /** A game finished: the hook for the later coins / XP system. */
  finished?(summary: GameSummary, table: { code: string; seats: Seat[] }): void;
  /** A game started (the shared lobby locks quick-play rooms then). */
  started?(): void;
  /** A finished table went back to waiting for a new game. */
  waiting?(): void;
  /** The shared lobby's status, put into every view. */
  lobby?(): TableView["lobby"];
}

export interface Seat {
  name: string;
  kind: "human" | "bot";
  clientId: string | null;
  connected: boolean;
  lastChat: number;
}

export const BOT_NAMES = [
  "Hari Bot",
  "Sita Bot",
  "Ram Bot",
  "Gita Bot",
  "Bikash Bot",
  "Maya Bot",
] as const;
const BOT_LADDER = ["Up I go!", "Ramro!", "Look at that ladder.", "Hehe."];
const BOT_SNAKE = ["Aiya, that snake…", "Not again!", "Back down I go.", "Hmm."];

export class MokshapatTable {
  readonly code: string;
  readonly quick: boolean;
  readonly timing: Timing;
  options: Options;
  seats: (Seat | null)[] = Array(SEATS).fill(null);
  hostSeat = 0;
  game: GameState | null = null;
  movingUntil: number | null = null;
  deadline: number | null = null;
  chatLines: ChatLine[] = [];

  private chatId = 0;
  private timers: (() => void)[] = [];

  constructor(
    private readonly host: TableHost,
    opts: { code: string; options?: unknown; quick?: boolean; timing?: Timing },
  ) {
    this.code = opts.code;
    this.quick = !!opts.quick;
    // Quick play always uses the standard rules, so strangers know what they get.
    this.options = this.quick ? { ...DEFAULT_OPTIONS } : cleanOptions(opts.options);
    this.timing = opts.timing ?? makeTiming();
  }

  // ---- people coming and going ----------------------------------------

  join(clientId: string, rawName: unknown): number {
    const name = this.uniqueName(cleanName(rawName) || "Player");
    const seat = this.game
      ? this.seats.findIndex((s) => s?.kind === "bot")
      : this.seats.findIndex((s) => s === null);
    if (seat < 0) throw new Error("This table is full.");
    const isFirst = this.seats.every((s) => s === null || s.kind === "bot");
    const wasBot = this.seats[seat];
    this.seats[seat] = { name, kind: "human", clientId, connected: true, lastChat: -Infinity };
    if (isFirst || this.seats[this.hostSeat]?.kind !== "human") this.hostSeat = seat;
    if (this.game) {
      this.game = rename(this.game, seat, name, false);
      this.note(`${name} took ${wasBot?.name ?? "a bot"}'s token.`);
      // If it was that bot's turn, the bot's pending roll no longer applies.
      if (this.game.turn === seat && this.movingUntil === null) this.armTurn();
    } else {
      this.note(`${name} joined.`);
      const humans = this.humanCount();
      if (humans > this.options.players)
        this.options = { ...this.options, players: humans as PlayerCount };
    }
    this.host.changed();
    return seat;
  }

  drop(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    this.seats[seat]!.connected = false;
    if (this.game && this.game.turn === seat && this.movingUntil === null) this.armTurn();
    this.host.changed();
  }

  reconnect(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    this.seats[seat]!.connected = true;
    if (this.game && this.game.turn === seat && this.movingUntil === null) this.armTurn();
    this.host.changed();
  }

  leave(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    const s = this.seats[seat]!;
    if (!this.game) {
      this.seats[seat] = null;
      this.note(`${s.name} left.`);
    } else {
      this.seats[seat] = { ...s, kind: "bot", clientId: null, connected: true };
      this.game = rename(this.game, seat, s.name, true);
      this.note(`${s.name} left. A bot is rolling for them.`);
      if (this.game.phase === "playing" && this.game.turn === seat && this.movingUntil === null)
        this.armTurn();
    }
    if (seat === this.hostSeat) this.passHost();
    this.host.changed();
  }

  dispose() {
    this.clearTimers();
  }

  /** Put bots in the empty seats (up to the chosen count) and start. */
  startWithBots() {
    if (!this.game) this.startGame();
  }

  // ---- messages from players ------------------------------------------

  handle<K extends keyof ClientMessages>(
    clientId: string,
    type: K,
    msg: ClientMessages[K] | undefined,
  ) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    const m = (msg ?? {}) as Record<string, unknown>;
    switch (type) {
      case "setOptions": {
        if (seat !== this.hostSeat || this.game || this.quick) return;
        const next = cleanOptions(m.options, this.options);
        if (next.players < this.humanCount()) {
          this.host.oops(
            clientId,
            `${this.humanCount()} people are here, so the game needs at least ${this.humanCount()} tokens.`,
          );
          next.players = this.options.players;
        }
        this.options = next;
        this.host.changed();
        return;
      }
      case "start":
        if (seat !== this.hostSeat) return this.host.oops(clientId, "Only the host can start.");
        if (!this.game) this.startGame();
        return;
      case "roll": {
        const g = this.game;
        if (g?.phase !== "playing") return;
        if (g.turn !== seat) return this.host.oops(clientId, "Wait for your turn.");
        if (this.movingUntil !== null) return;
        this.doRoll();
        return;
      }
      case "chat": {
        const s = this.seats[seat]!;
        const text = typeof m.text === "string" ? m.text.trim().slice(0, CHAT_MAX) : "";
        if (!text) return;
        const now = this.host.now();
        if (now - s.lastChat < this.timing.chatGap) return;
        s.lastChat = now;
        this.say(seat, text);
        return;
      }
      case "playAgain":
        if (seat !== this.hostSeat || this.game?.phase !== "finished") return;
        this.backToLobby();
        return;
    }
  }

  // ---- views -----------------------------------------------------------

  viewFor(clientId: string | null): TableView {
    const mySeat = clientId === null ? null : this.seatOf(clientId);
    return {
      code: this.code,
      stage: this.game ? "playing" : "lobby",
      quick: this.quick,
      options: this.options,
      seats: this.seats.map((s, i) =>
        s === null
          ? null
          : {
              name: s.name,
              kind: s.kind,
              connected: s.connected,
              isHost: i === this.hostSeat && s.kind === "human",
              isYou: i === mySeat,
            },
      ),
      mySeat,
      game: this.game,
      movingUntil: this.movingUntil,
      deadline: this.deadline,
      lobby: this.host.lobby?.() ?? null,
    };
  }

  seatOf(clientId: string): number | null {
    const i = this.seats.findIndex((s) => s?.clientId === clientId);
    return i < 0 ? null : i;
  }

  // ---- game flow -------------------------------------------------------

  private startGame() {
    this.clearTimers();
    // People sit together at the front; bots take the seats left up to the chosen count.
    const humans = this.seats.filter((s): s is Seat => s?.kind === "human");
    const count = Math.max(this.options.players, humans.length, 2);
    const hostSeat = this.seats[this.hostSeat];
    const taken = humans.map((s) => s.name);
    const free = BOT_NAMES.filter((n) => !taken.includes(n));
    const seated: (Seat | null)[] = [...humans];
    while (seated.length < count) {
      const name = free.splice(Math.floor(this.host.rng() * free.length), 1)[0] ?? "Bot";
      seated.push({ name, kind: "bot", clientId: null, connected: true, lastChat: -Infinity });
    }
    while (seated.length < SEATS) seated.push(null);
    this.seats = seated;
    this.hostSeat = Math.max(0, hostSeat ? this.seats.indexOf(hostSeat) : 0);
    const active = this.seats.filter((s): s is Seat => s !== null);
    this.options = { ...this.options, players: active.length as PlayerCount };
    this.game = createGame(
      active.map((s, i) => ({ id: String(i), name: s.name, isBot: s.kind === "bot" })),
      this.options,
    );
    const o = this.options;
    const rules = [
      o.mode === "mokshapat" ? "Mokshapat board" : "Classic board",
      o.finish === "exact"
        ? "exact roll to finish"
        : o.finish === "bounce"
          ? "bounce back from 100"
          : "any roll finishes",
      o.sixAgain ? "a 6 rolls again" : null,
      o.enterOn === "six" ? "a 6 to start" : null,
    ].filter(Boolean);
    this.note(`Game on: ${rules.join(", ")}. ${this.seats[0]!.name} rolls first.`);
    this.armTurn();
    this.host.started?.();
    this.host.changed();
  }

  /** Set up whatever happens next on the current turn. */
  private armTurn() {
    this.clearTimers();
    const g = this.game;
    if (g?.phase !== "playing") {
      this.deadline = null;
      return;
    }
    const seat = this.seats[g.turn];
    if (!seat || seat.kind === "bot") {
      this.deadline = null;
      this.later(between(this.timing.botRoll, this.host.rng), () => this.doRoll());
      return;
    }
    const wait = seat.connected ? this.timing.turn : this.timing.droppedTurn;
    this.deadline = this.host.now() + wait;
    this.later(wait, () => this.doRoll());
  }

  private doRoll() {
    const g = this.game;
    if (g?.phase !== "playing" || this.movingUntil !== null) return;
    this.clearTimers();
    const roll = this.host.roll();
    try {
      this.game = applyRoll(g, roll);
    } catch (e) {
      if (e instanceof RuleError) return;
      throw e;
    }
    const move = this.game.lastMove!;
    const show = moveDuration(move, this.timing);
    this.movingUntil = this.host.now() + show;
    this.deadline = null;
    this.later(show, () => this.afterMove());

    const s = this.seats[move.player];
    if (move.jump && s?.kind === "bot" && this.host.rng() < 0.35) {
      const lines = move.jump.kind === "ladder" ? BOT_LADDER : BOT_SNAKE;
      const line = lines[Math.floor(this.host.rng() * lines.length)];
      this.later(show, () => this.say(move.player, line));
    }
    this.host.changed();
  }

  private afterMove() {
    this.movingUntil = null;
    const g = this.game;
    if (!g) return;
    if (g.phase === "finished") {
      this.clearTimers();
      this.deadline = null;
      const winner = g.players[g.winner!];
      this.note(
        `${winner.name} reached ${g.options.mode === "mokshapat" ? "Moksha" : "100"} and wins!`,
      );
      try {
        this.host.finished?.(summarize(g), {
          code: this.code,
          seats: this.seats.filter((s): s is Seat => s !== null),
        });
      } catch {
        // The progress hook must never break a table.
      }
      this.host.changed();
      return;
    }
    this.armTurn();
    this.host.changed();
  }

  private backToLobby() {
    this.clearTimers();
    this.game = null;
    this.movingUntil = null;
    this.deadline = null;
    this.seats = this.seats.map((s) => (s?.kind === "human" ? s : null));
    this.note("Back to the table. The host can start a new game.");
    this.host.waiting?.();
    this.host.changed();
  }

  // ---- helpers ---------------------------------------------------------

  private humanCount() {
    return this.seats.filter((s) => s?.kind === "human").length;
  }

  private later(ms: number, fn: () => void) {
    this.timers.push(this.host.later(ms, fn));
  }

  private clearTimers() {
    for (const cancel of this.timers) cancel();
    this.timers = [];
  }

  private passHost() {
    const next = this.seats.findIndex((s) => s?.kind === "human");
    if (next >= 0 && next !== this.hostSeat) {
      this.hostSeat = next;
      this.note(`${this.seats[next]!.name} is the host now.`);
    }
  }

  private uniqueName(name: string) {
    const taken = new Set(
      this.seats.filter((s) => s?.kind === "human").map((s) => s!.name.toLowerCase()),
    );
    if (!taken.has(name.toLowerCase())) return name;
    for (let n = 2; ; n++) {
      const candidate = `${name.slice(0, 13)} ${n}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
  }

  private say(seat: number | null, text: string) {
    const line: ChatLine = {
      id: ++this.chatId,
      seat,
      name: seat === null ? "" : this.seats[seat]!.name,
      text,
    };
    this.chatLines = [...this.chatLines.slice(-29), line];
    this.host.chat(line);
  }

  private note(text: string) {
    this.say(null, text);
  }
}

function between([lo, hi]: readonly [number, number], rng: () => number) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function rename(g: GameState, seat: number, name: string, isBot: boolean): GameState {
  return { ...g, players: g.players.map((p, i) => (i === seat ? { ...p, name, isBot } : p)) };
}
