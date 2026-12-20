/**
 * A Chariot Pull table: up to 8 pullers on two ropes, people and bots,
 * pulling one chariot to the beat. It knows nothing about networks: the
 * game server wraps it in a Colyseus room, and solo play runs it right in
 * the browser with the same rules.
 *
 * Timing works like Dashain Ping: everyone hears the music on their own
 * device and sends each pull as "ms into the run" by their own clock. The
 * table judges each beat a little after it has passed (resolveDelay), once
 * everyone's pulls for it have arrived, and only accepts a pull whose time
 * fits its own clock (basic anti-cheat). Bots pull inside the table.
 */
import type { LobbyInfo } from "@khelghar/lobby";
import { botTap, pickBotNames } from "./bots";
import {
  type Action,
  type ClientMessages,
  type Cue,
  cleanName,
  cleanOptions,
  DEFAULT_OPTIONS,
  isAction,
  type Judge,
  MAX_TEAM,
  type Phase,
  type PullEvent,
  type PullOptions,
  type Route,
  type RunResult,
  type SeatStats,
  type SeatView,
  type TableView,
} from "./protocol";
import {
  beatMs,
  COUNT_IN,
  HOLD_BEATS,
  judgeTap,
  LEVELS,
  limitBeats,
  type Physics,
  START,
  STEADY_BEATS,
  stars,
  stepBeat,
  type Tap,
} from "./pull";
import { makeRng, type Rng, randomSeed } from "./random";
import { buildRoute, ropeAt, sectionAt, stopIndexAt } from "./route";

export interface TableHost {
  now(): number;
  /** Run fn after ms; returns a function that cancels it. */
  later(ms: number, fn: () => void): () => void;
  /** Something changed: send each player their view. */
  changed(): void;
  /** A refused action, for one player. */
  oops(playerId: string, text: string): void;
  /** A run ended. */
  finished?(result: RunResult, table: ChariotTable): void;
  /** A run started (the shared lobby locks quick-play rooms). */
  started?(): void;
  /** Back to the start after a run. */
  backToWaiting?(): void;
  /** The shared lobby's info, online only. */
  lobby?(): LobbyInfo | null;
}

export interface TableTiming {
  /** Extra wait before the count-in, so every phone is ready. */
  getReady: number;
  /** Judge a beat this long after it, once everyone's pulls are in. */
  resolveDelay: number;
  /** A pull may claim a time up to this far ahead of the table's clock. */
  futureSlack: number;
}

export const DEFAULT_TIMING: TableTiming = { getReady: 1500, resolveDelay: 450, futureSlack: 300 };

interface Seat {
  id: string | null;
  name: string;
  kind: "human" | "bot";
  connected: boolean;
  judge: Judge | null;
  action: Action | null;
  stats: SeatStats;
}

const freshStats = (): SeatStats => ({
  perfect: 0,
  good: 0,
  poor: 0,
  wrong: 0,
  miss: 0,
  jolt: 0,
  held: 0,
});

/** How close (metres) the chariot gets to a wire before the helpers call a hold. */
const WIRE_WARNING_M = 1.5;
const MAX_EVENTS = 6;

export class ChariotTable {
  readonly code: string;
  phase: Phase = "lobby";
  options: PullOptions;
  round = 0;
  route: Route;
  readonly timing: TableTiming;

  private seats: (Seat | null)[] = Array.from({ length: MAX_TEAM }, () => null);
  private hostId: string | null = null;
  private seed: number;
  private rng: Rng;
  private startAt = 0;
  private physics: Physics = START;
  private beat = -1;
  private cues = new Map<number, Cue>();
  private taps = new Map<number, Map<number, Tap>>();
  private events: PullEvent[] = [];
  private syncSum = 0;
  private syncCount = 0;
  private steadies = 0;
  private limit: number | null = null;
  private result: RunResult | null = null;
  private timers: (() => void)[] = [];

  constructor(
    private host: TableHost,
    opts: {
      code: string;
      options?: Partial<PullOptions>;
      seed?: number;
      timing?: Partial<TableTiming>;
    },
  ) {
    this.code = opts.code;
    this.options = cleanOptions(opts.options, DEFAULT_OPTIONS);
    this.seed = opts.seed ?? randomSeed();
    this.rng = makeRng(this.seed ^ 0x5bd1e995);
    this.timing = { ...DEFAULT_TIMING, ...opts.timing };
    this.route = this.makeRoute();
  }

  get level() {
    return LEVELS[this.options.difficulty];
  }

  get beatMs() {
    return beatMs(this.level.bpm);
  }

  /** People (not bots) on the ropes. */
  humanCount() {
    return this.seats.filter((s) => s?.kind === "human").length;
  }

  isPlaying() {
    return this.phase === "countdown" || this.phase === "running";
  }

  isHost(id: string) {
    return id === this.hostId;
  }

  // ---- people ------------------------------------------------------------

  join(id: string, name: unknown) {
    let seat: number;
    if (this.isPlaying()) {
      // A late friend takes over a bot's spot on the rope.
      seat = this.seats.findIndex((s, i) => i < this.options.team && s?.kind === "bot");
    } else {
      seat = this.seats.findIndex((s, i) => i < this.options.team && s?.kind !== "human");
    }
    if (seat < 0) throw new Error("This table is full.");
    const old = this.seats[seat];
    this.seats[seat] = {
      id,
      name: this.uniqueName(cleanName(name) || "Player"),
      kind: "human",
      connected: true,
      judge: null,
      action: null,
      stats: old?.stats ?? freshStats(),
    };
    if (!this.hostId || !this.hostIsHere()) this.hostId = id;
    this.host.changed();
  }

  drop(id: string) {
    const s = this.seatOf(id);
    if (s) {
      s.connected = false;
      this.host.changed();
    }
  }

  reconnect(id: string) {
    const s = this.seatOf(id);
    if (s) {
      s.connected = true;
      this.host.changed();
    }
  }

  /** Gone for good. Mid-run, a bot takes their spot on the rope. */
  leave(id: string) {
    const i = this.seats.findIndex((s) => s?.id === id);
    if (i < 0) return;
    const s = this.seats[i]!;
    if (this.isPlaying()) this.seats[i] = { ...s, id: null, kind: "bot", connected: true };
    else this.seats[i] = null;
    if (this.hostId === id) {
      this.hostId = this.seats.find((x) => x?.kind === "human" && x.connected)?.id ?? null;
    }
    this.host.changed();
  }

  // ---- messages ----------------------------------------------------------

  handle<K extends keyof ClientMessages>(id: string, type: K, msg: ClientMessages[K]) {
    if (type === "setOptions") this.setOptions(id, msg as ClientMessages["setOptions"]);
    else if (type === "start") this.start(id);
    else if (type === "again") this.again(id);
    else if (type === "tap") {
      const m = msg as Partial<ClientMessages["tap"]> | undefined;
      this.tap(id, m?.t, m?.action);
    }
  }

  setOptions(by: string, partial: unknown) {
    if (!this.isHost(by)) return this.host.oops(by, "Only the host can change the rules.");
    if (this.isPlaying()) return;
    const next = cleanOptions({ ...this.options, ...(partial as object) }, this.options);
    if (next.team < this.humanCount()) {
      return this.host.oops(
        by,
        `There are ${this.humanCount()} people here, so the team can't be smaller.`,
      );
    }
    // Spots beyond the new team size close.
    for (let i = next.team; i < MAX_TEAM; i++)
      if (this.seats[i]?.kind !== "human") this.seats[i] = null;
    // Keep people within the team: move anyone past the end to a free spot.
    for (let i = next.team; i < MAX_TEAM; i++) {
      const s = this.seats[i];
      if (!s) continue;
      const free = this.seats.findIndex((x, j) => j < next.team && x?.kind !== "human");
      this.seats[free] = s;
      this.seats[i] = null;
    }
    this.options = next;
    this.route = this.makeRoute();
    this.host.changed();
  }

  /** Start a run. by = null when the shared lobby starts it (bots fill in). */
  start(by: string | null) {
    if (by !== null && !this.isHost(by)) {
      return this.host.oops(by, "Only the host can start.");
    }
    if (this.isPlaying()) return;
    if (this.humanCount() === 0) return;

    // People who left, and bots from the last run, step away.
    this.seats = this.seats.map((s, i) =>
      i < this.options.team && s?.kind === "human" && s.connected ? s : null,
    );
    const empty = this.seats.flatMap((s, i) => (i < this.options.team && !s ? [i] : []));
    const taken = this.seats.filter((s): s is Seat => !!s).map((s) => s.name);
    const names = pickBotNames(empty.length, taken, this.rng);
    empty.forEach((seat, k) => {
      this.seats[seat] = {
        id: null,
        name: names[k],
        kind: "bot",
        connected: true,
        judge: null,
        action: null,
        stats: freshStats(),
      };
    });
    for (const s of this.seats) {
      if (!s) continue;
      s.stats = freshStats();
      s.judge = null;
      s.action = null;
    }

    this.round++;
    this.seed = (this.seed * 1103515245 + 12345 + this.round) >>> 0;
    this.route = this.makeRoute();
    this.physics = START;
    this.beat = -1;
    this.cues = new Map([
      [0, ropeAt(this.route, 0)],
      [1, ropeAt(this.route, 0)],
    ]);
    this.taps.clear();
    this.events = [];
    this.syncSum = 0;
    this.syncCount = 0;
    this.steadies = 0;
    this.result = null;
    this.limit = limitBeats(this.route, this.options.timer);

    this.clearTimers();
    this.phase = "countdown";
    this.startAt = this.host.now() + this.timing.getReady + COUNT_IN * this.beatMs;
    this.at(this.startAt, () => {
      if (this.phase === "countdown") this.phase = "running";
      this.host.changed();
    });
    this.scheduleBeat(0);
    this.host.started?.();
    this.host.changed();
  }

  /** Host: back to the start for another run. */
  again(by: string) {
    if (!this.isHost(by)) return this.host.oops(by, "Only the host can do that.");
    if (this.phase !== "results") return;
    this.toLobby();
  }

  /** A pull at t ms into the run by this player's clock. */
  tap(id: string, t: unknown, action: unknown) {
    const seat = this.seats.findIndex((s) => s?.id === id);
    if (seat < 0 || seat >= this.options.team || !this.isPlaying()) return;
    if (typeof t !== "number" || !Number.isFinite(t) || !isAction(action)) return;
    const elapsed = this.host.now() - this.startAt;
    if (t > elapsed + this.timing.futureSlack) return;
    const k = Math.round(t / this.beatMs);
    if (k < 0 || k <= this.beat) return; // that beat is already judged
    const offset = t - k * this.beatMs;
    if (Math.abs(offset) > this.level.windowMs) return;
    let beatTaps = this.taps.get(k);
    if (!beatTaps) this.taps.set(k, (beatTaps = new Map()));
    // The first pull on a beat counts; mashing doesn't help.
    if (!beatTaps.has(seat)) beatTaps.set(seat, { action, offset });
  }

  // ---- views -------------------------------------------------------------

  viewFor(id: string | null): TableView {
    const mySeat = this.seats.findIndex((s) => s !== null && s.id === id);
    const seats: (SeatView | null)[] = this.seats.slice(0, this.options.team).map((s, i) =>
      s
        ? {
            name: s.name,
            kind: s.kind,
            connected: s.connected,
            isHost: s.kind === "human" && s.id === this.hostId,
            isYou: i === mySeat,
            judge: s.judge,
            action: s.action,
            stats: { ...s.stats },
          }
        : null,
    );
    const view: TableView = {
      code: this.code,
      phase: this.phase,
      options: { ...this.options },
      bpm: this.level.bpm,
      countIn: COUNT_IN,
      seats,
      mySeat: mySeat < 0 ? null : mySeat,
      route: this.route,
      run:
        this.phase === "lobby"
          ? null
          : {
              beat: this.beat,
              distance: this.physics.distance,
              speed: this.physics.speed,
              sway: this.physics.sway,
              steadyLeft: this.physics.steadyLeft,
              cues: [1, 2, 3].flatMap((d) => {
                const cue = this.cues.get(this.beat + d);
                return cue ? [{ beat: this.beat + d, cue }] : [];
              }),
              events: [...this.events],
              limitBeats: this.limit,
              result: this.result,
            },
      lobby: this.host.lobby?.() ?? null,
      round: this.round,
    };
    if (this.isPlaying()) view.startsInMs = this.startAt - this.host.now();
    return view;
  }

  dispose() {
    this.clearTimers();
  }

  // ---- the run -----------------------------------------------------------

  private scheduleBeat(k: number) {
    this.at(this.startAt + k * this.beatMs + this.timing.resolveDelay, () => this.resolve(k));
  }

  /** Judge beat k and move the chariot. */
  resolve(k: number) {
    if (!this.isPlaying() || k <= this.beat) return;
    const cue = this.cues.get(k) ?? ropeAt(this.route, this.physics.distance);
    const level = this.level;
    const beatTaps = this.taps.get(k);
    const judges: Judge[] = [];
    const offsets: number[] = [];
    for (let i = 0; i < this.options.team; i++) {
      const s = this.seats[i];
      if (!s) continue;
      // A dropped player's spot is pulled by a bot until they're back.
      const tap =
        s.kind === "human" && s.connected
          ? (beatTaps?.get(i) ?? null)
          : botTap(cue, level.botSkill, this.rng);
      const j = judgeTap(cue, tap, level);
      s.judge = j;
      s.action = tap?.action ?? null;
      if (j !== "rest") s.stats[j]++;
      judges.push(j);
      if (tap && (cue === "left" || cue === "right" || cue === "pull") && j !== "wrong") {
        offsets.push(tap.offset);
      }
    }

    const before = this.physics.distance;
    const narrow = sectionAt(this.route, before)?.kind === "narrow";
    const out = stepBeat(this.physics, cue, judges, offsets, level, narrow);
    this.physics = out.physics;
    const after = this.physics.distance;
    if (out.sync !== null) {
      this.syncSum += out.sync;
      this.syncCount++;
    }

    if (out.steadyStarted) {
      this.steadies++;
      this.event(k, "steady", "Too much sway! The handlers stop to steady the chariot.");
      for (let b = k + 1; b <= k + STEADY_BEATS; b++) this.cues.set(b, "steady");
    } else if (cue === "steady" && this.physics.steadyLeft === 0) {
      this.event(k, "steadied", "Steady again. Pull together!");
    }

    // Low wires: helpers lift them with bamboo poles while everyone holds.
    for (const f of this.route.features) {
      if (f.kind !== "wire") continue;
      const warn = f.from - WIRE_WARNING_M;
      if (before < warn && after >= warn) {
        this.event(k, "wire", "Low wire ahead! Hold while the helpers lift it.");
        for (let b = k + 2; b < k + 2 + HOLD_BEATS; b++) {
          if (this.cues.get(b) !== "steady") this.cues.set(b, "hold");
        }
      }
    }
    // Entering a corner or a narrow lane.
    const was = sectionAt(this.route, before);
    const now = sectionAt(this.route, after);
    if (now && now !== was) {
      if (now.kind === "narrow") this.event(k, "lane", "Narrow lane. Keep it steady!");
      else this.event(k, "corner", now.kind === "left" ? "Turning left!" : "Turning right!");
    }
    // Stops along the way: the crowd cheers, and the sway settles.
    for (const stop of this.route.stops) {
      if (stop.at > 0 && stop.at < this.route.length && before < stop.at && after >= stop.at) {
        this.physics = { ...this.physics, sway: Math.max(0, this.physics.sway - 0.3) };
        this.event(k, "stop", `${stop.name}! The crowd cheers.`);
      }
    }

    // What to pull two beats from now, from where the chariot will be.
    const ahead = k + 2;
    if (!this.cues.has(ahead)) {
      this.cues.set(ahead, ropeAt(this.route, after + this.physics.speed));
    }
    if (!this.cues.has(k + 1)) this.cues.set(k + 1, ropeAt(this.route, after));
    for (const b of [...this.cues.keys()]) if (b <= k) this.cues.delete(b);
    for (const b of [...this.taps.keys()]) if (b <= k) this.taps.delete(b);
    this.beat = k;

    if (after >= this.route.length) this.finish(true);
    else if (this.limit !== null && k + 1 >= this.limit) this.finish(false);
    else this.scheduleBeat(k + 1);
    this.host.changed();
  }

  private finish(arrived: boolean) {
    this.clearTimers();
    const sync = this.syncCount ? this.syncSum / this.syncCount : 0;
    const distance = Math.min(this.physics.distance, this.route.length);
    this.result = {
      arrived,
      distance: Math.round(distance * 10) / 10,
      lastStop: this.route.stops[stopIndexAt(this.route, distance)].name,
      beats: this.beat + 1,
      seconds: Math.round(((this.beat + 1) * this.beatMs) / 100) / 10,
      sync: Math.round(sync * 100) / 100,
      steadies: this.steadies,
      stars: stars(arrived, sync, this.steadies),
    };
    this.event(
      this.beat,
      "stop",
      arrived
        ? `${this.route.stops.at(-1)!.name}! The chariot has arrived.`
        : `Time's up. The chariot rests near ${this.result.lastStop} for the night.`,
    );
    this.phase = "results";
    if (!this.hostIsHere()) {
      this.hostId = this.seats.find((x) => x?.kind === "human" && x.connected)?.id ?? this.hostId;
    }
    this.host.finished?.(this.result, this);
  }

  private toLobby() {
    this.clearTimers();
    this.phase = "lobby";
    this.seats = this.seats.map((s) => (s?.kind === "human" && s.connected ? s : null));
    for (const s of this.seats) if (s) s.judge = null;
    this.route = this.makeRoute();
    this.host.backToWaiting?.();
    this.host.changed();
  }

  // ---- helpers -----------------------------------------------------------

  private makeRoute() {
    return buildRoute(this.options.route, this.options.difficulty, this.seed);
  }

  private event(beat: number, kind: PullEvent["kind"], text: string) {
    this.events = [...this.events, { beat, kind, text }].slice(-MAX_EVENTS);
  }

  private seatOf(id: string) {
    return this.seats.find((s) => s?.id === id) ?? null;
  }

  private hostIsHere() {
    return this.seats.some((s) => s?.kind === "human" && s.id === this.hostId);
  }

  private at(time: number, fn: () => void) {
    this.timers.push(this.host.later(Math.max(0, time - this.host.now()), fn));
  }

  private clearTimers() {
    for (const cancel of this.timers.splice(0)) cancel();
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
}
