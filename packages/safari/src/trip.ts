/**
 * An online safari: friends ride the same seeded trail at the same time,
 * each with their own camera, and compare albums at the end.
 *
 * It knows nothing about networks; the game server wraps it in a Colyseus
 * room. Shots are sent live with the player's own ride time. The server
 * judges every photo itself with the same trail, so the score that counts
 * is the server's, and a shot is only accepted if its time fits the
 * server's own clock (you can't send a perfect roll afterwards).
 */

import { BOT_NAMES, botShots } from "./bots";
import { type AlbumScore, CameraRoll, compareAlbums, type Shot } from "./camera";
import { dailySeed } from "./daily";
import {
  type ClientMessages,
  cleanName,
  MAX_PLAYERS,
  type Phase,
  type PhotographerView,
  TABLE_SEATS,
  type TripView,
} from "./protocol";
import { cleanRules, DEFAULT_RULES, type TripRules } from "./rules";
import { makeTrail, type Trail } from "./trail";

export interface TripTiming {
  /** Countdown before the jeep sets off, so every phone is ready. */
  getReady: number;
  /** A shot may claim a time up to this far ahead of the server's clock. */
  futureSlack: number;
  /** ...and up to this far behind it (network delay). Older shots are refused. */
  pastSlack: number;
  /** How often scores are sent during a ride. */
  tick: number;
}

export const DEFAULT_TRIP_TIMING: TripTiming = {
  getReady: 3500,
  futureSlack: 400,
  pastSlack: 2000,
  tick: 500,
};

export interface TripHost {
  now(): number;
  /** Run fn after ms; returns a function that cancels it. */
  later(ms: number, fn: () => void): () => void;
  /** Something changed: send each player their view. */
  changed(): void;
  /** A refused action, for one player. */
  oops(playerId: string, text: string): void;
  /** A fresh trail seed (random). */
  newSeed(): string;
  /** Today's Nepal date, YYYY-MM-DD, for "Today's safari". */
  today(): string;
  finished?(results: TripResult[], trip: SafariTrip): void;
}

export interface TripResult extends AlbumScore {
  id: string;
  name: string;
  isBot: boolean;
  place: number;
}

interface Photographer {
  id: string;
  name: string;
  isBot: boolean;
  connected: boolean;
  roll: CameraRoll | null;
  /** Bots only: shots still to take this ride. */
  plan: Shot[];
  skill: number;
  place?: number;
}

export class SafariTrip {
  readonly code: string;
  readonly timing: TripTiming;
  phase: Phase = "lobby";
  trip = 0;
  rules: TripRules;
  private players = new Map<string, Photographer>();
  private hostId: string | null = null;
  private trail: Trail | null = null;
  /** Server time of t = 0 for the current ride. */
  private startAt = 0;
  private timers: (() => void)[] = [];
  private joins = 0;
  private bots = 0;

  constructor(
    private host: TripHost,
    opts: { code: string; rules?: Partial<TripRules>; timing?: Partial<TripTiming> },
  ) {
    this.code = opts.code;
    this.rules = cleanRules(opts.rules, DEFAULT_RULES);
    this.timing = { ...DEFAULT_TRIP_TIMING, ...opts.timing };
  }

  get humanCount() {
    return [...this.players.values()].filter((p) => !p.isBot).length;
  }

  get size() {
    return this.players.size;
  }

  /** A player's name as shown at the table. */
  nameOf(id: string): string {
    return this.players.get(id)?.name ?? "Player";
  }

  isRiding() {
    return this.phase === "countdown" || this.phase === "running";
  }

  join(id: string, name: unknown) {
    if (this.humanCount >= MAX_PLAYERS) throw new Error("This jeep is full.");
    // Make room by sending a bot home.
    if (this.players.size >= MAX_PLAYERS) {
      const bot = [...this.players.values()].find((p) => p.isBot && !p.roll);
      if (!bot) throw new Error("This jeep is full.");
      this.players.delete(bot.id);
    }
    const clean = cleanName(name) || `Player ${this.joins + 1}`;
    this.joins++;
    this.players.set(id, {
      id,
      name: this.uniqueName(clean),
      isBot: false,
      connected: true,
      roll: null,
      plan: [],
      skill: 1,
    });
    if (!this.hostId) this.hostId = id;
    this.host.changed();
  }

  drop(id: string) {
    const p = this.players.get(id);
    if (p) {
      p.connected = false;
      this.host.changed();
    }
  }

  reconnect(id: string) {
    const p = this.players.get(id);
    if (p) {
      p.connected = true;
      this.host.changed();
    }
  }

  /** Gone for good. Someone mid-ride keeps their album until the ride ends. */
  leave(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.roll && this.isRiding()) p.connected = false;
    else this.players.delete(id);
    if (this.hostId === id) {
      const next = [...this.players.values()].find((x) => !x.isBot && x.connected && x.id !== id);
      this.hostId = next?.id ?? null;
    }
    this.host.changed();
  }

  handle<K extends keyof ClientMessages>(id: string, type: K, msg: ClientMessages[K]) {
    if (type === "start") this.start(id);
    else if (type === "setRules") this.setRules(id, (msg as ClientMessages["setRules"])?.rules);
    else if (type === "shot") this.shot(id, msg as ClientMessages["shot"]);
  }

  setRules(by: string, rules: unknown) {
    if (by !== this.hostId) return this.host.oops(by, "Only the host can change the rules.");
    if (this.isRiding()) return this.host.oops(by, "The jeep has already set off.");
    this.rules = cleanRules(rules, this.rules);
    this.host.changed();
  }

  /** Bots take the empty seats up to TABLE_SEATS. */
  fillWithBots() {
    while (this.players.size < TABLE_SEATS) {
      const id = `bot-${++this.bots}`;
      const taken = new Set([...this.players.values()].map((p) => p.name));
      const name = BOT_NAMES.find((n) => !taken.has(n)) ?? `Guide ${this.bots}`;
      this.players.set(id, {
        id,
        name,
        isBot: true,
        connected: true,
        roll: null,
        plan: [],
        skill: 0.35 + ((this.bots * 37) % 50) / 100,
      });
    }
  }

  /** Start a ride. by: the player asking (must be the host), or null for the lobby. */
  start(by: string | null) {
    if (by !== null && by !== this.hostId) return this.host.oops(by, "Only the host can start.");
    if (this.phase !== "lobby" && this.phase !== "results") return;
    for (const p of [...this.players.values()]) if (!p.connected) this.players.delete(p.id);
    if (this.humanCount === 0) return;
    this.trip++;
    const seed = this.rules.trail === "daily" ? dailySeed(this.host.today()) : this.host.newSeed();
    const trail = makeTrail(seed, this.rules.length * 1000);
    this.trail = trail;
    this.phase = "countdown";
    this.startAt = this.host.now() + this.timing.getReady;
    for (const p of this.players.values()) {
      p.roll = new CameraRoll(trail, this.rules.film);
      p.place = undefined;
      p.plan = p.isBot
        ? botShots(trail, this.rules.film, p.skill, `${seed}:${p.id}:${this.trip}`)
        : [];
    }
    this.clearTimers();
    this.at(this.startAt, () => {
      this.phase = "running";
      this.tick();
    });
    this.host.changed();
  }

  /** A photo at t ms into this player's ride. */
  shot(id: string, msg: unknown) {
    const p = this.players.get(id);
    if (!p?.roll || p.isBot || this.phase !== "running") return;
    const m = (msg ?? {}) as Partial<Shot>;
    const shot = { t: Number(m.t), x: Number(m.x), y: Number(m.y) };
    if (!Number.isFinite(shot.t) || !Number.isFinite(shot.x) || !Number.isFinite(shot.y)) return;
    const elapsed = this.host.now() - this.startAt;
    if (shot.t > elapsed + this.timing.futureSlack || shot.t < elapsed - this.timing.pastSlack) {
      return this.host.oops(id, "That photo arrived too late to count.");
    }
    const why = p.roll.refuse(shot);
    if (why) return this.host.oops(id, why);
    p.roll.take(shot);
    this.host.changed();
  }

  viewFor(id: string): TripView {
    const results = this.phase === "results";
    const players: PhotographerView[] = [...this.players.values()].map((p) => {
      const album = p.roll?.album();
      const v: PhotographerView = {
        id: p.id,
        name: p.name,
        isHost: p.id === this.hostId,
        isYou: p.id === id,
        isBot: p.isBot,
        connected: p.connected,
        riding: !!p.roll,
        shotsTaken: p.roll?.photos.length ?? 0,
        score: album?.total ?? 0,
        species: album?.species ?? 0,
        place: p.place,
      };
      if (results && p.roll) v.photos = [...p.roll.photos];
      return v;
    });
    if (results) players.sort((a, b) => (a.place ?? 99) - (b.place ?? 99));
    const view: TripView = {
      code: this.code,
      phase: this.phase,
      rules: this.rules,
      lengthMs: this.trail?.lengthMs ?? this.rules.length * 1000,
      trip: this.trip,
      players,
      yourPhotos: [...(this.players.get(id)?.roll?.photos ?? [])],
    };
    if (this.trail && this.phase !== "lobby") view.seed = this.trail.seed;
    if (this.isRiding()) view.startsInMs = this.startAt - this.host.now();
    return view;
  }

  results(): TripResult[] {
    return [...this.players.values()]
      .filter((p) => p.roll)
      .map((p) => ({
        ...p.roll!.album(),
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        place: p.place ?? 0,
      }))
      .sort((a, b) => a.place - b.place);
  }

  dispose() {
    this.clearTimers();
  }

  private tick() {
    if (this.phase !== "running") return;
    const elapsed = this.host.now() - this.startAt;
    for (const p of this.players.values()) {
      if (!p.isBot || !p.roll) continue;
      while (p.plan.length && p.plan[0].t <= elapsed) p.roll.take(p.plan.shift()!);
    }
    // Late shots may still arrive, so wait out the slack before the end.
    if (elapsed > (this.trail?.lengthMs ?? 0) + this.timing.pastSlack) return this.finish();
    this.host.changed();
    this.timers.push(this.host.later(this.timing.tick, () => this.tick()));
  }

  private finish() {
    const riding = [...this.players.values()].filter((p) => p.roll);
    for (const p of riding) while (p.plan.length) p.roll!.take(p.plan.shift()!);
    const albums = new Map(riding.map((p) => [p.id, p.roll!.album()]));
    riding.sort((a, b) => compareAlbums(albums.get(a.id)!, albums.get(b.id)!));
    let place = 0;
    riding.forEach((p, i) => {
      if (i === 0 || compareAlbums(albums.get(riding[i - 1].id)!, albums.get(p.id)!) !== 0)
        place = i + 1;
      p.place = place;
    });
    this.phase = "results";
    if (this.hostId && !this.players.get(this.hostId)?.connected) {
      this.hostId =
        [...this.players.values()].find((x) => !x.isBot && x.connected)?.id ?? this.hostId;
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
    const taken = new Set([...this.players.values()].map((p) => p.name));
    if (!taken.has(name)) return name;
    for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`)) return `${name} ${i}`;
  }
}
