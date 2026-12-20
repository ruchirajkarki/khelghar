/**
 * One online dance-off: two seats, the host's song choice, the countdown,
 * judging both dancers' taps and the result. A bot dances any empty seat.
 *
 * It knows nothing about networks: the game server wraps it in a Colyseus
 * room and gives it a TableHost for time, randomness and sending.
 */
import { BOT_NAMES, type BotLevel, type BotTap, botTaps } from "./bots";
import {
  type ClientMessages,
  cleanName,
  type DancerLive,
  END_GRACE_MS,
  LATE_GRACE_MS,
  LEAD_IN_MS,
  SEATS,
  TAP_BATCH_MAX,
  type TableView,
} from "./protocol";
import {
  accuracy,
  advance,
  createRun,
  danceOffWinner,
  finish,
  type HitEvent,
  type Run,
  type RunSummary,
  summarize,
  tap,
} from "./rules";
import {
  buildChart,
  DEFAULT_SONG,
  type Difficulty,
  getSong,
  isDifficulty,
  isSongId,
  type Lane,
  songLength,
} from "./songs";

export interface TableHost {
  now(): number;
  /** Run fn after ms; returns a function that cancels it. */
  later(ms: number, fn: () => void): () => void;
  rng(): number;
  /** The table changed: send each player their view. */
  changed(): void;
  /** A refused action, for one player. */
  oops(clientId: string, text: string): void;
  /** A dance-off finished: the hook for the later coins / XP system. */
  finished?(result: { seats: Seat[]; results: RunSummary[]; winner: 0 | 1 | null }): void;
}

export interface Seat {
  name: string;
  kind: "human" | "bot";
  clientId: string | null;
  connected: boolean;
}

interface Dancer {
  run: Run;
  live: DancerLive;
  /** Bots: their taps, and how many are played so far. */
  botTaps: BotTap[] | null;
  botNext: number;
  /** Humans: the latest tap time accepted, to keep taps in order. */
  lastTap: number;
}

const TICK_MS = 100;
const LANE_SET = new Set<Lane>(["drum", "cymbal"]);

export class DanceOffTable {
  readonly code: string;
  song: string;
  difficulty: Difficulty;
  stage: TableView["stage"] = "lobby";
  seats: (Seat | null)[] = Array(SEATS).fill(null);
  hostSeat = 0;
  startAt: number | null = null;
  results: RunSummary[] | null = null;
  winner: 0 | 1 | null = null;

  private dancers: (Dancer | null)[] = Array(SEATS).fill(null);
  private stopTick: (() => void) | null = null;
  private dirty = false;

  constructor(
    private readonly host: TableHost,
    opts: { code: string; song?: unknown; difficulty?: unknown; botLevel?: BotLevel },
  ) {
    this.code = opts.code;
    this.song = isSongId(opts.song) ? opts.song : DEFAULT_SONG;
    this.difficulty = isDifficulty(opts.difficulty) ? opts.difficulty : "normal";
    this.botLevel = opts.botLevel ?? "steady";
  }

  private readonly botLevel: BotLevel;

  // ---- people ---------------------------------------------------------

  /** Seat a new person. Throws when there is no free seat. */
  join(clientId: string, rawName: unknown): number {
    if (this.stage === "playing") throw new Error("This dance-off has already started.");
    const seat = this.seats.findIndex((s) => s === null || s.kind === "bot");
    if (seat < 0) throw new Error("This dance-off is full.");
    let name = cleanName(rawName) || "Dancer";
    if (this.seats.some((s) => s?.name === name)) name = `${name} 2`;
    this.seats[seat] = { name, kind: "human", clientId, connected: true };
    if (this.seats[this.hostSeat]?.kind !== "human") this.hostSeat = seat;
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
    if (this.stage === "playing") {
      // Their dancer stays on stage; the notes they don't tap are missed.
      this.seats[seat]!.connected = false;
      this.seats[seat]!.clientId = null;
    } else {
      this.seats[seat] = null;
    }
    if (seat === this.hostSeat) {
      const other = this.seats.findIndex((s) => s?.kind === "human" && s.connected);
      if (other >= 0) this.hostSeat = other;
    }
    this.host.changed();
  }

  dispose() {
    this.stopTick?.();
    this.stopTick = null;
  }

  seatOf(clientId: string): number | null {
    const i = this.seats.findIndex((s) => s?.clientId === clientId);
    return i < 0 ? null : i;
  }

  // ---- messages -------------------------------------------------------

  handle<K extends keyof ClientMessages>(
    clientId: string,
    type: K,
    msg: ClientMessages[K] | undefined,
  ) {
    const seat = this.seatOf(clientId);
    if (seat === null) return;
    const m = (msg ?? {}) as Record<string, unknown>;
    switch (type) {
      case "setSong":
        if (seat !== this.hostSeat || this.stage === "playing") return;
        if (isSongId(m.song)) this.song = m.song;
        if (isDifficulty(m.difficulty)) this.difficulty = m.difficulty;
        this.host.changed();
        return;
      case "start":
        if (seat !== this.hostSeat)
          return this.host.oops(clientId, "Only the host can start the dance-off.");
        if (this.stage === "playing") return;
        this.begin();
        return;
      case "taps":
        this.takeTaps(seat, m.taps);
        return;
      case "playAgain":
        if (seat !== this.hostSeat || this.stage !== "results") return;
        this.toLobby();
        return;
    }
  }

  // ---- the dance-off --------------------------------------------------

  private begin() {
    const chart = buildChart(getSong(this.song), this.difficulty);
    const usedNames = new Set(this.seats.map((s) => s?.name));
    for (let i = 0; i < SEATS; i++) {
      if (!this.seats[i] || this.seats[i]!.kind === "bot") {
        const free = BOT_NAMES.filter((n) => !usedNames.has(n));
        const name = free[Math.floor(this.host.rng() * free.length)] ?? "Bot dancer";
        usedNames.add(name);
        this.seats[i] = { name, kind: "bot", clientId: null, connected: true };
      }
    }
    this.dancers = this.seats.map((s) => ({
      run: createRun(chart),
      live: { score: 0, combo: 0, crowd: 50, accuracy: 100, last: null },
      botTaps: s?.kind === "bot" ? botTaps(chart, this.botLevel, () => this.host.rng()) : null,
      botNext: 0,
      lastTap: -Infinity,
    }));
    this.results = null;
    this.winner = null;
    this.startAt = this.host.now() + LEAD_IN_MS;
    this.stage = "playing";
    this.scheduleTick();
    this.host.changed();
  }

  private scheduleTick() {
    this.stopTick?.();
    this.stopTick = this.host.later(TICK_MS, () => {
      this.stopTick = null;
      this.tick();
      if (this.stage === "playing") this.scheduleTick();
    });
  }

  /** Song ms right now on the server. */
  private elapsed() {
    return this.startAt === null ? -Infinity : this.host.now() - this.startAt;
  }

  private takeTaps(seat: number, raw: unknown) {
    const d = this.dancers[seat];
    if (this.stage !== "playing" || !d || d.botTaps || !Array.isArray(raw)) return;
    const elapsed = this.elapsed();
    for (const item of raw.slice(0, TAP_BATCH_MAX)) {
      const t = (item as { t?: unknown })?.t;
      const lane = (item as { lane?: unknown })?.lane;
      if (typeof t !== "number" || !Number.isFinite(t) || !LANE_SET.has(lane as Lane)) continue;
      // Taps from the future, or out of order, can't be real.
      if (t > elapsed + 300 || t < d.lastTap - 1) continue;
      d.lastTap = t;
      const { missed, hit } = tap(d.run, lane as Lane, t);
      this.record(d, hit ? [...missed, hit] : missed);
    }
  }

  private record(d: Dancer, events: HitEvent[]) {
    if (events.length === 0) return;
    const last = events[events.length - 1];
    d.live = {
      score: d.run.score,
      combo: d.run.combo,
      crowd: Math.round(d.run.crowd),
      accuracy: accuracy(d.run),
      last: {
        judgment: last.judgment,
        move: last.move,
        seq: (d.live.last?.seq ?? 0) + events.length,
      },
    };
    this.dirty = true;
  }

  /** Exposed for tests: move time forward without waiting for the timer. */
  tick() {
    if (this.stage !== "playing") return;
    const elapsed = this.elapsed();
    for (const d of this.dancers) {
      if (!d) continue;
      if (d.botTaps) {
        const events: HitEvent[] = [];
        while (d.botNext < d.botTaps.length && d.botTaps[d.botNext].time <= elapsed) {
          const bt = d.botTaps[d.botNext++];
          const { missed, hit } = tap(d.run, bt.lane, bt.time);
          events.push(...missed);
          if (hit) events.push(hit);
        }
        events.push(...advance(d.run, elapsed - 150));
        this.record(d, events);
      } else {
        this.record(d, advance(d.run, elapsed - LATE_GRACE_MS));
      }
    }
    const length = songLength(getSong(this.song));
    if (elapsed > length + END_GRACE_MS) {
      this.end();
      return;
    }
    if (this.dirty) {
      this.dirty = false;
      this.host.changed();
    }
  }

  private end() {
    for (const d of this.dancers) if (d) this.record(d, finish(d.run));
    this.results = this.dancers.map((d) => summarize(d!.run));
    this.winner = danceOffWinner(this.results[0], this.results[1]);
    this.stage = "results";
    this.stopTick?.();
    this.stopTick = null;
    this.dirty = false;
    this.host.finished?.({
      seats: this.seats.filter((s): s is Seat => !!s),
      results: this.results,
      winner: this.winner,
    });
    this.host.changed();
  }

  private toLobby() {
    this.stage = "lobby";
    this.startAt = null;
    this.results = null;
    this.winner = null;
    this.dancers = Array(SEATS).fill(null);
    this.seats = this.seats.map((s) => (s?.kind === "human" && s.clientId ? s : null));
    this.host.changed();
  }

  // ---- what each player sees -----------------------------------------

  viewFor(clientId: string | null): TableView {
    const mySeat = clientId === null ? null : this.seatOf(clientId);
    return {
      code: this.code,
      stage: this.stage,
      song: this.song,
      difficulty: this.difficulty,
      seats: this.seats.map((s, i) =>
        s
          ? {
              name: s.name,
              kind: s.kind,
              connected: s.connected,
              isHost: i === this.hostSeat,
              isYou: i === mySeat,
              live: this.dancers[i]?.live ?? null,
            }
          : null,
      ),
      mySeat,
      startAt: this.startAt,
      serverNow: this.host.now(),
      results: this.results,
      winner: this.winner,
    };
  }
}
