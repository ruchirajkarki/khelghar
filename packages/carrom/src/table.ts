/**
 * One carrom table: seats, host, the agreed rules, chat, bots, the shot
 * clock and the pause while a shot rolls.
 *
 * It knows nothing about networks. The game server wraps it in a Colyseus
 * room, and the web page wraps it for a game against bots in the browser.
 */

import type { LobbyInfo } from "@khelghar/lobby";
import { BOT_NAMES, chooseShot } from "./bot";
import {
  createGame,
  type GameState,
  matchWinners,
  nextBoard,
  playShot,
  RuleError,
  seatsOfTeam,
  skipTurn,
} from "./game";
import { STEP_HZ } from "./physics";
import {
  type AimView,
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  cleanName,
  MAX_SEATS,
  type TableView,
} from "./protocol";
import { type CarromRules, DEFAULT_RULES, sanitizeRules } from "./rules";

export interface Timing {
  /** A bot thinks this long before its shot. */
  botThink: readonly [number, number];
  /** Shown result between boards. */
  boardPause: number;
  /** Extra breath after a shot settles, before the next turn. */
  afterShot: number;
  /** Playback speed of shots: 1 is real time. */
  playback: number;
  chatGap: number;
  aimGap: number;
}

/** Normal speed. speed=10 makes everything 10x faster (tests). */
export function makeTiming(speed = 1): Timing {
  const s = Math.max(0.01, speed || 1);
  const ms = (n: number) => Math.round(n / s);
  return {
    botThink: [ms(900), ms(1_800)],
    boardPause: ms(6_000),
    afterShot: ms(500),
    playback: s,
    chatGap: 600,
    aimGap: 40,
  };
}

export interface TableHost {
  now(): number;
  later(ms: number, fn: () => void): () => void;
  rng(): number;
  changed(): void;
  chat(line: ChatLine): void;
  /** Live aim of the player on turn, for everyone else. */
  aim?(aim: AimView): void;
  oops(clientId: string, text: string): void;
  finished?(game: GameState, table: { code: string; seats: Seat[] }): void;
  /** Shared lobby hooks (online only): a match started / the table waits again / lobby state for the view. */
  started?(): void;
  waiting?(): void;
  lobby?(): LobbyInfo | null;
}

export interface Seat {
  name: string;
  kind: "human" | "bot";
  clientId: string | null;
  connected: boolean;
  lastChat: number;
  lastAim: number;
}

const BOT_LINES_GOOD = [
  "Shabash! 🎯",
  "Did you see that cut?",
  "Powder is just right today.",
  "Ekdam ramro!",
];
const BOT_LINES_FOUL = ["Aiya, the striker…", "My finger slipped.", "That pocket is hungry."];

export class CarromTable {
  readonly code: string;
  readonly rulesLocked: boolean;
  rules: CarromRules;
  seats: (Seat | null)[] = Array(MAX_SEATS).fill(null);
  hostSeat = 0;
  game: GameState | null = null;
  deadline: number | null = null;
  rollingUntil: number | null = null;
  chatLines: ChatLine[] = [];
  readonly timing: Timing;

  private chatId = 0;
  private timers: (() => void)[] = [];

  constructor(
    private readonly host: TableHost,
    opts: { code: string; rules?: unknown; quick?: boolean; timing?: Timing },
  ) {
    this.code = opts.code;
    this.rulesLocked = !!opts.quick;
    this.rules = opts.quick ? DEFAULT_RULES : sanitizeRules(opts.rules);
    this.timing = opts.timing ?? makeTiming();
  }

  // ---- people ------------------------------------------------------------

  join(clientId: string, rawName: unknown): number {
    const name = this.uniqueName(cleanName(rawName) || "Player");
    const n = this.rules.seats;
    const seat = this.game
      ? this.seats.findIndex((s, i) => i < n && s?.kind === "bot")
      : this.seats.findIndex((s, i) => i < n && s === null);
    if (seat < 0) throw new Error("This table is full.");
    const isFirst = this.seats.every((s) => s === null || s.kind === "bot");
    const wasBot = this.seats[seat];
    this.seats[seat] = {
      name,
      kind: "human",
      clientId,
      connected: true,
      lastChat: -Infinity,
      lastAim: -Infinity,
    };
    if (isFirst || this.seats[this.hostSeat]?.kind !== "human") this.hostSeat = seat;
    if (this.game) {
      this.game = rename(this.game, seat, name, false);
      this.note(`${name} took ${wasBot?.name ?? "a bot"}'s seat.`);
      if (this.game.turn === seat && this.game.phase === "aim" && this.rollingUntil === null)
        this.enterTurn();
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
      this.seats[seat] = { ...s, kind: "bot", clientId: null, connected: true };
      this.game = rename(this.game, seat, s.name, true);
      this.note(`${s.name} left. A bot is playing their seat.`);
      if (this.game.turn === seat && this.game.phase === "aim" && this.rollingUntil === null)
        this.enterTurn();
    }
    if (seat === this.hostSeat) this.passHost();
    this.host.changed();
  }

  dispose() {
    this.clearTimers();
  }

  // ---- messages ----------------------------------------------------------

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
        if (this.game)
          return this.host.oops(clientId, "The rules are locked once the match starts.");
        if (seat !== this.hostSeat)
          return this.host.oops(clientId, "Only the host can change the rules.");
        if (this.rulesLocked)
          return this.host.oops(clientId, "Quick play uses the standard rules.");
        const next = sanitizeRules(m.rules, this.rules);
        const humansBeyond = this.seats.some((s, i) => i >= next.seats && s !== null);
        if (humansBeyond)
          return this.host.oops(clientId, "Too many players are seated for 2 seats.");
        this.rules = next;
        this.host.changed();
        return;
      }
      case "start":
        if (seat !== this.hostSeat) return this.host.oops(clientId, "Only the host can start.");
        if (!this.game) this.startGame();
        return;
      case "shoot": {
        const g = this.game;
        if (!g || g.phase !== "aim") return;
        if (this.rollingUntil !== null)
          return this.host.oops(clientId, "Wait for the coins to stop.");
        if (g.turn !== seat) return this.host.oops(clientId, "It's not your turn.");
        try {
          this.applyShot(seat, m.shot as never);
        } catch (e) {
          if (e instanceof RuleError) this.host.oops(clientId, e.message);
          else throw e;
        }
        return;
      }
      case "aim": {
        const g = this.game;
        const s = this.seats[seat]!;
        if (!g || g.turn !== seat || this.rollingUntil !== null || !this.host.aim) return;
        const now = this.host.now();
        if (now - s.lastAim < this.timing.aimGap) return;
        s.lastAim = now;
        const num = (v: unknown, lo: number, hi: number) =>
          typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0;
        this.host.aim({
          seat,
          t: num(m.t, 0, 1),
          dx: num(m.dx, -1, 1),
          dy: num(m.dy, -1, 1),
          pull: num(m.pull, 0, 1),
        });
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

  // ---- views -------------------------------------------------------------

  viewFor(clientId: string | null): TableView {
    const mySeat = clientId === null ? null : this.seatOf(clientId);
    return {
      code: this.code,
      stage: this.game ? "playing" : "lobby",
      rules: this.rules,
      rulesLocked: this.rulesLocked,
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
      rollingUntil: this.rollingUntil,
      lobby: this.host.lobby?.() ?? null,
    };
  }

  seatOf(clientId: string): number | null {
    const i = this.seats.findIndex((s) => s?.clientId === clientId);
    return i < 0 ? null : i;
  }

  /** People (not bots) seated. */
  humanCount() {
    return this.seats.filter((s) => s?.kind === "human").length;
  }

  /** The shared lobby's "start now": bots take the empty seats. */
  startWithBots() {
    if (!this.game) this.startGame();
  }

  // ---- game flow ---------------------------------------------------------

  private startGame() {
    const n = this.rules.seats;
    const taken = this.seats.filter((s): s is Seat => s !== null).map((s) => s.name);
    const free = BOT_NAMES.filter((x) => !taken.includes(x));
    this.seats = this.seats.map((s, i) => {
      if (i >= n) return null;
      if (s) return s;
      const name = free.splice(Math.floor(this.host.rng() * free.length), 1)[0] ?? "Bot";
      return {
        name,
        kind: "bot",
        clientId: null,
        connected: true,
        lastChat: -Infinity,
        lastAim: -Infinity,
      };
    });
    this.game = createGame(
      this.seats
        .slice(0, n)
        .map((s, i) => ({ id: String(i), name: s!.name, isBot: s!.kind === "bot" })),
      this.rules,
    );
    if (this.rules.variant === "classic") {
      const names = (team: number) =>
        seatsOfTeam(this.rules, team)
          .map((i) => this.seats[i]!.name)
          .join(" & ");
      this.note(`Game on! ${names(0)} play white and break; ${names(1)} play black.`);
    } else {
      this.note(`Point carrom! Any coin you pocket is yours. ${this.seats[0]!.name} breaks.`);
    }
    this.host.started?.();
    this.enterTurn();
  }

  private enterTurn() {
    this.clearTimers();
    const g = this.game;
    if (!g || g.phase !== "aim") return;
    const seat = g.turn;
    if (this.seats[seat]?.kind === "bot") {
      this.deadline = null;
      const [lo, hi] = this.timing.botThink;
      this.later(lo + Math.floor(this.host.rng() * (hi - lo + 1)), () => this.botShot(seat));
    } else if (this.rules.turnSeconds > 0) {
      const ms = Math.round((this.rules.turnSeconds * 1000) / this.timing.playback);
      this.deadline = this.host.now() + ms;
      this.later(ms, () => this.timeUp(seat));
    } else {
      this.deadline = null;
    }
    this.host.changed();
  }

  private botShot(seat: number) {
    const g = this.game;
    if (!g || g.phase !== "aim" || g.turn !== seat || this.seats[seat]?.kind !== "bot") return;
    const shot = chooseShot(g, seat, this.rules.botLevel, () => this.host.rng());
    try {
      this.applyShot(seat, shot);
    } catch {
      this.game = skipTurn(g, seat);
      this.enterTurn();
    }
  }

  private timeUp(seat: number) {
    const g = this.game;
    if (!g || g.phase !== "aim" || g.turn !== seat) return;
    this.game = skipTurn(g, seat);
    this.note(`${this.seats[seat]!.name} ran out of time. Next turn.`);
    this.enterTurn();
  }

  private applyShot(seat: number, shot: Parameters<typeof playShot>[2]) {
    const { game, record } = playShot(this.game!, seat, shot);
    this.clearTimers();
    this.game = game;
    this.deadline = null;
    const rollMs = Math.round(((record.steps / STEP_HZ) * 1000) / this.timing.playback);
    this.rollingUntil = this.host.now() + rollMs;
    this.later(rollMs + this.timing.afterShot, () =>
      this.afterShot(record.notes, record.foul, seat),
    );
    this.host.changed();
  }

  private afterShot(notes: string[], foul: boolean, seat: number) {
    this.rollingUntil = null;
    for (const n of notes) this.note(n);
    if (this.seats[seat]?.kind === "bot" && this.host.rng() < 0.3) {
      const g = this.game!;
      const good = !foul && g.turn === seat;
      if (foul || good) {
        const lines = foul ? BOT_LINES_FOUL : BOT_LINES_GOOD;
        this.say(seat, lines[Math.floor(this.host.rng() * lines.length)]);
      }
    }
    const g = this.game!;
    if (g.phase === "boardOver") {
      this.deadline = this.host.now() + this.timing.boardPause;
      this.later(this.timing.boardPause, () => {
        if (this.game?.phase !== "boardOver") return;
        this.game = nextBoard(this.game);
        this.note(`Board ${this.game.board}. ${this.seats[this.game.turn]!.name} breaks.`);
        this.enterTurn();
      });
      this.host.changed();
      return;
    }
    if (g.phase === "finished") {
      this.deadline = null;
      const w = matchWinners(g);
      const names =
        g.rules.variant === "classic"
          ? w.flatMap((team) => seatsOfTeam(g.rules, team).map((i) => this.seats[i]!.name))
          : w.map((i) => this.seats[i]!.name);
      this.note(`Match over! ${names.join(" & ")} ${names.length > 1 ? "win" : "wins"}.`);
      try {
        this.host.finished?.(g, {
          code: this.code,
          seats: this.seats.filter((s): s is Seat => s !== null),
        });
      } catch {
        // The progress hook must never break a table.
      }
      this.host.changed();
      return;
    }
    this.enterTurn();
  }

  private backToLobby() {
    this.clearTimers();
    this.game = null;
    this.deadline = null;
    this.rollingUntil = null;
    this.seats = this.seats.map((s) => (s?.kind === "human" ? s : null));
    this.note("Back to the lobby. The host can change the rules and start again.");
    this.host.changed();
    this.host.waiting?.();
  }

  // ---- helpers -----------------------------------------------------------

  private later(ms: number, fn: () => void) {
    this.timers.push(this.host.later(ms, fn));
  }

  private clearTimers() {
    for (const c of this.timers) c();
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
      const c = `${name.slice(0, 13)} ${n}`;
      if (!taken.has(c.toLowerCase())) return c;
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

function rename(g: GameState, seat: number, name: string, isBot: boolean): GameState {
  return { ...g, players: g.players.map((p, i) => (i === seat ? { ...p, name, isBot } : p)) };
}
