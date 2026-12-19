/**
 * Momo Shop Rush: shared types. Everything is plain JSON, so the game
 * server can send the whole state to every player as it is.
 */

export type Filling = "buff" | "chicken" | "veg";
export type Style = "steamed" | "fried" | "jhol";
export type Cook = "raw" | "steamed" | "fried" | "burnt";

/** The kitchen's stations, left to right. A level uses some of them. */
export type StationId = "fold" | "steamer" | "fryer" | "jhol" | "achar" | "serve" | "bin";

export interface Tray {
  id: number;
  filling: Filling;
  cook: Cook;
  achar: boolean;
  jhol: boolean;
}

/** One place in the steamer or the fryer. */
export interface CookSlot {
  tray: Tray | null;
  /** How long it has been cooking. */
  ms: number;
}

export interface Order {
  id: number;
  filling: Filling;
  style: Style;
  /** Patience at the start, and what is left. */
  patienceMs: number;
  leftMs: number;
  /** A regular who tips big but waits less. */
  vip: boolean;
  /** Came on the tourist bus (or with the wedding guests). */
  rush: boolean;
  /** Which face to draw. */
  face: number;
}

export type Busy = { kind: "achar" | "jhol" | "refill"; leftMs: number; totalMs: number };
export type Walk = { from: StationId; to: StationId; leftMs: number; totalMs: number };

export interface PlayerState {
  seat: number;
  name: string;
  at: StationId;
  walk: Walk | null;
  busy: Busy | null;
  hand: Tray | null;
  /** Game time of their last fold tap, so key repeat can't fold instantly. */
  lastFoldAt: number;
}

export type DogState =
  | { phase: "coming"; leftMs: number; totalMs: number }
  | { phase: "leaving"; leftMs: number; withTray: boolean };

export type EventKind =
  | "fold"
  | "tray"
  | "steamIn"
  | "fryIn"
  | "ready"
  | "burnt"
  | "achar"
  | "jhol"
  | "refill"
  | "serve"
  | "wrong"
  | "order"
  | "walkout"
  | "vip"
  | "bus"
  | "power"
  | "powerBack"
  | "dog"
  | "dogStole"
  | "shooed"
  | "bin"
  | "pass"
  | "take"
  | "nope"
  | "start"
  | "end";

/** Something that happened, for sounds and short messages on screen. */
export interface GameEvent {
  id: number;
  kind: EventKind;
  /** The player it's about, when only they should see the message. */
  seat?: number;
  text?: string;
  /** Coins won or lost, shown as a floating number. */
  coins?: number;
}

export type Phase = "countdown" | "playing" | "done";

export interface Stats {
  served: number;
  walkouts: number;
  /** Trays binned or lost to the dog. */
  wasted: number;
  coins: number;
  /** What a perfect shop would have earned from the same customers. */
  bestCoins: number;
}

export interface GameState {
  level: number;
  phase: Phase;
  /** Countdown before the doors open. */
  countdownMs: number;
  /** Time since the doors opened. */
  t: number;
  roundMs: number;
  players: PlayerState[];
  fold: { filling: Filling; taps: number };
  steamer: CookSlot[];
  fryer: CookSlot[];
  pot: { servings: number };
  pass: (Tray | null)[];
  orders: Order[];
  /** Load shedding: steamer off while above zero. */
  powerOffMs: number;
  dog: DogState | null;
  /** Upcoming events, in time order. */
  schedule: { at: number; kind: "power" | "dog" | "bus" | "vip" }[];
  /** When the next ordinary customer walks in. */
  nextOrderAt: number;
  /** Bus or wedding guests still to come, one by one. */
  rushQueue: number;
  nextRushAt: number;
  stats: Stats;
  events: GameEvent[];
  nextId: number;
  rng: number;
}
