/**
 * One lukamari table: seats, host, chat, bots and the round timers.
 *
 * It knows nothing about networks. The game server wraps it in a Colyseus
 * room (one connection per player), and the web page wraps it for a solo
 * game against bots in the browser. Both give it a TableHost.
 */
import { BOT_LINES_FOUND, BOT_LINES_SEEK, BOT_NAMES, hiderBot, SeekerBrain } from "./bots";
import { distance } from "./map";
import {
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  cleanName,
  SEATS,
  type TableView,
} from "./protocol";
import {
  beginSeeking,
  type Config,
  createGame,
  type GameState,
  type GameSummary,
  guess,
  hide,
  nextRound,
  RuleError,
  renamePlayer,
  rustle,
  seekerOf,
  sneak,
  summarize,
  timeUp,
  winners,
} from "./rules";
import { viewFor as gameViewFor } from "./view";

export interface Timing {
  config: Partial<Config>;
  /** Bots pick a hiding place after a pause in this range. */
  botHide: readonly [number, number];
  /** A bot seeker taps something this often. */
  botGuess: readonly [number, number];
  /** Bot hiders think about sneaking this often. */
  botSneakCheck: number;
  /** Each hiding player twitches about once per this long; decoys much less. */
  hiderRustleEvery: number;
  decoyRustleEvery: number;
  /** When only bots are hiding and all have hidden, seeking starts this soon. */
  botsReady: number;
  /** Time to see the reveal before the next round. */
  result: number;
  chatGap: number;
}

/** Normal speed. speed=10 makes everything 10x faster (tests). */
export function makeTiming(speed = 1): Timing {
  const s = Math.max(0.01, speed || 1);
  const ms = (n: number) => Math.round(n / s);
  return {
    config: {
      hideMs: ms(25_000),
      seekMs: ms(180_000),
      penaltyMs: ms(10_000),
      sneakCooldownMs: ms(15_000),
      msPerHiderPoint: ms(3_000),
    },
    botHide: [ms(2_000), ms(7_000)],
    botGuess: [ms(3_500), ms(7_000)],
    botSneakCheck: ms(3_000),
    hiderRustleEvery: ms(22_000),
    decoyRustleEvery: ms(75_000),
    botsReady: ms(2_500),
    result: ms(9_000),
    chatGap: 600,
  };
}

export interface TableHost {
  now(): number;
  later(ms: number, fn: () => void): () => void;
  rng(): number;
  changed(): void;
  chat(line: ChatLine): void;
  oops(clientId: string, text: string): void;
  finished?(summary: GameSummary, table: { code: string; seats: Seat[] }): void;
}

export interface Seat {
  name: string;
  kind: "human" | "bot";
  clientId: string | null;
  connected: boolean;
  lastChat: number;
}

const between = ([a, b]: readonly [number, number], rng: () => number) => a + (b - a) * rng();

export class LukamariTable {
  readonly code: string;
  readonly timing: Timing;
  seats: (Seat | null)[] = Array(SEATS).fill(null);
  hostSeat = 0;
  game: GameState | null = null;
  deadline: number | null = null;
  chatLines: ChatLine[] = [];

  private chatId = 0;
  private timers: (() => void)[] = [];
  private endTimer: (() => void) | null = null;
  private brain = new SeekerBrain();
  private missCount = 0;

  constructor(
    private readonly host: TableHost,
    opts: { code: string; timing?: Timing },
  ) {
    this.code = opts.code;
    this.timing = opts.timing ?? makeTiming();
  }

  // ---- people coming and going ----------------------------------------

  join(clientId: string, rawName: unknown): number {
    const name = this.uniqueName(cleanName(rawName) || "Player");
    const seat = this.game
      ? this.seats.findIndex((s) => s?.kind === "bot")
      : this.seats.findIndex((s) => s === null);
    if (seat < 0) throw new Error("This courtyard is full.");
    const isFirst = this.seats.every((s) => s === null || s.kind === "bot");
    const wasBot = this.seats[seat];
    this.seats[seat] = { name, kind: "human", clientId, connected: true, lastChat: -Infinity };
    if (isFirst || this.seats[this.hostSeat]?.kind !== "human") this.hostSeat = seat;
    if (this.game) {
      this.game = renamePlayer(this.game, String(seat), name, false);
      this.note(`${name} took ${wasBot?.name ?? "a bot"}'s place.`);
    } else {
      this.note(`${name} joined.`);
    }
    this.changed();
    return seat;
  }

  drop(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    this.seats[seat]!.connected = false;
    this.changed();
  }

  reconnect(clientId: string) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    this.seats[seat]!.connected = true;
    this.changed();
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
      this.game = renamePlayer(this.game, String(seat), s.name, true);
      this.note(`${s.name} left. A bot is playing for them.`);
      this.wakeBot(seat);
    }
    if (seat === this.hostSeat) this.passHost();
    this.changed();
  }

  dispose() {
    this.clearTimers();
  }

  /** People (not bots) seated now. */
  get humanCount(): number {
    return this.seats.filter((s) => s?.kind === "human").length;
  }

  /** A game is running (or showing its final scores). */
  isPlaying(): boolean {
    return this.game !== null;
  }

  /** Start now: bots take every empty place. For the shared lobby. */
  startNow() {
    if (!this.game && this.humanCount > 0) this.startGame();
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
        if (!this.game) this.startGame();
        return;
      case "hide":
        this.tryRule(clientId, () => hide(this.game!, id, m.spot, m.kind));
        this.checkBotsReady();
        return;
      case "guess":
        this.doGuess(clientId, id, m.spot);
        return;
      case "sneak":
        this.tryRule(clientId, () => sneak(this.game!, id, m.spot, m.kind, this.host.now()));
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
    return {
      code: this.code,
      stage: this.game ? "playing" : "lobby",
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
      game: this.game ? gameViewFor(this.game, mySeat === null ? null : String(mySeat)) : null,
      now: this.host.now(),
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
      { config: this.timing.config, rng: this.host.rng, now: this.host.now() },
    );
    this.note("Lukamari! Everyone takes a turn as the seeker.");
    this.enterHiding();
  }

  private enterHiding() {
    this.clearTimers();
    const g = this.game!;
    this.brain = new SeekerBrain();
    this.missCount = 0;
    this.deadline = g.hideEndsAt;
    this.later(g.hideEndsAt - this.host.now(), () => this.enterSeeking());
    const seeker = this.seats[Number(seekerOf(g))];
    this.note(`Round ${g.round + 1}: ${seeker?.name} is the seeker. Everyone else, hide!`);
    g.hiders.forEach((h) => this.wakeBot(Number(h.id)));
    this.changed();
  }

  /** Make a bot do whatever its seat should be doing now. */
  private wakeBot(seat: number) {
    const g = this.game;
    if (!g || this.seats[seat]?.kind !== "bot") return;
    const id = String(seat);
    if (g.phase === "hiding" && id !== seekerOf(g)) {
      this.later(between(this.timing.botHide, this.host.rng), () => this.botHide(seat));
    }
    if (g.phase === "seeking" && id === seekerOf(g)) this.scheduleBotGuess();
  }

  private botHide(seat: number) {
    const g = this.game;
    if (g?.phase !== "hiding" || this.seats[seat]?.kind !== "bot") return;
    const pick = hiderBot.chooseHide(gameViewFor(g, String(seat)), this.host.rng);
    if (!pick) return;
    try {
      this.game = hide(g, String(seat), pick.spot, pick.kind);
    } catch {
      return;
    }
    this.changed();
    this.checkBotsReady();
  }

  /** In a game where only bots hide, don't keep the seeker waiting. */
  private checkBotsReady() {
    const g = this.game;
    if (g?.phase !== "hiding") return;
    const allBots = g.hiders.every((h) => this.seats[Number(h.id)]?.kind === "bot");
    if (!allBots || g.hiders.some((h) => h.spot === null)) return;
    const at = this.host.now() + this.timing.botsReady;
    if (at >= g.hideEndsAt) return;
    this.clearTimers();
    this.game = { ...g, hideEndsAt: at };
    this.deadline = at;
    this.later(this.timing.botsReady, () => this.enterSeeking());
    this.changed();
  }

  private enterSeeking() {
    if (this.game?.phase !== "hiding") return;
    this.clearTimers();
    this.game = beginSeeking(this.game, this.host.rng, this.host.now());
    this.armEndTimer();
    this.scheduleRustle();
    const seekerSeat = Number(seekerOf(this.game));
    if (this.seats[seekerSeat]?.kind === "bot") {
      this.scheduleBotGuess();
      const line = BOT_LINES_SEEK[Math.floor(this.host.rng() * BOT_LINES_SEEK.length)];
      this.later(600, () => this.say(seekerSeat, line));
    }
    this.later(this.timing.botSneakCheck, () => this.botSneaks());
    this.changed();
  }

  private armEndTimer() {
    this.endTimer?.();
    const g = this.game!;
    this.deadline = g.seekEndsAt;
    const ms = Math.max(0, (g.seekEndsAt ?? 0) - this.host.now());
    this.endTimer = this.host.later(ms, () => {
      if (this.game?.phase !== "seeking") return;
      this.game = timeUp(this.game, Math.max(this.host.now(), this.game.seekEndsAt ?? 0));
      this.afterRoundMaybe();
    });
  }

  private doGuess(clientId: string | null, id: string, spot: unknown) {
    const before = this.game;
    if (!before) return;
    try {
      this.game = guess(before, id, spot, this.host.now());
    } catch (e) {
      if (e instanceof RuleError && clientId) this.host.oops(clientId, e.message);
      return;
    }
    const last = this.game.guesses.at(-1) ?? this.game.lastResult;
    if (this.game.phase === "seeking" && last && "hit" in last) {
      if (last.hit && last.foundId) {
        const s = Number(last.foundId);
        this.note(`${this.seats[s]?.name} was found!`);
        if (this.seats[s]?.kind === "bot") {
          const line = BOT_LINES_FOUND[Math.floor(this.host.rng() * BOT_LINES_FOUND.length)];
          this.later(700, () => this.say(s, line));
        }
      } else {
        this.missCount++;
      }
    }
    if (this.game.phase === "seeking") this.armEndTimer();
    this.afterRoundMaybe();
  }

  private scheduleBotGuess() {
    this.later(between(this.timing.botGuess, this.host.rng), () => {
      const g = this.game;
      if (g?.phase !== "seeking") return;
      const seat = Number(seekerOf(g));
      if (this.seats[seat]?.kind !== "bot") return;
      const view = gameViewFor(g, String(seat));
      this.brain.observe(view);
      const spot = this.brain.chooseGuess(view, this.host.rng);
      if (spot !== null) this.doGuess(null, String(seat), spot);
      if (this.game?.phase === "seeking") this.scheduleBotGuess();
    });
  }

  private lastSeenMisses = 0;

  private botSneaks() {
    const g = this.game;
    if (g?.phase !== "seeking") return;
    const newMisses = g.guesses
      .filter((x) => !x.hit)
      .slice(this.lastSeenMisses)
      .map((x) => x.spot);
    this.lastSeenMisses += newMisses.length;
    const now = this.host.now();
    for (const h of g.hiders) {
      const seat = Number(h.id);
      if (this.seats[seat]?.kind !== "bot" || h.found || h.spot === null) continue;
      const view = gameViewFor(this.game!, h.id);
      const missedNear = newMisses.some((s) => distance(s, h.spot!) < 200);
      const move = hiderBot.maybeSneak(view, this.host.rng, now, missedNear, g.config.sneakRange);
      if (!move) continue;
      try {
        this.game = sneak(this.game!, h.id, move.spot, move.kind, now);
      } catch {
        // Someone else moved there first.
      }
    }
    this.changed();
    this.later(this.timing.botSneakCheck, () => this.botSneaks());
  }

  /** Props twitch now and then. Hiders twitch more often than decoys: that's the clue. */
  private scheduleRustle() {
    const g = this.game;
    if (g?.phase !== "seeking") return;
    const hiders = g.hiders.filter((h) => !h.found && h.spot !== null);
    const decoys = Object.keys(g.decoys).map(Number);
    const hRate = hiders.length / this.timing.hiderRustleEvery;
    const dRate = decoys.length / this.timing.decoyRustleEvery;
    const rate = hRate + dRate;
    if (rate <= 0) return;
    const wait = Math.min(-Math.log(1 - this.host.rng() * 0.95) / rate, 8 / rate);
    this.later(wait, () => {
      const now = this.game;
      if (now?.phase !== "seeking") return;
      const live = now.hiders.filter((h) => !h.found && h.spot !== null);
      const pickHider = this.host.rng() < hRate / rate && live.length > 0;
      const spot = pickHider
        ? live[Math.floor(this.host.rng() * live.length)].spot!
        : decoys[Math.floor(this.host.rng() * decoys.length)];
      if (spot !== undefined) {
        this.game = rustle(now, spot, this.host.now());
        this.changed();
      }
      this.scheduleRustle();
    });
  }

  private afterRoundMaybe() {
    const g = this.game;
    if (!g) return;
    if (g.phase !== "roundOver") {
      this.changed();
      return;
    }
    this.clearTimers();
    const r = g.lastResult!;
    const seeker = this.seats[Number(r.seekerId)]?.name;
    this.note(
      r.allFound
        ? `${seeker} found everyone!`
        : `Time's up! ${seeker} found ${r.foundIds.length} of ${g.hiders.length}.`,
    );
    this.deadline = this.host.now() + this.timing.result;
    this.later(this.timing.result, () => this.doNext());
    this.changed();
  }

  private doNext() {
    if (this.game?.phase !== "roundOver") return;
    this.game = nextRound(this.game, this.host.rng, this.host.now());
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
      this.changed();
      return;
    }
    this.enterHiding();
  }

  private backToLobby() {
    this.clearTimers();
    this.game = null;
    this.deadline = null;
    this.seats = this.seats.map((s) => (s?.kind === "human" ? s : null));
    this.note("Back to the courtyard. The host can start a new game.");
    this.changed();
  }

  // ---- helpers ---------------------------------------------------------

  private changed() {
    const g = this.game;
    if (g?.phase === "seeking") {
      const seat = Number(seekerOf(g));
      if (this.seats[seat]?.kind === "bot") this.brain.observe(gameViewFor(g, String(seat)));
    }
    this.host.changed();
  }

  private tryRule(clientId: string, fn: () => GameState) {
    if (!this.game) return;
    try {
      this.game = fn();
      this.changed();
    } catch (e) {
      if (e instanceof RuleError) this.host.oops(clientId, e.message);
      else throw e;
    }
  }

  private later(ms: number, fn: () => void) {
    this.timers.push(this.host.later(Math.max(0, ms), fn));
  }

  private clearTimers() {
    for (const cancel of this.timers) cancel();
    this.timers = [];
    this.endTimer?.();
    this.endTimer = null;
    this.lastSeenMisses = 0;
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
