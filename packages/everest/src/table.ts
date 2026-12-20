/**
 * One Everest expedition table: seats (one per role), host, chat, bots and
 * the day timers.
 *
 * It knows nothing about networks. The game server wraps it in a Colyseus
 * room (one connection per player), and the web page wraps it for a solo
 * climb with three bot teammates in the browser. Both give it a TableHost
 * for time, randomness and sending.
 */
import { BOT_NAMES, type Bot, guideForecastLine, steadyBot } from "./bots";
import {
  CHAT_MAX,
  type ChatLine,
  type ClientMessages,
  cleanName,
  SEATS,
  type TableView,
} from "./protocol";
import {
  activeClimbers,
  allReady,
  atCamp,
  createGame,
  type DayChoice,
  type GameState,
  isActive,
  isOver,
  MAX_DAYS,
  nextDay,
  ROLE_INFO,
  ROLES,
  type Role,
  RuleError,
  resolveDay,
  scoreClimb,
  setChoice,
  setReady,
  viewFor,
  type Weather,
} from "./rules";

export interface Timing {
  /** How long the team has to plan each day; null waits for everyone (solo). */
  planning: number | null;
  /** A bot makes its choice after a pause in this range. */
  botChoose: readonly [number, number];
  /** Once everyone is ready, the day plays out after this short pause. */
  lastCall: number;
  /** How long the day's report shows; null waits for Continue (solo). */
  report: number | null;
  /** Least gap between two chat lines from one player. */
  chatGap: number;
}

/** Normal speed online. speed=10 makes everything 10x faster (tests). */
export function makeTiming(speed = 1, opts: { solo?: boolean } = {}): Timing {
  const s = Math.max(0.01, speed || 1);
  const ms = (n: number) => Math.round(n / s);
  return {
    planning: opts.solo ? null : ms(45_000),
    botChoose: opts.solo ? [ms(300), ms(900)] : [ms(1_500), ms(5_000)],
    lastCall: ms(opts.solo ? 300 : 900),
    report: opts.solo ? null : ms(12_000),
    chatGap: 600,
  };
}

export interface FinishedClimb {
  won: boolean;
  days: number;
  stars: number;
  points: number;
  climbers: { seat: number; name: string; role: Role; kind: "human" | "bot"; summited: boolean }[];
}

export interface TableHost {
  now(): number;
  /** Run fn after ms; returns a function that cancels it. */
  later(ms: number, fn: () => void): () => void;
  /** Randomness for events, bots and names. */
  rng(): number;
  /** The weather for the whole climb (secret; the server decides it). */
  weather(days: number): Weather[];
  /** The table changed: send each player their view. */
  changed(): void;
  chat(line: ChatLine): void;
  oops(clientId: string, text: string): void;
  /** A climb finished: the hook for the later coins / XP system. */
  finished?(result: FinishedClimb, table: { code: string }): void;
}

export interface Seat {
  name: string;
  kind: "human" | "bot";
  clientId: string | null;
  connected: boolean;
  lastChat: number;
}

export class EverestTable {
  readonly code: string;
  seats: (Seat | null)[] = Array(SEATS).fill(null);
  hostSeat = 0;
  game: GameState | null = null;
  deadline: number | null = null;
  continued = new Set<number>();
  chatLines: ChatLine[] = [];
  readonly timing: Timing;

  private chatId = 0;
  private timers: (() => void)[] = [];
  private readonly bot: Bot;

  constructor(
    private readonly host: TableHost,
    opts: { code: string; timing?: Timing; bot?: Bot },
  ) {
    this.code = opts.code;
    this.timing = opts.timing ?? makeTiming();
    this.bot = opts.bot ?? steadyBot;
  }

  // ---- people coming and going ----------------------------------------

  /** Seat a new person. Throws when the table is full. Returns their seat. */
  join(clientId: string, rawName: unknown, wanted?: unknown): number {
    const name = this.uniqueName(cleanName(rawName) || "Climber");
    const want = ROLES.indexOf(wanted as Role);
    const free = (i: number) =>
      this.game ? this.seats[i]?.kind === "bot" : this.seats[i] === null;
    const seat = want >= 0 && free(want) ? want : this.seats.findIndex((_, i) => free(i));
    if (seat < 0) throw new Error("This expedition is full.");
    const isFirst = this.seats.every((s) => s === null || s.kind === "bot");
    const was = this.seats[seat];
    this.seats[seat] = { name, kind: "human", clientId, connected: true, lastChat: -Infinity };
    if (isFirst || this.seats[this.hostSeat]?.kind !== "human") this.hostSeat = seat;
    if (this.game) {
      this.game = rename(this.game, seat, name, false);
      this.note(`${name} took over from ${was?.name ?? "a bot"} as ${roleName(seat)}.`);
    } else {
      this.note(`${name} joined as ${roleName(seat)}.`);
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
      // Keep the climb going: a bot climbs in their place.
      this.seats[seat] = { ...s, kind: "bot", clientId: null, connected: true };
      this.game = rename(this.game, seat, s.name, true);
      this.note(`${s.name} left. A bot climbs as ${roleName(seat)} now.`);
      if (this.game.phase === "planning" && !this.game.ready[String(seat)]) {
        this.later(between(this.timing.botChoose, this.host.rng), () => this.botChoose(seat));
      }
      this.checkContinue();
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
      case "takeRole": {
        if (this.game) return;
        const to = ROLES.indexOf(m.role as Role);
        if (to < 0 || to === seat) return;
        if (this.seats[to] !== null) {
          this.host.oops(clientId, `${this.seats[to]!.name} is the ${roleName(to)}.`);
          return;
        }
        this.seats[to] = this.seats[seat];
        this.seats[seat] = null;
        if (this.hostSeat === seat) this.hostSeat = to;
        this.host.changed();
        return;
      }
      case "start":
        if (seat !== this.hostSeat || this.game) return;
        this.startGame();
        return;
      case "choose": {
        const g = this.game;
        if (!g) return;
        const choice: DayChoice = {
          plan: m.plan as DayChoice["plan"],
          action: (m.action ?? null) as DayChoice["action"],
        };
        this.tryRule(clientId, () => setChoice(g, id, choice));
        return;
      }
      case "ready": {
        const g = this.game;
        if (!g) return;
        this.tryRule(clientId, () => setReady(g, id, m.ready === true));
        this.checkAllReady();
        return;
      }
      case "continue": {
        if (this.game?.phase !== "report") return;
        this.continued.add(seat);
        this.host.changed();
        this.checkContinue();
        return;
      }
      case "chat": {
        const s = this.seats[seat]!;
        const text =
          typeof m.text === "string" ? m.text.replace(/\s+/g, " ").trim().slice(0, CHAT_MAX) : "";
        if (!text) return;
        const now = this.host.now();
        if (now - s.lastChat < this.timing.chatGap) return;
        s.lastChat = now;
        this.say(seat, text);
        return;
      }
      case "playAgain":
        if (seat !== this.hostSeat || !this.game || !isOver(this.game)) return;
        this.backToLobby();
        return;
    }
  }

  viewFor(clientId: string): TableView {
    const mySeat = this.seatOf(clientId);
    return {
      code: this.code,
      stage: this.game ? "playing" : "lobby",
      seats: this.seats.map((s, i) =>
        s
          ? {
              name: s.name,
              kind: s.kind,
              role: ROLES[i],
              connected: s.connected,
              isHost: i === this.hostSeat,
              isYou: i === mySeat,
            }
          : null,
      ),
      mySeat,
      game: this.game ? viewFor(this.game, mySeat === null ? null : String(mySeat)) : null,
      deadline: this.deadline,
      continued: [...this.continued],
    };
  }

  // ---- the climb ---------------------------------------------------------

  private startGame() {
    const used = new Set(this.seats.filter(Boolean).map((s) => s!.name.toLowerCase()));
    const names = BOT_NAMES.filter((n) => !used.has(n.toLowerCase()));
    for (let i = 0; i < SEATS; i++) {
      if (this.seats[i]) continue;
      const pick = Math.floor(this.host.rng() * names.length);
      const name = names.splice(pick, 1)[0] ?? `Bot ${i + 1}`;
      this.seats[i] = { name, kind: "bot", clientId: null, connected: true, lastChat: -Infinity };
    }
    this.game = createGame(
      this.seats.map((s, i) => ({
        id: String(i),
        name: s!.name,
        role: ROLES[i],
        isBot: s!.kind === "bot",
      })),
      this.host.weather(MAX_DAYS),
    );
    this.note("Day 1 at Base Camp. Plan the day together: push on, rest, or set up camp.");
    this.enterPlanning();
  }

  private enterPlanning() {
    const g = this.game!;
    this.clearTimers();
    this.continued.clear();
    this.deadline = this.timing.planning === null ? null : this.host.now() + this.timing.planning;
    if (this.timing.planning !== null) this.later(this.timing.planning, () => this.closePlanning());
    for (const c of activeClimbers(g)) {
      const seat = Number(c.id);
      if (this.seats[seat]?.kind === "bot") {
        this.later(between(this.timing.botChoose, this.host.rng), () => this.botChoose(seat));
      }
    }
    // A bot guide tells the team what weather is coming.
    const guideSeat = ROLES.indexOf("guide");
    const guide = g.climbers[guideSeat];
    if (this.seats[guideSeat]?.kind === "bot" && isActive(guide)) {
      const line = guideForecastLine(viewFor(g, guide.id));
      if (line)
        this.later(Math.min(400, this.timing.botChoose[0]), () => this.say(guideSeat, line));
    }
    this.host.changed();
  }

  private botChoose(seat: number) {
    const g = this.game;
    if (g?.phase !== "planning") return;
    const id = String(seat);
    const c = g.climbers[seat];
    if (!isActive(c) || g.ready[id]) return;
    let next = g;
    try {
      next = setChoice(next, id, this.bot.chooseDay(viewFor(g, id), id, this.host.rng));
    } catch {
      next = setChoice(next, id, { plan: atCamp(g.position) ? "camp" : "rest", action: null });
    }
    this.game = setReady(next, id, true);
    this.host.changed();
    this.checkAllReady();
  }

  /** Time's up: anyone who hasn't chosen rests. */
  private closePlanning() {
    let g = this.game;
    if (g?.phase !== "planning") return;
    for (const c of activeClimbers(g)) {
      if (g.ready[c.id]) continue;
      if (!g.choices[c.id]) g = setChoice(g, c.id, { plan: "rest", action: null });
      g = setReady(g, c.id, true);
    }
    this.game = g;
    this.playDay();
  }

  private checkAllReady() {
    if (this.game?.phase === "planning" && allReady(this.game)) {
      this.clearTimers();
      this.deadline = null;
      this.later(this.timing.lastCall, () => this.playDay());
      this.host.changed();
    }
  }

  private playDay() {
    if (this.game?.phase !== "planning") return;
    this.clearTimers();
    this.game = resolveDay(this.game, this.host.rng);
    this.continued.clear();
    if (isOver(this.game)) {
      this.deadline = null;
      const score = scoreClimb(this.game);
      this.note(
        this.game.phase === "won"
          ? `Summit! ${"★".repeat(score.stars)} ${score.points} points.`
          : "The expedition is over.",
      );
      try {
        this.host.finished?.(
          {
            won: this.game.phase === "won",
            days: this.game.day,
            stars: score.stars,
            points: score.points,
            climbers: this.game.climbers.map((c) => ({
              seat: Number(c.id),
              name: c.name,
              role: c.role,
              kind: c.isBot ? "bot" : "human",
              summited: c.summited,
            })),
          },
          { code: this.code },
        );
      } catch {
        // The progress hook must never break a table.
      }
    } else if (this.timing.report !== null) {
      this.deadline = this.host.now() + this.timing.report;
      this.later(this.timing.report, () => this.doNext());
    } else {
      this.deadline = null;
    }
    this.host.changed();
  }

  private checkContinue() {
    if (this.game?.phase !== "report") return;
    const humans = this.seats
      .map((s, i) => (s?.kind === "human" && s.connected ? i : -1))
      .filter((i) => i >= 0);
    if (humans.length > 0 && humans.every((i) => this.continued.has(i))) this.doNext();
  }

  private doNext() {
    if (this.game?.phase !== "report") return;
    this.game = nextDay(this.game);
    this.enterPlanning();
  }

  private backToLobby() {
    this.clearTimers();
    this.game = null;
    this.deadline = null;
    this.continued.clear();
    this.seats = this.seats.map((s) => (s?.kind === "human" ? s : null));
    this.note("Back at Base Camp. The host can start a new climb.");
    this.host.changed();
  }

  // ---- helpers ---------------------------------------------------------

  seatOf(clientId: string): number | null {
    const i = this.seats.findIndex((s) => s?.clientId === clientId);
    return i < 0 ? null : i;
  }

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
      this.note(`${this.seats[next]!.name} leads the expedition now.`);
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

function roleName(seat: number) {
  return ROLE_INFO[ROLES[seat]].name.toLowerCase();
}

function between([lo, hi]: readonly [number, number], rng: () => number) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}

function rename(g: GameState, seat: number, name: string, isBot: boolean): GameState {
  return { ...g, climbers: g.climbers.map((c, i) => (i === seat ? { ...c, name, isBot } : c)) };
}
