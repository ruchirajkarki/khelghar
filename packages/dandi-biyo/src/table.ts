/**
 * One dandi biyo table: up to 4 seats (people or bots), the host, house
 * rules, turns and timers.
 *
 * It knows nothing about networks. The game server wraps it in a Colyseus
 * room, and the web page runs it in the browser for solo play (alone for
 * distance, or against bots). Both give it a TableHost for time, randomness
 * and sending. Randomness (where a shot drifts, catches, throws) is decided
 * here, so online the server decides it.
 */
import { botLane, botStrike, botTap, botZone, pickBotNames } from "./bots";
import {
  type ClientMessages,
  cleanName,
  type FielderView,
  type GameView,
  type Phase,
  type PlayEvent,
  type PlayerView,
  SEATS,
  type TableView,
} from "./protocol";
import {
  catchChance,
  cleanOptions,
  type DandiOptions,
  DEFAULT_OPTIONS,
  DEPTHS,
  driftLane,
  guardKnock,
  HIT_METERS,
  HOLE_OUT,
  hitDistance,
  hitsAllowed,
  isLane,
  isZone,
  LANES,
  type Lane,
  launchDistance,
  METER_PERIOD,
  meterAccuracy,
  type Quality,
  qualityOf,
  scoreInnings,
  splitZone,
  throwLanding,
  type Zone,
  zoneOf,
} from "./rules";

export interface Timing {
  /** Time a person has for the flick or the strike; null waits as long as needed. */
  act: number | null;
  /** Time for the throw back and the guard. */
  throw: number | null;
  /** Time fielders have to pick a spot. */
  field: number | null;
  /** Bots act after a pause in this range. */
  bot: readonly [number, number];
  /** How long the screens need to show a shot before the next one. */
  anim: number;
  /** How long a turn's result shows. */
  result: number;
  /** A tap may claim up to this much more time than has passed (network jitter). */
  slack: number;
}

/** Normal speed. speed=10 makes everything 10x faster (tests). */
export function makeTiming(speed = 1, opts: { solo?: boolean } = {}): Timing {
  const s = Math.max(0.01, speed || 1);
  const ms = (n: number) => Math.round(n / s);
  return {
    act: opts.solo ? null : ms(25_000),
    throw: opts.solo ? null : ms(15_000),
    field: opts.solo ? null : ms(25_000),
    bot: [ms(900), ms(1800)],
    anim: ms(1600),
    result: ms(3200),
    slack: 2500,
  };
}

export interface TableHost {
  now(): number;
  /** Run fn after ms; returns a function that cancels it. */
  later(ms: number, fn: () => void): () => void;
  rng(): number;
  /** Something changed: send each player their view. */
  changed(): void;
  /** A refused action, for one player. */
  oops(playerId: string, text: string): void;
  /** The game started (for the lobby). */
  started?(): void;
  finished?(result: GameResult, table: DandiTable): void;
}

export interface GameResult {
  players: { seat: number; name: string; kind: "human" | "bot"; total: number; best: number }[];
  winners: number[];
  innings: number;
}

interface Seat {
  id: string | null;
  name: string;
  kind: "human" | "bot";
  connected: boolean;
}

interface Score {
  total: number;
  innings: (number | null)[];
  best: number;
}

interface Game {
  phase: Phase;
  order: number[];
  idx: number;
  round: number;
  striker: number;
  thrower: number | null;
  ballAt: number;
  zones: Map<number, Zone | null>;
  launch: { lane: Lane; ms: number } | null;
  throwMs: number | null;
  guardMs: number | null;
  strike: { lane: Lane; pop: number; hits: number[] } | null;
  events: PlayEvent[];
  openedAt: number;
  deadline: number | null;
  scores: Map<number, Score>;
  winners: number[];
}

export class DandiTable {
  readonly code: string;
  readonly timing: Timing;
  options: DandiOptions;
  private seats: (Seat | null)[] = Array.from({ length: SEATS }, () => null);
  private hostSeat: number | null = null;
  game: Game | null = null;
  private seq = 0;
  private timers: (() => void)[] = [];
  private disposed = false;

  constructor(
    private host: TableHost,
    opts: { code: string; options?: Partial<DandiOptions>; timing?: Timing },
  ) {
    this.code = opts.code;
    this.options = cleanOptions(opts.options ?? {}, DEFAULT_OPTIONS);
    this.timing = opts.timing ?? makeTiming();
  }

  // ---- seats ---------------------------------------------------------

  get isPlaying() {
    return this.game !== null && this.game.phase !== "finished";
  }

  humanCount() {
    return this.seats.filter((s) => s?.kind === "human").length;
  }

  seatOf(id: string): number | null {
    const i = this.seats.findIndex((s) => s?.id === id);
    return i < 0 ? null : i;
  }

  nameOf(id: string): string | null {
    const s = this.seatOf(id);
    return s === null ? null : this.seats[s]!.name;
  }

  /** A person sits down. Mid-game they take over a bot's seat. */
  join(id: string, name: unknown): number {
    const clean = this.unique(cleanName(name) || "Player");
    let seat = this.game
      ? this.seats.findIndex((s) => s?.kind === "bot")
      : this.seats.findIndex((s) => s === null);
    if (seat < 0 && !this.game) seat = this.seats.findIndex((s) => s?.kind === "bot");
    if (seat < 0) throw new Error("This table is full.");
    this.seats[seat] = { id, name: clean, kind: "human", connected: true };
    if (this.hostSeat === null || this.seats[this.hostSeat]?.kind !== "human") this.hostSeat = seat;
    this.host.changed();
    return seat;
  }

  drop(id: string) {
    const s = this.seatOf(id);
    if (s === null) return;
    this.seats[s]!.connected = false;
    this.host.changed();
  }

  reconnect(id: string) {
    const s = this.seatOf(id);
    if (s === null) return;
    this.seats[s]!.connected = true;
    this.host.changed();
  }

  /** Gone for good. Mid-game a bot plays on in their seat. */
  leave(id: string) {
    const s = this.seatOf(id);
    if (s === null) return;
    const seat = this.seats[s]!;
    if (this.game && this.game.phase !== "finished") {
      this.seats[s] = { id: null, name: seat.name, kind: "bot", connected: true };
      this.botsAct();
    } else {
      this.seats[s] = null;
    }
    if (this.hostSeat === s) {
      const next = this.seats.findIndex((x) => x?.kind === "human");
      this.hostSeat = next < 0 ? null : next;
    }
    this.host.changed();
  }

  /** Fill empty seats with bots, up to `upTo` seats in all. */
  addBots(upTo = SEATS) {
    const taken = this.seats.filter((s): s is Seat => s !== null).map((s) => s.name);
    const empty = this.seats.flatMap((s, i) => (s === null ? [i] : []));
    const want = Math.max(0, upTo - (SEATS - empty.length));
    const names = pickBotNames(want, taken, this.host.rng);
    empty.slice(0, want).forEach((seat, i) => {
      this.seats[seat] = { id: null, name: names[i]!, kind: "bot", connected: true };
    });
    this.host.changed();
  }

  /** Put bots in every empty seat and start (the lobby's "start with bots"). */
  startWithBots() {
    if (this.isPlaying) return;
    this.addBots(SEATS);
    this.startGame();
  }

  // ---- messages ------------------------------------------------------

  handle<K extends keyof ClientMessages>(id: string, type: K, msg: ClientMessages[K]) {
    const seat = this.seatOf(id);
    if (seat === null) return;
    const m = (msg ?? {}) as Record<string, unknown>;
    const isHost = seat === this.hostSeat;
    switch (type) {
      case "setOptions":
        if (!isHost || this.isPlaying) return;
        this.options = cleanOptions(m, this.options);
        return this.host.changed();
      case "addBot": {
        if (!isHost || this.isPlaying) return;
        const n = this.seats.filter((s) => s !== null).length;
        if (n >= SEATS) return this.host.oops(id, "The table is full.");
        return this.addBots(n + 1);
      }
      case "removeBot": {
        if (!isHost || this.isPlaying) return;
        const i = this.seats.map((s) => s?.kind).lastIndexOf("bot");
        if (i >= 0) this.seats[i] = null;
        return this.host.changed();
      }
      case "start":
        if (!isHost) return this.host.oops(id, "Only the host can start.");
        if (this.isPlaying) return;
        return this.startGame();
      case "playAgain":
        if (!isHost || this.game?.phase !== "finished") return;
        this.clearTimers();
        this.game = null;
        return this.host.changed();
      case "launch":
        return this.onLaunch(seat, m.lane, m.ms);
      case "field":
        return this.onField(seat, m.zone);
      case "throw":
        return this.onThrow(seat, m.ms);
      case "guard":
        return this.onGuard(seat, m.ms);
      case "strike":
        return this.onStrike(seat, m.lane, m.pop, m.hits);
    }
  }

  // ---- game flow -----------------------------------------------------

  startGame() {
    const order = this.seats.flatMap((s, i) => (s ? [i] : []));
    if (order.length === 0) return;
    const scores = new Map<number, Score>();
    for (const s of order) scores.set(s, { total: 0, innings: [], best: 0 });
    this.game = {
      phase: "launch",
      order,
      idx: 0,
      round: 0,
      striker: order[0]!,
      thrower: null,
      ballAt: 0,
      zones: new Map(),
      launch: null,
      throwMs: null,
      guardMs: null,
      strike: null,
      events: [],
      openedAt: 0,
      deadline: null,
      scores,
      winners: [],
    };
    this.host.started?.();
    this.beginInnings();
  }

  private fielders(): number[] {
    const g = this.game!;
    return g.order.filter((s) => s !== g.striker);
  }

  private isBot(seat: number) {
    return this.seats[seat]?.kind !== "human";
  }

  private beginInnings() {
    const g = this.game!;
    g.striker = g.order[g.idx]!;
    g.thrower = null;
    g.ballAt = 0;
    g.events = [];
    g.launch = null;
    g.throwMs = null;
    g.guardMs = null;
    g.strike = null;
    g.zones = new Map(this.fielders().map((s) => [s, null]));
    const anyHuman = !this.isBot(g.striker) || this.fielders().some((f) => !this.isBot(f));
    this.open("launch", anyHuman ? this.timing.act : null, 0);
  }

  /** Start a phase: set its deadline and let bots act. */
  private open(phase: Phase, limit: number | null, delay: number) {
    const g = this.game!;
    this.clearTimers();
    g.phase = phase;
    const now = this.host.now();
    g.openedAt = now + delay;
    g.deadline = limit === null ? null : now + delay + limit;
    if (g.deadline !== null) this.after(g.deadline - now, () => this.timeUp());
    this.botsAct();
    this.host.changed();
  }

  /** Bots do whatever the current phase wants of them, after a short pause. */
  private botsAct() {
    const g = this.game;
    if (!g) return;
    const rng = this.host.rng;
    const pause = () => {
      const [a, b] = this.timing.bot;
      return Math.max(0, g.openedAt - this.host.now()) + a + rng() * (b - a);
    };
    if (g.phase === "launch") {
      for (const [s, z] of g.zones)
        if (z === null && this.isBot(s)) this.after(pause(), () => this.onField(s, botZone(rng)));
      if (!g.launch && this.isBot(g.striker))
        this.after(pause() + 300, () =>
          this.onLaunch(g.striker, botLane(rng), botTap("launch", rng)),
        );
    } else if (g.phase === "throw") {
      if (g.thrower !== null && g.throwMs === null && this.isBot(g.thrower)) {
        const t = g.thrower;
        this.after(pause(), () => this.onThrow(t, botTap("throw", rng)));
      }
      if (g.guardMs === null && this.isBot(g.striker))
        this.after(pause(), () => this.onGuard(g.striker, botTap("guard", rng)));
    } else if (g.phase === "strike") {
      for (const s of g.zones.keys())
        if (this.isBot(s)) this.after(pause() * 0.5, () => this.onField(s, botZone(rng)));
      if (!g.strike && this.isBot(g.striker)) {
        const b = botStrike(rng, this.options.maxHits);
        this.after(pause() + 600, () => this.onStrike(g.striker, b.lane, b.pop, b.hits));
      }
    }
  }

  /** Is this tap time possible yet? (It can't be later than the time that has passed.) */
  private plausible(ms: unknown, extra = 0): number {
    if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return -1;
    const g = this.game!;
    const elapsed = this.host.now() - g.openedAt + this.timing.slack + extra;
    return ms <= Math.max(elapsed, this.timing.slack) ? ms : -1;
  }

  private onField(seat: number, zone: unknown) {
    const g = this.game;
    if (!g || (g.phase !== "launch" && g.phase !== "strike") || !g.zones.has(seat) || !isZone(zone))
      return;
    g.zones.set(seat, zone);
    this.host.changed();
    if (g.phase === "launch") this.tryLaunch();
  }

  private onLaunch(seat: number, lane: unknown, ms: unknown) {
    const g = this.game;
    if (!g || g.phase !== "launch" || seat !== g.striker || g.launch) return;
    g.launch = { lane: isLane(lane) ? lane : "centre", ms: this.plausible(ms) };
    this.host.changed();
    this.tryLaunch();
  }

  private tryLaunch() {
    const g = this.game!;
    if (!g.launch || [...g.zones.values()].some((z) => z === null)) return;
    this.resolveLaunch();
  }

  private onThrow(seat: number, ms: unknown) {
    const g = this.game;
    if (!g || g.phase !== "throw" || seat !== g.thrower || g.throwMs !== null) return;
    g.throwMs = this.plausible(ms);
    this.host.changed();
    this.tryThrow();
  }

  private onGuard(seat: number, ms: unknown) {
    const g = this.game;
    if (!g || g.phase !== "throw" || seat !== g.striker || g.guardMs !== null) return;
    g.guardMs = this.plausible(ms);
    this.host.changed();
    this.tryThrow();
  }

  private tryThrow() {
    const g = this.game!;
    if (g.throwMs === null || g.guardMs === null) return;
    this.resolveThrow();
  }

  private onStrike(seat: number, lane: unknown, pop: unknown, hits: unknown) {
    const g = this.game;
    if (!g || g.phase !== "strike" || seat !== g.striker || g.strike) return;
    const popMs = this.plausible(pop);
    const list = Array.isArray(hits) ? hits.slice(0, 3) : [];
    // Each hit's meter starts after the tap before it, so they add up.
    let used = Math.max(0, popMs);
    const hitMs = list.map((h) => {
      const t = typeof h === "number" && Number.isFinite(h) && h >= 0 ? h : -1;
      if (t < 0) return -1;
      used += t;
      return this.plausible(used) < 0 ? -1 : t;
    });
    g.strike = { lane: isLane(lane) ? lane : "centre", pop: popMs, hits: hitMs };
    this.resolveStrike();
  }

  /** Someone ran out of time: fill in whatever is missing. */
  private timeUp() {
    const g = this.game;
    if (!g) return;
    const rng = this.host.rng;
    if (g.phase === "launch") {
      for (const [s, z] of g.zones) if (z === null) g.zones.set(s, botZone(rng));
      if (!g.launch) g.launch = { lane: "centre", ms: -1 };
      this.resolveLaunch();
    } else if (g.phase === "throw") {
      if (g.throwMs === null) g.throwMs = -1;
      if (g.guardMs === null) g.guardMs = -1;
      this.resolveThrow();
    } else if (g.phase === "strike") {
      if (!g.strike) g.strike = { lane: "centre", pop: -1, hits: [] };
      this.resolveStrike();
    }
  }

  /** Fielders standing where the biyo comes down try to catch it, in seat order. */
  private catcher(zone: Zone, q: Quality, kind: "launch" | "strike"): number | null {
    const g = this.game!;
    if (!this.options.catchOut) return null;
    for (const [s, z] of g.zones) {
      if (z === zone && this.host.rng() < catchChance(q, kind)) return s;
    }
    return null;
  }

  private push(e: PlayEvent) {
    this.game!.events.push(e);
    this.seq++;
  }

  private resolveLaunch() {
    const g = this.game!;
    const rng = this.host.rng;
    const { lane: aimed, ms } = g.launch!;
    const acc = meterAccuracy(ms, METER_PERIOD.launch);
    const quality = qualityOf(acc);
    const lane = driftLane(aimed, acc, rng);
    const dist = launchDistance(acc, rng);
    const caughtBy = this.catcher(zoneOf(lane, dist), quality, "launch");
    this.push({ kind: "launch", seat: g.striker, aimed, lane, quality, dist, caughtBy });
    g.ballAt = dist;
    if (caughtBy !== null) return this.endInnings(0, dist, 0, "caught");
    const fielders = this.fielders();
    if (this.options.throwBack && fielders.length > 0) {
      g.thrower = this.nearestFielder(lane, dist);
      g.throwMs = null;
      g.guardMs = null;
      const humanIn = !this.isBot(g.thrower) || !this.isBot(g.striker);
      this.open("throw", humanIn ? this.timing.throw : null, this.timing.anim);
    } else {
      this.openStrike();
    }
  }

  private nearestFielder(lane: Lane, dist: number): number {
    const g = this.game!;
    const want = zoneOf(lane, dist);
    const wl = LANES.indexOf(lane);
    const wd = DEPTHS.indexOf(splitZone(want).depth);
    let best = this.fielders()[0]!;
    let bestCost = Infinity;
    for (const [s, z] of g.zones) {
      const { lane: l, depth: d } = splitZone(z ?? "centre-mid");
      const cost = Math.abs(LANES.indexOf(l) - wl) * 1.2 + Math.abs(DEPTHS.indexOf(d) - wd);
      if (cost < bestCost) {
        bestCost = cost;
        best = s;
      }
    }
    return best;
  }

  private resolveThrow() {
    const g = this.game!;
    const rng = this.host.rng;
    const tAcc = meterAccuracy(g.throwMs!, METER_PERIOD.throw);
    const landed = throwLanding(g.ballAt, tAcc, rng);
    const gAcc = meterAccuracy(g.guardMs!, METER_PERIOD.guard);
    const guard = g.guardMs! < 0 ? null : qualityOf(gAcc);
    const knocked = guardKnock(gAcc);
    const out = landed <= HOLE_OUT && knocked === 0;
    const rest = Math.round((landed + knocked) * 10) / 10;
    this.push({
      kind: "throw",
      by: g.thrower!,
      from: g.ballAt,
      quality: qualityOf(tAcc),
      landed,
      guard,
      knocked,
      rest,
      out,
    });
    g.ballAt = rest;
    if (out) return this.endInnings(0, landed, 0, "hole");
    this.openStrike();
  }

  private openStrike() {
    const g = this.game!;
    g.strike = null;
    this.open("strike", this.isBot(g.striker) ? null : this.timing.act, this.timing.anim);
  }

  private resolveStrike() {
    const g = this.game!;
    const rng = this.host.rng;
    const s = g.strike!;
    const popAcc = meterAccuracy(s.pop, METER_PERIOD.pop);
    const pop = qualityOf(popAcc);
    const allowed = hitsAllowed(pop, this.options.maxHits);
    const hits: Quality[] = [];
    let added = 0;
    let lastAcc = popAcc;
    for (let i = 0; i < allowed && i < s.hits.length; i++) {
      const acc = meterAccuracy(s.hits[i]!, METER_PERIOD[HIT_METERS[i]!]);
      const q = qualityOf(acc);
      if (q === "miss") break;
      hits.push(q);
      added += hitDistance(acc, i);
      lastAcc = acc;
    }
    const from = g.ballAt;
    const dist = Math.round((from + added) * 10) / 10;
    const lane = hits.length ? driftLane(s.lane, lastAcc, rng) : s.lane;
    const caughtBy = hits.length
      ? this.catcher(zoneOf(lane, dist), hits[hits.length - 1]!, "strike")
      : null;
    this.push({ kind: "strike", seat: g.striker, lane, from, pop, hits, dist, caughtBy });
    g.ballAt = dist;
    if (caughtBy !== null) return this.endInnings(0, dist, hits.length, "caught");
    this.endInnings(scoreInnings(dist, hits.length, this.options.scoring), dist, hits.length, null);
  }

  private endInnings(points: number, dist: number, hits: number, out: "caught" | "hole" | null) {
    const g = this.game!;
    const sc = g.scores.get(g.striker)!;
    sc.innings.push(points);
    if (out === "hole" && this.options.holeOutLosesAll) sc.total = 0;
    else sc.total += points;
    if (out === null) sc.best = Math.max(sc.best, dist);
    this.push({ kind: "score", seat: g.striker, points, dist, hits, out });
    this.clearTimers();
    g.phase = "result";
    g.deadline = null;
    this.host.changed();
    this.after(this.timing.anim + this.timing.result, () => this.nextInnings());
  }

  private nextInnings() {
    const g = this.game!;
    g.idx++;
    if (g.idx >= g.order.length) {
      g.idx = 0;
      g.round++;
    }
    if (g.round >= this.options.innings) return this.finish();
    this.beginInnings();
  }

  private finish() {
    const g = this.game!;
    this.clearTimers();
    g.phase = "finished";
    const top = Math.max(...g.order.map((s) => g.scores.get(s)!.total));
    g.winners = g.order.filter((s) => g.scores.get(s)!.total === top);
    this.host.changed();
    this.host.finished?.(
      {
        players: g.order.map((s) => ({
          seat: s,
          name: this.seats[s]?.name ?? "",
          kind: this.seats[s]?.kind ?? "bot",
          total: g.scores.get(s)!.total,
          best: g.scores.get(s)!.best,
        })),
        winners: g.winners,
        innings: this.options.innings,
      },
      this,
    );
  }

  // ---- views ---------------------------------------------------------

  viewFor(id: string | null): TableView {
    const you = id === null ? null : this.seatOf(id);
    const g = this.game;
    const players: PlayerView[] = this.seats.flatMap((s, i) => {
      if (!s) return [];
      const sc = g?.scores.get(i);
      const innings: (number | null)[] = Array.from(
        { length: this.options.innings },
        (_, k) => sc?.innings[k] ?? null,
      );
      return [
        {
          seat: i,
          name: s.name,
          kind: s.kind,
          connected: s.connected,
          isYou: i === you,
          isHost: i === this.hostSeat,
          total: sc?.total ?? 0,
          innings,
          best: sc?.best ?? 0,
        },
      ];
    });
    return {
      code: this.code,
      stage: g ? "playing" : "lobby",
      you,
      hostSeat: this.hostSeat,
      players,
      options: this.options,
      game: g ? this.gameView(g, you) : null,
    };
  }

  private gameView(g: Game, you: number | null): GameView {
    // The striker doesn't see where fielders stand while choosing a shot.
    const hide = you === g.striker && (g.phase === "launch" || g.phase === "strike");
    const fielders: FielderView[] = [...g.zones].map(([seat, zone]) => ({
      seat,
      zone: hide ? null : zone,
      ready: zone !== null,
    }));
    const waitingFor: number[] = [];
    if (g.phase === "launch") {
      if (!g.launch) waitingFor.push(g.striker);
      for (const [s, z] of g.zones) if (z === null) waitingFor.push(s);
    } else if (g.phase === "throw") {
      if (g.throwMs === null && g.thrower !== null) waitingFor.push(g.thrower);
      if (g.guardMs === null) waitingFor.push(g.striker);
    } else if (g.phase === "strike" && !g.strike) {
      waitingFor.push(g.striker);
    }
    return {
      phase: g.phase,
      inning: Math.min(g.round + 1, this.options.innings),
      innings: this.options.innings,
      striker: g.striker,
      thrower: g.thrower,
      ballAt: g.ballAt,
      fielders,
      waitingFor,
      msLeft: g.deadline === null ? null : Math.max(0, g.deadline - this.host.now()),
      events: [...g.events],
      seq: this.seq,
      winners: g.winners,
    };
  }

  // ---- timers --------------------------------------------------------

  private after(ms: number, fn: () => void) {
    this.timers.push(
      this.host.later(Math.max(0, ms), () => {
        if (!this.disposed) fn();
      }),
    );
  }

  private clearTimers() {
    for (const c of this.timers) c();
    this.timers = [];
  }

  private unique(name: string) {
    const taken = new Set(this.seats.filter((s): s is Seat => s !== null).map((s) => s.name));
    if (!taken.has(name)) return name;
    for (let n = 2; ; n++) if (!taken.has(`${name} ${n}`)) return `${name} ${n}`;
  }

  dispose() {
    this.disposed = true;
    this.clearTimers();
  }
}
