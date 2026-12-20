/**
 * One Lakhe chase table: seats, host, settings, chat, bots and the clock
 * that moves the game on (TICK_MS).
 *
 * It knows nothing about networks. The game server wraps it in a Colyseus
 * room (one connection per player), and the web page wraps it for a solo
 * game against bots in the browser. Both give it a TableHost.
 */
import { BOT_LINES_CAUGHT, BOT_LINES_START, BOT_NAMES, type BotBrain, botsThink } from "./bots";
import {
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  cleanName,
  SEATS,
  type Snapshot,
  type TableView,
  TICK_MS,
} from "./protocol";
import {
  type Config,
  cleanSettings,
  createGame,
  DEFAULT_SETTINGS,
  dash,
  drainEvents,
  endRound,
  type GameEvent,
  type GameState,
  type GameSummary,
  MIN_PLAYERS,
  nextRound,
  type Phase,
  renamePlayer,
  type Settings,
  setStick,
  step,
  summarize,
  winners,
} from "./rules";

export interface Timing {
  tickMs: number;
  /** How long the round's result shows before the next round. */
  resultMs: number;
  chatGap: number;
  config: Partial<Config>;
}

/** Normal speed. speed=10 makes the waits 10x shorter (tests). */
export function makeTiming(speed = 1): Timing {
  const s = Math.max(0.01, speed || 1);
  const ms = (n: number) => Math.round(n / s);
  return {
    tickMs: TICK_MS,
    resultMs: ms(6_000),
    chatGap: 600,
    config: {
      readyMs: ms(3_000),
      maskOnMs: ms(1_500),
      chaseMsPerSec: ms(1_000),
      msPerFreePoint: ms(1_000),
    },
  };
}

export interface TableHost {
  now(): number;
  later(ms: number, fn: () => void): () => void;
  rng(): number;
  /** Seats, settings, phase or results changed: send everyone their table view. */
  changed(): void;
  /** Where everyone is, every tick while a round runs. */
  snap(s: Snapshot): void;
  chat(line: ChatLine): void;
  oops(clientId: string, text: string): void;
  finished?(summary: GameSummary, table: { code: string; seats: (Seat | null)[] }): void;
  /** The game started (the shared lobby locks quick-play rooms). */
  started?(): void;
  /** Back to waiting for a new game. */
  waiting?(): void;
}

export interface Seat {
  name: string;
  kind: "human" | "bot";
  clientId: string | null;
  connected: boolean;
  lastChat: number;
}

export class LakheTable {
  readonly code: string;
  readonly timing: Timing;
  seats: (Seat | null)[] = Array(SEATS).fill(null);
  hostSeat = 0;
  settings: Settings;
  game: GameState | null = null;
  chatLines: ChatLine[] = [];

  private chatId = 0;
  private timers: (() => void)[] = [];
  private ticking: (() => void) | null = null;
  private brains = new Map<string, BotBrain>();

  constructor(
    private readonly host: TableHost,
    opts: { code: string; timing?: Timing; settings?: Partial<Settings> },
  ) {
    this.code = opts.code;
    this.timing = opts.timing ?? makeTiming();
    this.settings = cleanSettings(opts.settings ?? {}, DEFAULT_SETTINGS);
  }

  /** Seats in use at this table (the host's size setting). */
  get size() {
    return this.settings.size;
  }

  humanCount() {
    return this.seats.filter((s) => s?.kind === "human").length;
  }

  isPlaying() {
    return this.game !== null;
  }

  // ---- people coming and going ----------------------------------------

  join(clientId: string, rawName: unknown): number {
    const name = this.uniqueName(cleanName(rawName) || "Player");
    const seat = this.game
      ? this.seats.findIndex((s) => s?.kind === "bot")
      : this.seats.findIndex((s, i) => s === null && i < this.size);
    if (seat < 0) throw new Error("This table is full.");
    const isFirst = this.seats.every((s) => s === null || s.kind === "bot");
    const wasBot = this.seats[seat];
    this.seats[seat] = { name, kind: "human", clientId, connected: true, lastChat: -Infinity };
    if (isFirst || this.seats[this.hostSeat]?.kind !== "human") this.hostSeat = seat;
    if (this.game) {
      renamePlayer(this.game, String(seat), name, false);
      this.note(`${name} took ${wasBot?.name ?? "a bot"}'s place.`);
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
    if (this.game) setStick(this.game, String(seat), 0, 0);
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
      renamePlayer(this.game, String(seat), s.name, true);
      this.note(`${s.name} left. A bot is running for them.`);
    }
    if (seat === this.hostSeat) this.passHost();
    this.host.changed();
  }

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
    const id = String(seat);
    switch (type) {
      case "start":
        if (seat !== this.hostSeat) return this.host.oops(clientId, "Only the host can start.");
        if (!this.game) this.startWithBots();
        return;
      case "settings":
        if (seat !== this.hostSeat)
          return this.host.oops(clientId, "Only the host can change the rules.");
        if (this.game) return;
        this.changeSettings(clientId, m);
        return;
      case "stick":
        if (this.game) setStick(this.game, id, m.x, m.y);
        return;
      case "dash":
        if (this.game) dash(this.game, id, this.host.now());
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
    return this.viewForSeat(mySeat);
  }

  viewForSeat(mySeat: number | null): TableView {
    const g = this.game;
    const deadline = !g
      ? null
      : g.phase === "ready"
        ? g.readyEndsAt
        : g.phase === "chase"
          ? g.chaseEndsAt
          : g.phase === "roundOver"
            ? this.nextRoundAt
            : null;
    return {
      code: this.code,
      stage: g ? "playing" : "lobby",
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
      hostSeat: this.hostSeat,
      settings: g ? g.settings : this.settings,
      phase: g ? g.phase : null,
      round: g ? g.round : 0,
      starters: g ? g.runners.filter((r) => r.starter).map((r) => Number(r.id)) : [],
      scores: this.seats.map((_, i) => g?.runners.find((r) => r.id === String(i))?.score ?? null),
      lastResult: g?.lastResult ?? null,
      summary: g?.phase === "finished" ? summarize(g) : null,
      now: this.host.now(),
      deadline,
    };
  }

  /** Everyone's position now. */
  snapshot(events: GameEvent[] = []): Snapshot | null {
    const g = this.game;
    if (!g) return null;
    const now = this.host.now();
    const r1 = (n: number) => Math.round(n * 10) / 10;
    const left = (t: number) => Math.max(0, Math.round(t - now));
    return {
      t: now,
      ph: g.phase,
      end: g.phase === "ready" ? g.readyEndsAt : g.chaseEndsAt,
      run: g.runners.map((r) => ({
        i: Number(r.id),
        x: r1(r.x),
        y: r1(r.y),
        f: Math.round(r.face * 100) / 100,
        l: r.role === "lakhe" ? 1 : 0,
        s: r.starter ? 1 : 0,
        z: g.phase === "ready" && r.role === "lakhe" ? left(g.readyEndsAt) : left(r.frozenUntil),
        d: left(r.dashUntil),
        r: left(r.dashReadyAt),
        sx: Math.round(r.stickX * 100) / 100,
        sy: Math.round(r.stickY * 100) / 100,
      })),
      sw: g.sweets.map((s) => [s.id, s.x, s.y, s.kind]),
      ev: events,
    };
  }

  seatOf(clientId: string): number | null {
    const i = this.seats.findIndex((s) => s?.clientId === clientId);
    return i < 0 ? null : i;
  }

  // ---- game flow -------------------------------------------------------

  private nextRoundAt: number | null = null;

  /** Fill the empty seats with bots and start. */
  startWithBots() {
    if (this.game) return;
    const used = new Set(this.seats.filter(Boolean).map((s) => s!.name));
    const names = BOT_NAMES.filter((n) => !used.has(n));
    for (let i = 0; i < this.size; i++) {
      if (this.seats[i]) continue;
      const name = names.splice(Math.floor(this.host.rng() * names.length), 1)[0] ?? `Bot ${i + 1}`;
      this.seats[i] = { name, kind: "bot", clientId: null, connected: true, lastChat: -Infinity };
    }
    const players = this.seats
      .map((s, i) => (s ? { id: String(i), name: s.name, isBot: s.kind === "bot" } : null))
      .filter((p): p is NonNullable<typeof p> => p !== null);
    if (players.length < MIN_PLAYERS) return;
    this.brains.clear();
    this.game = createGame(players, {
      settings: this.settings,
      config: this.timing.config,
      rng: this.host.rng,
      now: this.host.now(),
    });
    this.note(`Round 1. ${this.startersText()}`);
    this.botShout(BOT_LINES_START);
    this.host.started?.();
    this.host.changed();
    this.startTicking();
  }

  private startTicking() {
    this.ticking?.();
    const loop = () => {
      this.ticking = this.host.later(this.timing.tickMs, () => {
        this.tick();
        if (this.game && (this.game.phase === "ready" || this.game.phase === "chase")) loop();
        else this.ticking = null;
      });
    };
    loop();
  }

  /** One step of the clock (public so tests can drive it). */
  tick() {
    const g = this.game;
    if (!g || (g.phase !== "ready" && g.phase !== "chase")) return;
    const now = this.host.now();
    const before = g.phase;
    const bots = this.seats.flatMap((s, i) => (s?.kind === "bot" ? [String(i)] : []));
    botsThink(g, bots, this.brains, now, this.host.rng);
    step(g, now, this.host.rng);
    const events = drainEvents(g);
    for (const e of events) {
      if (e.kind === "catch") {
        const who = this.seats[Number(e.who)];
        const by = this.seats[Number(e.by)];
        this.note(`${by?.name ?? "The Lakhe"} caught ${who?.name ?? "a kid"}!`);
        if (who?.kind === "bot" && this.host.rng() < 0.4)
          this.say(Number(e.who), this.pickLine(BOT_LINES_CAUGHT));
      }
    }
    const snap = this.snapshot(events);
    if (snap) this.host.snap(snap);
    if (g.phase !== before) this.afterPhase();
  }

  private afterPhase() {
    const g = this.game!;
    if (g.phase === "chase") {
      this.note("Go! The Lakhe is loose.");
    } else if (g.phase === "roundOver") {
      const r = g.lastResult!;
      const names = r.winners.map((id) => this.seats[Number(id)]?.name ?? "?");
      if (r.reason === "time") {
        this.note(names.length ? `Time! ${listNames(names)} stayed free.` : "Time!");
      } else {
        this.note(
          `${listNames(names)} ${names.length > 1 ? "were" : "was"} the last kid standing!`,
        );
      }
      this.nextRoundAt = this.host.now() + this.timing.resultMs;
      this.timers.push(this.host.later(this.timing.resultMs, () => this.doNext()));
    }
    this.host.changed();
  }

  private doNext() {
    const g = this.game;
    if (!g || g.phase !== "roundOver") return;
    this.nextRoundAt = null;
    nextRound(g, this.host.rng, this.host.now());
    this.brains.clear();
    if ((g.phase as Phase) === "finished") {
      const w = winners(g).map((id) => this.seats[Number(id)]?.name ?? "?");
      this.note(`${listNames(w)} ${w.length > 1 ? "share the win" : "wins the game"}!`);
      this.host.finished?.(summarize(g), { code: this.code, seats: this.seats });
      this.host.changed();
      return;
    }
    this.note(`Round ${g.round + 1}. ${this.startersText()}`);
    this.host.changed();
    this.startTicking();
  }

  /** End the round now (tests, or a host's stop button later). */
  endRoundNow() {
    const g = this.game;
    if (!g || (g.phase !== "chase" && g.phase !== "ready")) return;
    endRound(g, this.host.now(), "time");
    this.afterPhase();
  }

  private startersText() {
    const g = this.game!;
    const names = g.runners.filter((r) => r.starter).map((r) => r.name);
    return `${listNames(names)} ${names.length > 1 ? "are" : "is"} the Lakhe. Kids, run!`;
  }

  private changeSettings(clientId: string, raw: Record<string, unknown>) {
    const next = cleanSettings(raw, this.settings);
    const seated = this.seats.filter(Boolean).length;
    if (next.size < seated) {
      return this.host.oops(clientId, `There are already ${seated} people here.`);
    }
    // Shrinking the table: move anyone in a seat past the new size down.
    if (next.size < this.size) {
      for (let i = next.size; i < SEATS; i++) {
        const s = this.seats[i];
        if (!s) continue;
        const free = this.seats.findIndex((o, j) => o === null && j < next.size);
        this.seats[free] = s;
        this.seats[i] = null;
        if (this.hostSeat === i) this.hostSeat = free;
      }
    }
    this.settings = next;
    this.host.changed();
  }

  private backToLobby() {
    this.clearTimers();
    this.game = null;
    this.nextRoundAt = null;
    this.seats = this.seats.map((s) => (s?.kind === "human" ? s : null));
    this.note("Back to the street. The host can start a new game.");
    this.host.changed();
    this.host.waiting?.();
  }

  // ---- helpers ---------------------------------------------------------

  private clearTimers() {
    for (const cancel of this.timers) cancel();
    this.timers = [];
    this.ticking?.();
    this.ticking = null;
  }

  private passHost() {
    const next = this.seats.findIndex((s) => s?.kind === "human");
    if (next >= 0 && next !== this.hostSeat) {
      this.hostSeat = next;
      this.note(`${this.seats[next]!.name} is the host now.`);
    }
  }

  private uniqueName(name: string) {
    const taken = new Set(this.seats.filter(Boolean).map((s) => s!.name.toLowerCase()));
    if (!taken.has(name.toLowerCase())) return name;
    for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`.toLowerCase())) return `${name} ${i}`;
  }

  private pickLine(lines: readonly string[]) {
    return lines[Math.floor(this.host.rng() * lines.length)]!;
  }

  private botShout(lines: readonly string[]) {
    const bots = this.seats.flatMap((s, i) => (s?.kind === "bot" ? [i] : []));
    if (!bots.length || this.host.rng() < 0.4) return;
    this.say(bots[Math.floor(this.host.rng() * bots.length)]!, this.pickLine(lines));
  }

  private say(seat: number, text: string) {
    const line = { id: ++this.chatId, seat, name: this.seats[seat]?.name ?? "?", text };
    this.chatLines = [...this.chatLines.slice(-49), line];
    this.host.chat(line);
  }

  private note(text: string) {
    const line = { id: ++this.chatId, seat: null, name: "", text };
    this.chatLines = [...this.chatLines.slice(-49), line];
    this.host.chat(line);
  }
}

function listNames(names: string[]) {
  if (names.length <= 1) return names[0] ?? "Nobody";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
