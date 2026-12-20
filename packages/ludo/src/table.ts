/**
 * One Ludo table: seats, host, house rules, chat, bots and turn timers.
 *
 * It knows nothing about networks. The game server wraps it in a Colyseus
 * room, and the web page wraps it for a solo game against bots. Both give
 * it a TableHost for time, randomness, the die and sending.
 */

import { chooseMove } from "./bots";
import {
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  cleanName,
  SEATS,
  type TableView,
} from "./protocol";
import {
  allHome,
  applyMove,
  applyRoll,
  createGame,
  DEFAULT_RULES,
  type GameState,
  type GameSummary,
  type LudoRules,
  type Move,
  type PlayerCount,
  RuleError,
  sanitizeRules,
  summarize,
} from "./rules";

export interface Timing {
  /** A bot rolls, and then moves, after a pause in these ranges. */
  botRoll: readonly [number, number];
  botMove: readonly [number, number];
  /** A dropped player's turn is played for them this soon. */
  droppedTurn: number;
  /** Showing a roll: the die thrown onto the board (the browser's throw lasts ROLL_MS in dice-view.ts). */
  die: number;
  /** A roll with nothing to move: how long the message stays before play goes on. */
  noMove: number;
  /** Showing a move: each square walked, and a capture. */
  step: number;
  capture: number;
  chatGap: number;
  /** Multiplies the rules' turn clock (tests run faster). */
  clockScale: number;
}

/** Normal speed. speed=10 makes everything 10x faster (tests). */
export function makeTiming(speed = 1): Timing {
  const s = Math.max(0.01, speed || 1);
  const ms = (n: number) => Math.round(n / s);
  return {
    botRoll: [ms(500), ms(1_000)],
    botMove: [ms(350), ms(800)],
    droppedTurn: ms(4_000),
    die: ms(1_400),
    noMove: ms(900),
    step: ms(170),
    capture: ms(550),
    chatGap: 600,
    clockScale: 1 / s,
  };
}

/** How long the screens need to show a move. */
export function moveDuration(move: Move, t: Timing): number {
  return move.path.length * t.step + (move.captures.length ? t.capture : 0) + Math.round(t.step);
}

export interface TableHost {
  now(): number;
  later(ms: number, fn: () => void): () => void;
  /** Randomness for bot timing, names, choices and chat. */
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
  "Kumar Bot",
] as const;
const BOT_CAPTURE = ["Sorry!", "Back home you go.", "Hehe.", "Ramro!"];
const BOT_CAPTURED = ["Aiya!", "Not again…", "I'll be back.", "Hmm."];

export class LudoTable {
  readonly code: string;
  readonly quick: boolean;
  readonly timing: Timing;
  rules: LudoRules;
  seats: (Seat | null)[] = Array(SEATS).fill(null);
  hostSeat = 0;
  game: GameState | null = null;
  busyUntil: number | null = null;
  deadline: number | null = null;
  chatLines: ChatLine[] = [];

  private chatId = 0;
  private timers: (() => void)[] = [];

  constructor(
    private readonly host: TableHost,
    opts: { code: string; rules?: unknown; quick?: boolean; timing?: Timing },
  ) {
    this.code = opts.code;
    this.quick = !!opts.quick;
    // Quick play always uses the standard rules, so strangers know what they get.
    this.rules = this.quick ? { ...DEFAULT_RULES } : sanitizeRules(opts.rules);
    this.timing = opts.timing ?? makeTiming();
  }

  // ---- people coming and going ----------------------------------------

  join(clientId: string, rawName: unknown): number {
    const name = this.uniqueName(cleanName(rawName) || "Player");
    const seat = this.game
      ? this.seats.findIndex((s) => s?.kind === "bot")
      : this.seats.indexOf(null);
    if (seat < 0) throw new Error("This table is full.");
    const isFirst = this.seats.every((s) => s === null || s.kind === "bot");
    const wasBot = this.seats[seat];
    this.seats[seat] = { name, kind: "human", clientId, connected: true, lastChat: -Infinity };
    if (isFirst || this.seats[this.hostSeat]?.kind !== "human") this.hostSeat = seat;
    if (this.game) {
      this.game = rename(this.game, seat, name, false);
      this.note(`${name} took over from ${wasBot?.name ?? "a bot"}.`);
      // If it was that bot's turn, its pending roll or move no longer applies.
      if (this.game.turn === seat && this.busyUntil === null) this.armTurn();
    } else {
      this.note(`${name} joined.`);
      const humans = this.humanCount();
      if (humans > this.rules.players)
        this.rules = sanitizeRules({ ...this.rules, players: humans as PlayerCount });
    }
    this.host.changed();
    return seat;
  }

  drop(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    this.seats[seat]!.connected = false;
    if (this.game && this.game.turn === seat && this.busyUntil === null) this.armTurn();
    this.host.changed();
  }

  reconnect(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    this.seats[seat]!.connected = true;
    if (this.game && this.game.turn === seat && this.busyUntil === null) this.armTurn();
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
      this.note(`${s.name} left. A bot plays for them.`);
      if (this.game.phase !== "finished" && this.game.turn === seat && this.busyUntil === null)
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
      case "setRules": {
        if (seat !== this.hostSeat || this.game || this.quick) return;
        const raw = m.rules && typeof m.rules === "object" ? m.rules : {};
        const next = sanitizeRules({ ...this.rules, ...raw }, this.rules);
        const humans = this.humanCount();
        if (next.players < humans) {
          this.host.oops(clientId, `${humans} people are here, so the game needs ${humans} sides.`);
          next.players = this.rules.players;
          next.teams = next.players === 4 && next.teams;
        }
        this.rules = next;
        this.host.changed();
        return;
      }
      case "start":
        if (seat !== this.hostSeat) return this.host.oops(clientId, "Only the host can start.");
        if (!this.game) this.startGame();
        return;
      case "roll": {
        const g = this.game;
        if (g?.phase !== "roll") return;
        if (g.turn !== seat) return this.host.oops(clientId, "Wait for your turn.");
        if (this.busyUntil !== null) return;
        this.doRoll();
        return;
      }
      case "move": {
        const g = this.game;
        if (g?.phase !== "move" || g.turn !== seat || this.busyUntil !== null) return;
        const token = typeof m.token === "number" ? m.token : -1;
        this.doMove(token);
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
      rules: this.rules,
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
      busyUntil: this.busyUntil,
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
    const count = this.rules.teams ? 4 : Math.max(this.rules.players, humans.length, 2);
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
    this.rules = sanitizeRules({ ...this.rules, players: active.length });
    this.game = createGame(
      active.map((s, i) => ({ id: String(i), name: s.name, isBot: s.kind === "bot" })),
      this.rules,
    );
    const teams = this.rules.teams
      ? ` Partners: ${active[0].name} and ${active[2].name} against ${active[1].name} and ${active[3].name}.`
      : "";
    this.note(`Game on.${teams} ${active[0].name} rolls first.`);
    this.armTurn();
    this.host.started?.();
    this.host.changed();
  }

  /** Set up whatever happens next on the current turn. */
  private armTurn() {
    this.clearTimers();
    const g = this.game;
    if (!g || g.phase === "finished") {
      this.deadline = null;
      return;
    }
    const seat = this.seats[g.turn];
    const act = () => (g.phase === "roll" ? this.doRoll() : this.doMove(this.botChoice()));
    if (!seat || seat.kind === "bot") {
      this.deadline = null;
      const range = g.phase === "roll" ? this.timing.botRoll : this.timing.botMove;
      this.later(between(range, this.host.rng), act);
      return;
    }
    const clock = this.rules.turnSeconds * 1000 * this.timing.clockScale;
    const wait = seat.connected ? clock : this.timing.droppedTurn;
    if (wait <= 0) {
      this.deadline = null;
      return;
    }
    this.deadline = this.host.now() + wait;
    this.later(wait, act);
  }

  private botChoice(): number {
    const g = this.game!;
    const seat = this.seats[g.turn];
    // A person who ran out of time gets a sensible move, not a random one.
    const level = seat?.kind === "bot" ? this.rules.botLevel : "medium";
    return chooseMove(g, level, this.host.rng);
  }

  private doRoll() {
    const g = this.game;
    if (g?.phase !== "roll" || this.busyUntil !== null) return;
    this.clearTimers();
    this.deadline = null;
    try {
      this.game = applyRoll(g, this.host.roll());
    } catch (e) {
      if (e instanceof RuleError) return;
      throw e;
    }
    const next = this.game;
    const roll = next.lastRoll!;
    const name = next.players[roll.player].name;
    let show = this.timing.die;
    if (roll.outcome === "threeSixes") {
      this.note(`${name} rolled a third 6 in a row. The turn passes.`);
      show += this.timing.noMove;
    } else if (roll.outcome === "none") show += this.timing.noMove;
    this.busyUntil = this.host.now() + show;
    this.later(show, () => {
      this.busyUntil = null;
      const now = this.game;
      // Only one thing to do: do it.
      if (now?.phase === "move" && now.legal.length === 1) this.doMove(now.legal[0].token);
      else {
        this.armTurn();
        this.host.changed();
      }
    });
    this.host.changed();
  }

  private doMove(token: number) {
    const g = this.game;
    if (g?.phase !== "move" || this.busyUntil !== null) return;
    this.clearTimers();
    try {
      this.game = applyMove(g, token);
    } catch (e) {
      if (e instanceof RuleError) return;
      throw e;
    }
    const move = this.game.lastMove!;
    const show = moveDuration(move, this.timing);
    this.busyUntil = this.host.now() + show;
    this.deadline = null;
    this.later(show, () => this.afterMove());

    if (move.captures.length) {
      const by = this.game.players[move.player].name;
      const who = [...new Set(move.captures.map((c) => this.game!.players[c.player].name))];
      const n = move.captures.length;
      this.later(show, () =>
        this.note(`${by} captured ${n > 1 ? `${n} tokens of ` : ""}${who.join(" and ")}.`),
      );
      const talker = this.seats[move.player]?.kind === "bot" ? move.player : null;
      const victim = move.captures.find((c) => this.seats[c.player]?.kind === "bot")?.player;
      if (talker !== null && this.host.rng() < 0.3) {
        const line = BOT_CAPTURE[Math.floor(this.host.rng() * BOT_CAPTURE.length)];
        this.later(show + 200, () => this.say(talker, line));
      } else if (victim !== undefined && this.host.rng() < 0.3) {
        const line = BOT_CAPTURED[Math.floor(this.host.rng() * BOT_CAPTURED.length)];
        this.later(show + 200, () => this.say(victim, line));
      }
    }
    this.host.changed();
  }

  private afterMove() {
    this.busyUntil = null;
    const g = this.game;
    if (!g) return;
    const move = g.lastMove;
    if (move?.home && g.phase !== "finished" && g.finishOrder.at(-1) === move.owner) {
      const p = g.players[move.owner];
      if (allHome(p)) this.note(`${p.name} has every token home.`);
    }
    if (g.phase === "finished") {
      this.clearTimers();
      this.deadline = null;
      const names = g.winners.map((i) => g.players[i].name).join(" and ");
      this.note(`${names} ${g.winners.length > 1 ? "win" : "wins"}!`);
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
    this.busyUntil = null;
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
