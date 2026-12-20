/**
 * One Langur Burja table: seats, host, chat, bots and the round timers.
 *
 * It knows nothing about networks. The game server wraps it in a Colyseus
 * room (one connection per player), and the web page wraps it for a local
 * game against bots in the browser. Both give it a TableHost for time,
 * randomness and sending.
 */
import { BOT_NAMES, type Bot, casualBot } from "./bots";
import {
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  cleanName,
  DEFAULT_ROUNDS,
  isRoundChoice,
  type RoundChoice,
  SEATS,
  type TableView,
} from "./protocol";
import {
  addBet,
  allReady,
  canBet,
  clearBets,
  createGame,
  type Face,
  type GameState,
  type GameSummary,
  isFace,
  nextRound,
  RuleError,
  resolveRoll,
  setReady,
  summarize,
  winners,
} from "./rules";

export interface Timing {
  /** How long betting stays open each round. */
  betting: number;
  /** A bot places its bets after a pause in this range. */
  botBet: readonly [number, number];
  /** Once everyone has locked in, the dice go after this short pause. */
  lastCall: number;
  /** Dice animation plus time to read the result, before the next round. */
  result: number;
  /** Bots say something this soon after a big roll. */
  botChat: readonly [number, number];
  /** Least gap between two chat lines from one player. */
  chatGap: number;
}

/** Normal speed. speed=10 makes everything 10x faster (tests). */
export function makeTiming(speed = 1): Timing {
  const s = Math.max(0.01, speed || 1);
  const ms = (n: number) => Math.round(n / s);
  return {
    betting: ms(25_000),
    botBet: [ms(1_500), ms(5_000)],
    lastCall: ms(800),
    result: ms(8_000),
    botChat: [ms(900), ms(2_500)],
    chatGap: 600,
  };
}

export interface TableHost {
  now(): number;
  /** Run fn after ms; returns a function that cancels it. */
  later(ms: number, fn: () => void): () => void;
  /** Randomness for bots and bot names. */
  rng(): number;
  /** The dice. The server uses a secure random source. */
  roll(): Face[];
  /** The table changed: send each player their view. */
  changed(): void;
  /** A chat line to send to everyone. */
  chat(line: ChatLine): void;
  /** A refused action, for one player. */
  oops(clientId: string, text: string): void;
  /** A game finished: the hook for the later coins / XP system. */
  finished?(summary: GameSummary, table: { code: string; seats: Seat[] }): void;
}

export interface Seat {
  name: string;
  kind: "human" | "bot";
  /** The human's current connection; null for bots. */
  clientId: string | null;
  connected: boolean;
  lastChat: number;
}

const BOT_LINES_WIN = [
  "Jai Langur! 🐒",
  "Ho ho, Dashain is here!",
  "Lucky dice today.",
  "Did you see that?",
];
const BOT_LINES_LOSE = ["Aiya, my points…", "Next roll is mine.", "These dice don't like me."];

export class LbTable {
  readonly code: string;
  rounds: RoundChoice;
  seats: (Seat | null)[] = Array(SEATS).fill(null);
  hostSeat = 0;
  game: GameState | null = null;
  deadline: number | null = null;
  chatLines: ChatLine[] = [];

  private chatId = 0;
  private timers: (() => void)[] = [];
  private readonly bot: Bot;

  constructor(
    private readonly host: TableHost,
    opts: { code: string; rounds?: unknown; timing?: Timing; bot?: Bot },
  ) {
    this.code = opts.code;
    this.rounds = isRoundChoice(opts.rounds) ? opts.rounds : DEFAULT_ROUNDS;
    this.timing = opts.timing ?? makeTiming();
    this.bot = opts.bot ?? casualBot;
  }

  readonly timing: Timing;

  // ---- people coming and going ----------------------------------------

  /** Seat a new person. Throws when the table is full. Returns their seat. */
  join(clientId: string, rawName: unknown): number {
    const name = this.uniqueName(cleanName(rawName) || "Player");
    // Before the game: any empty seat. During it: take over a bot, points and all.
    const seat = this.game
      ? this.seats.findIndex((s) => s?.kind === "bot")
      : this.seats.findIndex((s) => s === null);
    if (seat < 0) throw new Error("This table is full.");
    const isFirst = this.seats.every((s) => s === null || s.kind === "bot");
    const wasBot = this.seats[seat];
    this.seats[seat] = { name, kind: "human", clientId, connected: true, lastChat: -Infinity };
    if (isFirst || this.seats[this.hostSeat]?.kind !== "human") this.hostSeat = seat;
    if (this.game) {
      this.game = renamePlayer(this.game, seat, name, false);
      this.note(`${name} took ${wasBot?.name ?? "a"}'s seat.`);
    } else {
      this.note(`${name} joined.`);
    }
    this.host.changed();
    return seat;
  }

  drop(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    this.seats[seat]!.connected = false;
    this.host.changed();
  }

  reconnect(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    this.seats[seat]!.connected = true;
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
      // Keep the game going: a bot plays the rest of their rolls.
      this.seats[seat] = { ...s, kind: "bot", clientId: null, connected: true };
      this.game = renamePlayer(this.game, seat, s.name, true);
      this.note(`${s.name} left. A bot is playing their seat.`);
      if (this.game.phase === "betting" && !this.game.players[seat].ready) {
        this.later(between(this.timing.botBet, this.host.rng), () => this.botBets(seat));
      }
    }
    if (seat === this.hostSeat) this.passHost();
    this.host.changed();
  }

  /** Stop every timer (the room is closing). */
  dispose() {
    this.clearTimers();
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
      case "setRounds":
        if (seat !== this.hostSeat || this.game) return;
        if (isRoundChoice(m.rounds)) {
          this.rounds = m.rounds;
          this.host.changed();
        }
        return;
      case "start":
        if (seat !== this.hostSeat) return this.host.oops(clientId, "Only the host can start.");
        if (!this.game) this.startGame();
        return;
      case "bet": {
        if (this.game?.phase !== "betting")
          return this.host.oops(clientId, "Betting is closed for this roll.");
        const amount = Number(m.amount);
        if (!isFace(m.face) || !Number.isInteger(amount) || amount === 0) return;
        this.tryRule(clientId, () => addBet(this.game!, String(seat), m.face as Face, amount));
        return;
      }
      case "clearBets":
        if (this.game?.phase !== "betting") return;
        this.tryRule(clientId, () => clearBets(this.game!, String(seat)));
        return;
      case "ready":
        if (this.game?.phase !== "betting") return;
        this.tryRule(clientId, () => setReady(this.game!, String(seat), m.ready !== false));
        this.checkAllReady();
        return;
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
      rounds: this.rounds,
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
      deadline: this.deadline,
    };
  }

  seatOf(clientId: string): number | null {
    const i = this.seats.findIndex((s) => s?.clientId === clientId);
    return i < 0 ? null : i;
  }

  // ---- game flow -------------------------------------------------------

  private startGame() {
    const taken = this.seats.filter((s): s is Seat => s !== null).map((s) => s.name);
    const free = BOT_NAMES.filter((n) => !taken.includes(n));
    this.seats = this.seats.map((s) => {
      if (s) return s;
      const name = free.splice(Math.floor(this.host.rng() * free.length), 1)[0] ?? "Bot";
      return { name, kind: "bot", clientId: null, connected: true, lastChat: -Infinity };
    });
    this.game = createGame(
      this.seats.map((s, i) => ({ id: String(i), name: s!.name, isBot: s!.kind === "bot" })),
      { rounds: this.rounds },
    );
    this.note(
      `Game on: ${this.rounds} rolls, ${this.game.config.startingPoints} play points each. Place your bets!`,
    );
    this.enterBetting();
  }

  private enterBetting() {
    this.clearTimers();
    this.deadline = this.host.now() + this.timing.betting;
    this.later(this.timing.betting, () => this.doRoll());
    this.seats.forEach((s, seat) => {
      if (s?.kind === "bot")
        this.later(between(this.timing.botBet, this.host.rng), () => this.botBets(seat));
    });
    this.host.changed();
    this.checkAllReady();
  }

  private botBets(seat: number) {
    const g = this.game;
    if (g?.phase !== "betting" || this.seats[seat]?.kind !== "bot") return;
    const me = g.players[seat];
    if (me.ready) return;
    try {
      let next = g;
      if (Object.keys(me.bets).length === 0 && canBet(g, me)) {
        const bets = this.bot.chooseBets(g, String(seat), this.host.rng);
        for (const [face, amount] of Object.entries(bets)) {
          next = addBet(next, String(seat), face as Face, amount!);
        }
      }
      this.game = setReady(next, String(seat), true);
    } catch {
      this.game = setReady(g, String(seat), true);
    }
    this.host.changed();
    this.checkAllReady();
  }

  private checkAllReady() {
    if (this.game?.phase === "betting" && allReady(this.game)) {
      this.clearTimers();
      this.deadline = this.host.now() + this.timing.lastCall;
      this.later(this.timing.lastCall, () => this.doRoll());
      this.host.changed();
    }
  }

  private doRoll() {
    if (this.game?.phase !== "betting") return;
    this.clearTimers();
    this.game = resolveRoll(this.game, this.host.roll());
    const rec = this.game.history.at(-1)!;
    this.deadline = this.host.now() + this.timing.result;
    this.later(this.timing.result, () => this.doNext());

    // A bot that did very well or very badly says so.
    const best = [...rec.results].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))[0];
    const seat = best ? Number(best.playerId) : -1;
    if (best && this.seats[seat]?.kind === "bot" && Math.abs(best.delta) >= 100) {
      const lines = best.delta > 0 ? BOT_LINES_WIN : BOT_LINES_LOSE;
      const line = lines[Math.floor(this.host.rng() * lines.length)];
      this.later(between(this.timing.botChat, this.host.rng), () => this.say(seat, line));
    }
    this.host.changed();
  }

  private doNext() {
    if (this.game?.phase !== "result") return;
    this.game = nextRound(this.game);
    if (this.game.phase === "finished") {
      this.clearTimers();
      this.deadline = null;
      const best = winners(this.game).map((w) => w.name);
      this.note(`Game over! ${best.join(" and ")} ${best.length > 1 ? "win" : "wins"}.`);
      try {
        this.host.finished?.(summarize(this.game), {
          code: this.code,
          seats: this.seats.filter((s): s is Seat => s !== null),
        });
      } catch {
        // The progress hook must never break a table.
      }
      this.host.changed();
      return;
    }
    this.enterBetting();
  }

  private backToLobby() {
    this.clearTimers();
    this.game = null;
    this.deadline = null;
    this.seats = this.seats.map((s) => (s?.kind === "human" ? s : null));
    this.note("Back to the table. The host can start a new game.");
    this.host.changed();
  }

  // ---- helpers ---------------------------------------------------------

  private tryRule(clientId: string, fn: () => GameState) {
    try {
      this.game = fn();
      this.host.changed();
    } catch (e) {
      if (e instanceof RuleError) this.host.oops(clientId, e.message);
      else throw e;
    }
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

function renamePlayer(g: GameState, seat: number, name: string, isBot: boolean): GameState {
  return { ...g, players: g.players.map((p, i) => (i === seat ? { ...p, name, isBot } : p)) };
}
