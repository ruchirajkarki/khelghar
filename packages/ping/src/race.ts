/**
 * An online ping race: up to 8 friends swing to the same beat for 30
 * seconds, and the highest swing wins.
 *
 * It knows nothing about networks; the game server wraps it in a Colyseus
 * room. Each tap is sent live with the player's own run time. The server
 * judges taps itself, so the score that counts is the server's, and a tap
 * is only accepted if its time fits the server's own clock (basic
 * anti-cheat: you can't send a perfect list of taps afterwards or from
 * the future).
 */

import { DEFAULT_TRACK_ID, getTrack, leadInMs } from "./music";
import {
  type ClientMessages,
  cleanName,
  MAX_PLAYERS,
  type Phase,
  type RacerView,
  type RaceView,
} from "./protocol";
import { compareResults, RUN_MS, type RunResult, SwingRun } from "./swing";

export interface RaceTiming {
  /** Extra wait before the count-in starts, so every phone is ready. */
  getReady: number;
  /** A tap may claim a time up to this far ahead of the server's clock (clock and network jitter). */
  futureSlack: number;
  /** ...and up to this far behind it (network delay). Older taps are refused. */
  pastSlack: number;
  /** How often everyone's heights are sent during a race. */
  tick: number;
}

export const DEFAULT_RACE_TIMING: RaceTiming = {
  getReady: 1500,
  futureSlack: 300,
  pastSlack: 1500,
  tick: 250,
};

export interface RaceHost {
  now(): number;
  /** Run fn after ms; returns a function that cancels it. */
  later(ms: number, fn: () => void): () => void;
  /** Something changed: send each player their view. */
  changed(): void;
  /** A refused action, for one player. */
  oops(playerId: string, text: string): void;
  finished?(results: RaceResult[], race: PingRace): void;
}

export interface RaceResult extends RunResult {
  id: string;
  name: string;
  place: number;
}

interface Racer {
  id: string;
  name: string;
  joinedAt: number;
  connected: boolean;
  run: SwingRun | null;
  result: RunResult | null;
  place?: number;
  refused: number;
}

export class PingRace {
  readonly code: string;
  readonly trackId: string;
  phase: Phase = "lobby";
  race = 0;
  private racers = new Map<string, Racer>();
  private hostId: string | null = null;
  /** Server time of t = 0 for the current race. */
  private startAt = 0;
  private timers: (() => void)[] = [];
  private joins = 0;

  constructor(
    private host: RaceHost,
    opts: { code: string; trackId?: string; timing?: Partial<RaceTiming> },
  ) {
    this.code = opts.code;
    this.trackId = getTrack(opts.trackId ?? DEFAULT_TRACK_ID).id;
    this.timing = { ...DEFAULT_RACE_TIMING, ...opts.timing };
  }

  readonly timing: RaceTiming;

  get size() {
    return this.racers.size;
  }

  get bpm() {
    return getTrack(this.trackId).bpm;
  }

  join(id: string, name: unknown) {
    if (this.racers.size >= MAX_PLAYERS) throw new Error("This race is full.");
    const clean = cleanName(name) || `Player ${this.joins + 1}`;
    this.joins++;
    this.racers.set(id, {
      id,
      name: this.uniqueName(clean),
      joinedAt: this.host.now(),
      connected: true,
      run: null,
      result: null,
      refused: 0,
    });
    if (!this.hostId) this.hostId = id;
    this.host.changed();
  }

  drop(id: string) {
    const r = this.racers.get(id);
    if (r) {
      r.connected = false;
      this.host.changed();
    }
  }

  reconnect(id: string) {
    const r = this.racers.get(id);
    if (r) {
      r.connected = true;
      this.host.changed();
    }
  }

  /** Gone for good. A racer mid-race keeps their run until the race ends. */
  leave(id: string) {
    const r = this.racers.get(id);
    if (!r) return;
    if (r.run && (this.phase === "running" || this.phase === "countdown")) {
      r.connected = false;
    } else {
      this.racers.delete(id);
    }
    if (this.hostId === id) {
      const next = [...this.racers.values()].find((x) => x.connected && x.id !== id);
      this.hostId = next?.id ?? null;
    }
    this.host.changed();
  }

  handle<K extends keyof ClientMessages>(id: string, type: K, msg: ClientMessages[K]) {
    if (type === "start") this.start(id);
    else if (type === "tap") this.tap(id, (msg as ClientMessages["tap"])?.t);
  }

  start(by: string) {
    if (by !== this.hostId) return this.host.oops(by, "Only the host can start.");
    if (this.phase !== "lobby" && this.phase !== "results") return;
    // Drop anyone who left during the last race.
    for (const r of [...this.racers.values()]) if (!r.connected) this.racers.delete(r.id);
    this.race++;
    this.phase = "countdown";
    const track = getTrack(this.trackId);
    this.startAt = this.host.now() + this.timing.getReady + leadInMs(track);
    for (const r of this.racers.values()) {
      r.run = new SwingRun(track.bpm, RUN_MS);
      r.result = null;
      r.place = undefined;
      r.refused = 0;
    }
    this.clearTimers();
    this.at(this.startAt, () => {
      this.phase = "running";
      this.tick();
    });
    this.host.changed();
  }

  /** A tap at t ms into this player's run. */
  tap(id: string, t: unknown) {
    const r = this.racers.get(id);
    if (!r?.run || (this.phase !== "running" && this.phase !== "countdown")) return;
    if (typeof t !== "number" || !Number.isFinite(t)) return;
    const elapsed = this.host.now() - this.startAt;
    if (t > elapsed + this.timing.futureSlack || t < elapsed - this.timing.pastSlack) {
      r.refused++;
      return;
    }
    const res = r.run.tap(t);
    if (!res.accepted) r.refused++;
  }

  viewFor(id: string): RaceView {
    const racers: RacerView[] = [...this.racers.values()].map((r) => {
      const res = r.result ?? r.run?.result();
      return {
        id: r.id,
        name: r.name,
        isHost: r.id === this.hostId,
        isYou: r.id === id,
        connected: r.connected,
        racing: !!r.run,
        deg: r.run?.deg ?? 0,
        peakCm: res?.peakCm ?? 0,
        perfect: res?.perfect ?? 0,
        good: res?.good ?? 0,
        misses: (res?.offbeat ?? 0) + (res?.skipped ?? 0),
        place: r.place,
      };
    });
    if (this.phase === "results") racers.sort((a, b) => (a.place ?? 99) - (b.place ?? 99));
    const view: RaceView = {
      code: this.code,
      phase: this.phase,
      trackId: this.trackId,
      racers,
      race: this.race,
    };
    if (this.phase === "countdown" || this.phase === "running") {
      view.startsInMs = this.startAt - this.host.now();
    }
    return view;
  }

  results(): RaceResult[] {
    return [...this.racers.values()]
      .filter((r) => r.result)
      .map((r) => ({ ...r.result!, id: r.id, name: r.name, place: r.place ?? 0 }))
      .sort((a, b) => a.place - b.place);
  }

  dispose() {
    this.clearTimers();
  }

  private tick() {
    if (this.phase !== "running") return;
    const elapsed = this.host.now() - this.startAt;
    // Only judge what can't change any more: late taps may still arrive.
    const settled = elapsed - this.timing.pastSlack;
    for (const r of this.racers.values()) r.run?.advance(settled);
    if (settled > RUN_MS + 200) return this.finish();
    this.host.changed();
    this.timers.push(this.host.later(this.timing.tick, () => this.tick()));
  }

  private finish() {
    const racing = [...this.racers.values()].filter((r) => r.run);
    for (const r of racing) r.result = r.run!.finish();
    racing.sort((a, b) => compareResults(a.result!, b.result!));
    let place = 0;
    racing.forEach((r, i) => {
      if (i === 0 || compareResults(racing[i - 1].result!, r.result!) !== 0) place = i + 1;
      r.place = place;
    });
    this.phase = "results";
    if (this.hostId && !this.racers.get(this.hostId)?.connected) {
      this.hostId = [...this.racers.values()].find((x) => x.connected)?.id ?? this.hostId;
    }
    this.host.finished?.(this.results(), this);
    this.host.changed();
  }

  private at(time: number, fn: () => void) {
    this.timers.push(this.host.later(Math.max(0, time - this.host.now()), fn));
  }

  private clearTimers() {
    for (const cancel of this.timers.splice(0)) cancel();
  }

  private uniqueName(name: string) {
    const taken = new Set([...this.racers.values()].map((r) => r.name));
    if (!taken.has(name)) return name;
    for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`)) return `${name} ${i}`;
  }
}
