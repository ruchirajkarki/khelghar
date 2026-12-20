/**
 * One online race: everyone gets the same places in the same order, one at a
 * time, with the same clock. Pure state, no timers: the game server's room
 * calls these methods and passes the time in.
 *
 * Hidden information: while a place is open, views carry only its name and
 * category, never where it is, and nobody sees anyone else's pin.
 */
import type { LonLat } from "./geo";
import {
  type Category,
  DEFAULT_SETTINGS,
  inNepal,
  type PinResult,
  pickTargets,
  type Settings,
  scorePin,
  type Target,
} from "./rules";

/** Pins that arrive this long after the clock ran out still count (network lag). */
export const LATE_GRACE_MS = 600;
/** How long each answer stays on screen before the next place. */
export const REVEAL_MS = 6000;
export const MAX_SEATS = 8;

export type Stage = "lobby" | "pinning" | "reveal" | "finished";

export interface Player {
  seat: number;
  name: string;
  kind: "human" | "bot";
  connected: boolean;
  total: number;
  /** Sum of misses in km, the tie-breaker (lower wins). */
  totalKm: number;
}

export interface SeatResult extends PinResult {
  seat: number;
}

export interface RoundReveal {
  target: Target;
  results: SeatResult[];
}

export class MapPinRace {
  settings: Settings = { ...DEFAULT_SETTINGS };
  players: Player[] = [];
  stage: Stage = "lobby";
  targets: Target[] = [];
  round = -1;
  endsAt = 0;
  revealUntil = 0;
  history: RoundReveal[] = [];
  private pins = new Map<number, LonLat>();

  /** First free seat number, or -1 when the table is full. */
  freeSeat(): number {
    for (let s = 0; s < MAX_SEATS; s++) if (!this.players.some((p) => p.seat === s)) return s;
    return -1;
  }

  addPlayer(name: string, kind: "human" | "bot"): Player | null {
    const seat = this.freeSeat();
    if (seat < 0) return null;
    const p: Player = { seat, name, kind, connected: true, total: 0, totalKm: 0 };
    this.players.push(p);
    this.players.sort((a, b) => a.seat - b.seat);
    return p;
  }

  removePlayer(seat: number) {
    this.players = this.players.filter((p) => p.seat !== seat);
    this.pins.delete(seat);
  }

  player(seat: number) {
    return this.players.find((p) => p.seat === seat);
  }

  /** The host is the first person (not bot) at the table. */
  host(): number {
    return this.players.find((p) => p.kind === "human")?.seat ?? -1;
  }

  setSettings(s: Settings) {
    if (this.stage === "lobby" || this.stage === "finished") this.settings = s;
  }

  /** Start a game: pick the places from the seed and open the first. */
  start(seed: string, now: number) {
    this.targets = pickTargets(seed, this.settings.count, this.settings.categories);
    this.history = [];
    for (const p of this.players) {
      p.total = 0;
      p.totalKm = 0;
    }
    this.round = -1;
    this.openNext(now);
  }

  current(): Target | null {
    return this.stage === "pinning" ? (this.targets[this.round] ?? null) : null;
  }

  /** Drop a pin. Returns false (and changes nothing) when it doesn't count. */
  pin(seat: number, at: LonLat, now: number): boolean {
    if (this.stage !== "pinning" || !this.player(seat) || this.pins.has(seat)) return false;
    if (now > this.endsAt + LATE_GRACE_MS) return false;
    if (!Array.isArray(at) || at.length !== 2 || !at.every(Number.isFinite)) return false;
    const p: LonLat = [Math.round(at[0] * 1000) / 1000, Math.round(at[1] * 1000) / 1000];
    if (!inNepal(p)) return false;
    this.pins.set(seat, p);
    return true;
  }

  hasPinned(seat: number) {
    return this.pins.has(seat);
  }

  /** Everyone still at the table (bots and connected people) has pinned. */
  allPinned(): boolean {
    return this.players.every((p) => this.pins.has(p.seat) || (p.kind === "human" && !p.connected));
  }

  /** Close the open place: score every pin and show the answer. */
  closeRound(now: number) {
    const target = this.current();
    if (!target) return;
    const results = this.players.map((p) => {
      const r = scorePin(target, this.pins.get(p.seat) ?? null);
      p.total += r.points;
      // A missed pin costs as much as the far side of Nepal, for the tie-breaker.
      p.totalKm += r.km ?? 1000;
      return { seat: p.seat, ...r };
    });
    this.history.push({ target, results });
    this.pins.clear();
    this.stage = "reveal";
    this.revealUntil = now + REVEAL_MS;
  }

  /** After the answer: the next place, or the end. */
  openNext(now: number) {
    this.round++;
    if (this.round >= this.targets.length) {
      this.stage = "finished";
      return;
    }
    this.stage = "pinning";
    this.pins.clear();
    this.endsAt = now + this.settings.seconds * 1000;
  }

  /** Back to the lobby for another game with the same people. */
  reset() {
    this.stage = "lobby";
    this.round = -1;
    this.targets = [];
    this.history = [];
    this.pins.clear();
    for (const p of this.players) {
      p.total = 0;
      p.totalKm = 0;
    }
  }

  /** Best first: most points, then the smaller total miss. */
  standings(): Player[] {
    return [...this.players].sort(
      (a, b) => b.total - a.total || a.totalKm - b.totalKm || a.seat - b.seat,
    );
  }

  winners(): number[] {
    const s = this.standings();
    if (!s.length) return [];
    return s.filter((p) => p.total === s[0].total && p.totalKm === s[0].totalKm).map((p) => p.seat);
  }

  /** What one seat may see. */
  viewFor(seat: number) {
    const target = this.current();
    return {
      stage: this.stage,
      you: seat,
      host: this.host(),
      settings: this.settings,
      round: this.round,
      rounds: this.targets.length || this.settings.count,
      players: this.players.map((p) => ({ ...p, pinned: this.pins.has(p.seat) })),
      current: target
        ? { name: target.name, category: target.category as Category, endsAt: this.endsAt }
        : null,
      yourPin: this.pins.get(seat) ?? null,
      revealUntil: this.stage === "reveal" ? this.revealUntil : null,
      history: this.history,
      winners: this.stage === "finished" ? this.winners() : [],
    };
  }
}

export type RaceView = ReturnType<MapPinRace["viewFor"]>;
