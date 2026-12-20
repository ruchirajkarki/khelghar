/**
 * Momo Shop Rush rules. Pure functions: step() moves time forward and act()
 * applies one player's action. Both return a new state and never touch the
 * old one, so the browser (solo), the game server (online) and the tests
 * all run exactly the same kitchen.
 */
import { FILLING_NAMES, getLevel, type LevelSpec, STATION_NAMES, STYLE_NAMES } from "./levels";
import type {
  Cook,
  CookSlot,
  EventKind,
  Filling,
  GameEvent,
  GameState,
  Order,
  PlayerState,
  StationId,
  Style,
  Tray,
} from "./types";

export const MAX_PLAYERS = 4;

/** All the numbers that make the game feel the way it does. Times in ms. */
export const TUNING = {
  roundMs: 180_000,
  countdownMs: 3_000,
  /** Taps on the fold table for one tray of momo. */
  foldTaps: 6,
  /** Fastest two fold taps can count (holding a key down doesn't fold). */
  foldTapGap: 110,
  /** Walking one station over. */
  walkPerStep: 200,
  steamMs: 9_000,
  /** After they're ready, steamed momo go soggy and are ruined after this. */
  steamBurnMs: 14_000,
  fryMs: 6_000,
  fryBurnMs: 9_000,
  acharMs: 400,
  jholMs: 1_000,
  refillMs: 2_500,
  potServings: 4,
  passSlots: 4,
  maxOrders: 6,
  /** A regular waits this share of the usual time. */
  vipPatience: 0.6,
  rushPatience: 1.1,
  rushGap: 2_500,
  powerMs: 10_000,
  /** How long the dog creeps in before it grabs a tray. */
  dogWarnMs: 5_000,
  /** No new customers in the last part of the round. */
  closingMs: 20_000,
  /** Each extra cook brings this many more customers (as a share). */
  crowdPerPlayer: 0.45,
  price: { steamed: 30, fried: 40, jhol: 50 } as Record<Style, number>,
  tipHappy: 15,
  tipOk: 5,
  vipTipTimes: 3,
  walkoutCoins: -20,
  wasteCoins: -10,
  /** Share of the best possible coins needed for 1, 2, 3, 4 and 5 stars. */
  starCuts: [0.15, 0.35, 0.55, 0.72, 0.88],
};

export type Action =
  | { type: "go"; station: StationId }
  | { type: "move"; dir: -1 | 1 }
  | { type: "use" }
  | { type: "filling"; filling: Filling }
  /** Put a tray on the pass shelf or take one; no slot means the first that fits. */
  | { type: "pass"; slot?: number }
  | { type: "shoo" };

export interface NewGame {
  level: number;
  players: { seat: number; name: string }[];
  seed?: number;
  /** Shorter rounds for tests. */
  roundMs?: number;
}

// ---- small helpers -------------------------------------------------------

function rand(s: GameState): number {
  let t = (s.rng = (s.rng + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function emit(s: GameState, kind: EventKind, extra: Omit<GameEvent, "id" | "kind"> = {}) {
  s.events.push({ id: s.nextId++, kind, ...extra });
  if (s.events.length > 40) s.events.splice(0, s.events.length - 40);
}

function nope(s: GameState, seat: number, text: string) {
  emit(s, "nope", { seat, text });
}

const clone = <T>(x: T): T => structuredClone(x);

export function levelOf(s: GameState): LevelSpec {
  return getLevel(s.level);
}

function crowd(s: GameState) {
  return 1 + TUNING.crowdPerPlayer * Math.max(0, s.players.length - 1);
}

function startStation(level: LevelSpec, seat: number): StationId {
  const st = level.stations;
  const picks = [0, 1, st.length - 3, st.length - 2];
  return st[Math.min(st.length - 1, Math.max(0, picks[seat % 4]))];
}

function newPlayer(level: LevelSpec, seat: number, name: string): PlayerState {
  return {
    seat,
    name,
    at: startStation(level, seat),
    walk: null,
    busy: null,
    hand: null,
    lastFoldAt: -1e9,
  };
}

// ---- cooking -------------------------------------------------------------

export function readyMs(kind: "steamer" | "fryer") {
  return kind === "steamer" ? TUNING.steamMs : TUNING.fryMs;
}

export function burnMs(kind: "steamer" | "fryer") {
  return readyMs(kind) + (kind === "steamer" ? TUNING.steamBurnMs : TUNING.fryBurnMs);
}

/** What a tray has become after this long in the steamer or fryer. */
export function cookOf(kind: "steamer" | "fryer", ms: number): Cook {
  if (ms >= burnMs(kind)) return "burnt";
  if (ms >= readyMs(kind)) return kind === "steamer" ? "steamed" : "fried";
  return "raw";
}

/** Does this tray fill this order? Every order wants achar; jhol orders also want jhol. */
export function matches(tray: Tray, order: Order): boolean {
  const cook: Cook = order.style === "fried" ? "fried" : "steamed";
  return (
    tray.filling === order.filling &&
    tray.cook === cook &&
    tray.achar &&
    tray.jhol === (order.style === "jhol")
  );
}

/** The dish an order asks for, as a finished tray (for drawing it). */
export function dishFor(order: Order): Tray {
  return {
    id: order.id,
    filling: order.filling,
    cook: order.style === "fried" ? "fried" : "steamed",
    achar: true,
    jhol: order.style === "jhol",
  };
}

export function orderName(o: { filling: Filling; style: Style }) {
  return o.style === "jhol"
    ? `Jhol ${FILLING_NAMES[o.filling].toLowerCase()} momo`
    : `${STYLE_NAMES[o.style]} ${FILLING_NAMES[o.filling].toLowerCase()} momo`;
}

// ---- setting up ----------------------------------------------------------

export function createGame(opts: NewGame): GameState {
  const level = getLevel(opts.level);
  const roundMs = opts.roundMs ?? TUNING.roundMs;
  const s: GameState = {
    level: level.id,
    phase: "countdown",
    countdownMs: TUNING.countdownMs,
    t: 0,
    roundMs,
    players: opts.players.slice(0, MAX_PLAYERS).map((p) => newPlayer(level, p.seat, p.name)),
    fold: { filling: level.fillings[0], taps: 0 },
    steamer: Array.from({ length: level.steamerSlots }, () => ({ tray: null, ms: 0 })),
    fryer: Array.from({ length: level.fryerSlots }, () => ({ tray: null, ms: 0 })),
    pot: { servings: TUNING.potServings },
    pass: Array(TUNING.passSlots).fill(null),
    orders: [],
    powerOffMs: 0,
    dog: null,
    schedule: [],
    nextOrderAt: 2_000,
    rushQueue: 0,
    nextRushAt: 0,
    stats: { served: 0, walkouts: 0, wasted: 0, coins: 0, bestCoins: 0 },
    events: [],
    nextId: 1,
    rng: (opts.seed ?? Math.floor(Math.random() * 2 ** 31)) >>> 0,
  };
  // Surprises move up to 6 seconds either way, and fit a shorter test round.
  const scale = roundMs / TUNING.roundMs;
  s.schedule = level.events
    .map((e) => ({
      kind: e.kind,
      at: Math.round((e.at * 1000 + (rand(s) - 0.5) * 12_000) * scale),
    }))
    .sort((a, b) => a.at - b.at);
  return s;
}

/** A friend joins a game that's already going (online). */
export function addPlayer(state: GameState, seat: number, name: string): GameState {
  if (state.players.some((p) => p.seat === seat) || state.players.length >= MAX_PLAYERS)
    return state;
  const s = clone(state);
  s.players.push(newPlayer(levelOf(s), seat, name));
  s.players.sort((a, b) => a.seat - b.seat);
  emit(s, "take", { text: `${name} joined the kitchen.` });
  return s;
}

/** A friend leaves; whatever they held goes on the pass shelf if there's room. */
export function removePlayer(state: GameState, seat: number): GameState {
  const p = state.players.find((x) => x.seat === seat);
  if (!p) return state;
  const s = clone(state);
  const left = s.players.find((x) => x.seat === seat)!;
  if (left.hand) {
    const free = s.pass.indexOf(null);
    if (free >= 0) s.pass[free] = left.hand;
  }
  s.players = s.players.filter((x) => x.seat !== seat);
  emit(s, "take", { text: `${left.name} left the kitchen.` });
  return s;
}

// ---- time ----------------------------------------------------------------

function spawnOrder(s: GameState, kind: "normal" | "vip" | "rush") {
  const level = levelOf(s);
  const filling = level.fillings[Math.floor(rand(s) * level.fillings.length)];
  let style: Style = "steamed";
  let r = rand(s);
  for (const [st, w] of Object.entries(level.styles) as [Style, number][]) {
    if (r < w) {
      style = st;
      break;
    }
    r -= w;
  }
  const factor = kind === "vip" ? TUNING.vipPatience : kind === "rush" ? TUNING.rushPatience : 1;
  const patienceMs = Math.round(level.patience * 1000 * factor);
  const order: Order = {
    id: s.nextId++,
    filling,
    style,
    patienceMs,
    leftMs: patienceMs,
    vip: kind === "vip",
    rush: kind === "rush",
    face: Math.floor(rand(s) * 6),
  };
  s.orders.push(order);
  s.stats.bestCoins += TUNING.price[style] + TUNING.tipHappy * (order.vip ? TUNING.vipTipTimes : 1);
  emit(s, kind === "vip" ? "vip" : "order", {
    text:
      kind === "vip"
        ? `A regular wants ${orderName(order).toLowerCase()}. Big tip if you're quick!`
        : undefined,
  });
}

function closing(s: GameState) {
  return s.t >= s.roundMs - TUNING.closingMs * (s.roundMs / TUNING.roundMs);
}

function tickCooker(s: GameState, kind: "steamer" | "fryer", dt: number) {
  for (const slot of s[kind]) {
    if (!slot.tray) continue;
    const before = slot.ms;
    slot.ms += dt;
    if (before < readyMs(kind) && slot.ms >= readyMs(kind)) {
      emit(s, "ready");
    }
    if (before < burnMs(kind) && slot.ms >= burnMs(kind)) {
      emit(s, "burnt", {
        text:
          kind === "steamer" ? "A tray went soggy in the steamer." : "A tray burnt in the fryer.",
      });
    }
  }
}

function finishBusy(s: GameState, p: PlayerState) {
  const kind = p.busy!.kind;
  p.busy = null;
  if (kind === "achar" && p.hand) {
    p.hand.achar = true;
    emit(s, "achar", { seat: p.seat });
  } else if (kind === "jhol" && p.hand) {
    p.hand.jhol = true;
    s.pot.servings = Math.max(0, s.pot.servings - 1);
    emit(s, "jhol", { seat: p.seat });
  } else if (kind === "refill") {
    s.pot.servings = TUNING.potServings;
    emit(s, "refill", { seat: p.seat, text: "The jhol pot is full again." });
  }
}

function dogArrives(s: GameState) {
  // It goes for the pass shelf first, then anything in the steamer or fryer.
  const shelf = s.pass.findIndex((t) => t !== null);
  let stolen = false;
  if (shelf >= 0) {
    s.pass[shelf] = null;
    stolen = true;
  } else {
    const slots: CookSlot[] = [...s.steamer, ...s.fryer].filter((x) => x.tray);
    if (slots.length) {
      slots.sort((a, b) => b.ms - a.ms)[0].tray = null;
      slots[0].ms = 0;
      stolen = true;
    }
  }
  if (stolen) {
    s.stats.wasted++;
    s.stats.coins += TUNING.wasteCoins;
    emit(s, "dogStole", { text: "The dog ran off with a tray!", coins: TUNING.wasteCoins });
  } else {
    emit(s, "shooed", { text: "The dog sniffed around and left." });
  }
  s.dog = { phase: "leaving", leftMs: 1_500, withTray: stolen };
}

function fire(s: GameState, kind: "power" | "dog" | "bus" | "vip") {
  if (kind === "power") {
    s.powerOffMs = TUNING.powerMs;
    emit(s, "power", { text: "Load shedding! The steamer is off for 10 seconds." });
  } else if (kind === "dog") {
    if (s.dog) return;
    s.dog = { phase: "coming", leftMs: TUNING.dogWarnMs, totalMs: TUNING.dogWarnMs };
    emit(s, "dog", { text: "A street dog is sneaking in. Shoo it away!" });
  } else if (kind === "bus") {
    const level = levelOf(s);
    s.rushQueue += level.rushSize + Math.max(0, s.players.length - 1);
    s.nextRushAt = s.t;
    emit(s, "bus", { text: level.rushName });
  } else if (kind === "vip") {
    if (s.orders.length < TUNING.maxOrders) spawnOrder(s, "vip");
  }
}

/** Move the kitchen forward by dt milliseconds. */
export function step(state: GameState, dt: number): GameState {
  if (state.phase === "done" || dt <= 0) return state;
  const s = clone(state);
  dt = Math.min(dt, 1_000);

  if (s.phase === "countdown") {
    s.countdownMs -= dt;
    if (s.countdownMs <= 0) {
      s.countdownMs = 0;
      s.phase = "playing";
      emit(s, "start", { text: `Doors open! ${levelOf(s).place}.` });
    }
    return s;
  }

  s.t += dt;

  for (const p of s.players) {
    if (p.walk) {
      p.walk.leftMs -= dt;
      if (p.walk.leftMs <= 0) {
        p.at = p.walk.to;
        p.walk = null;
      }
    }
    if (p.busy) {
      p.busy.leftMs -= dt;
      if (p.busy.leftMs <= 0) finishBusy(s, p);
    }
  }

  if (s.powerOffMs > 0) {
    s.powerOffMs -= dt;
    if (s.powerOffMs <= 0) {
      s.powerOffMs = 0;
      emit(s, "powerBack", { text: "The power is back." });
    }
  } else {
    tickCooker(s, "steamer", dt);
  }
  tickCooker(s, "fryer", dt);

  if (s.dog) {
    s.dog.leftMs -= dt;
    if (s.dog.leftMs <= 0) {
      if (s.dog.phase === "coming") dogArrives(s);
      else s.dog = null;
    }
  }

  for (const o of s.orders) o.leftMs -= dt;
  const gone = s.orders.filter((o) => o.leftMs <= 0);
  if (gone.length) {
    s.orders = s.orders.filter((o) => o.leftMs > 0);
    for (const o of gone) {
      s.stats.walkouts++;
      s.stats.coins += TUNING.walkoutCoins;
      emit(s, "walkout", {
        text: o.vip
          ? "The regular stormed out. Bad review!"
          : "A customer got tired of waiting and left a bad review.",
        coins: TUNING.walkoutCoins,
      });
    }
  }

  while (s.schedule.length && s.schedule[0].at <= s.t) fire(s, s.schedule.shift()!.kind);

  if (!closing(s)) {
    if (s.rushQueue > 0 && s.t >= s.nextRushAt) {
      if (s.orders.length < TUNING.maxOrders) {
        spawnOrder(s, "rush");
        s.rushQueue--;
        s.nextRushAt = s.t + TUNING.rushGap;
      } else s.nextRushAt = s.t + 1_000;
    }
    if (s.t >= s.nextOrderAt) {
      if (s.orders.length < TUNING.maxOrders) {
        spawnOrder(s, "normal");
        const [a, b] = levelOf(s).orderGap;
        const gap = ((a + (b - a) * Math.min(1, s.t / s.roundMs)) * 1000) / crowd(s);
        s.nextOrderAt = s.t + gap * (0.85 + 0.3 * rand(s));
      } else s.nextOrderAt = s.t + 3_000;
    }
  } else {
    s.rushQueue = 0;
  }

  if (s.t >= s.roundMs) {
    s.phase = "done";
    s.dog = null;
    emit(s, "end", { text: "Closing time!" });
  }
  return s;
}

// ---- actions -------------------------------------------------------------

function walkTo(s: GameState, p: PlayerState, to: StationId) {
  const st = levelOf(s).stations;
  const d = Math.abs(st.indexOf(to) - st.indexOf(p.at));
  if (d === 0 || !st.includes(to)) return;
  const total = TUNING.walkPerStep * d;
  p.walk = { from: p.at, to, leftMs: total, totalMs: total };
}

function useCooker(s: GameState, p: PlayerState, kind: "steamer" | "fryer") {
  const slots = s[kind];
  const label = STATION_NAMES[kind].toLowerCase();
  if (p.hand) {
    if (p.hand.cook !== "raw") return nope(s, p.seat, "That tray is already cooked.");
    const free = slots.find((x) => !x.tray);
    if (!free) return nope(s, p.seat, `The ${label} is full.`);
    free.tray = p.hand;
    free.ms = 0;
    p.hand = null;
    emit(s, kind === "steamer" ? "steamIn" : "fryIn", { seat: p.seat });
    return;
  }
  const done = slots.filter((x) => x.tray && x.ms >= readyMs(kind)).sort((a, b) => b.ms - a.ms)[0];
  if (!done) {
    return nope(
      s,
      p.seat,
      slots.some((x) => x.tray) ? "Not ready yet." : `Nothing in the ${label}.`,
    );
  }
  const tray = done.tray!;
  tray.cook = cookOf(kind, done.ms);
  done.tray = null;
  done.ms = 0;
  p.hand = tray;
  emit(s, "take", { seat: p.seat });
}

function useStation(s: GameState, p: PlayerState) {
  switch (p.at) {
    case "fold": {
      if (p.hand) return nope(s, p.seat, "Your hands are full. Put the tray down first.");
      if (s.t - p.lastFoldAt < TUNING.foldTapGap) return;
      p.lastFoldAt = s.t;
      s.fold.taps++;
      if (s.fold.taps >= TUNING.foldTaps) {
        s.fold.taps = 0;
        p.hand = {
          id: s.nextId++,
          filling: s.fold.filling,
          cook: "raw",
          achar: false,
          jhol: false,
        };
        emit(s, "tray", { seat: p.seat });
      } else emit(s, "fold", { seat: p.seat });
      return;
    }
    case "steamer":
    case "fryer":
      return useCooker(s, p, p.at);
    case "jhol": {
      if (!p.hand) {
        if (s.pot.servings >= TUNING.potServings) return nope(s, p.seat, "The jhol pot is full.");
        p.busy = { kind: "refill", leftMs: TUNING.refillMs, totalMs: TUNING.refillMs };
        return;
      }
      if (p.hand.cook === "burnt") return nope(s, p.seat, "That tray is ruined. Bin it.");
      if (p.hand.cook !== "steamed") return nope(s, p.seat, "Jhol goes on steamed momo.");
      if (p.hand.jhol) return nope(s, p.seat, "It already has jhol.");
      if (s.pot.servings <= 0)
        return nope(s, p.seat, "The pot is empty. Put the tray down and refill it.");
      p.busy = { kind: "jhol", leftMs: TUNING.jholMs, totalMs: TUNING.jholMs };
      return;
    }
    case "achar": {
      if (!p.hand) return nope(s, p.seat, "Bring a cooked tray here for achar.");
      if (p.hand.cook === "burnt") return nope(s, p.seat, "That tray is ruined. Bin it.");
      if (p.hand.cook === "raw") return nope(s, p.seat, "Cook it first.");
      if (p.hand.achar) return nope(s, p.seat, "It already has achar.");
      p.busy = { kind: "achar", leftMs: TUNING.acharMs, totalMs: TUNING.acharMs };
      return;
    }
    case "serve": {
      if (!p.hand) return nope(s, p.seat, "Bring a finished tray to serve.");
      const tray = p.hand;
      const order = s.orders.find((o) => matches(tray, o));
      if (!order) {
        if (tray.cook === "burnt") return nope(s, p.seat, "Nobody wants ruined momo. Bin it.");
        if (!tray.achar && tray.cook !== "raw") return nope(s, p.seat, "Add achar before serving.");
        return emit(s, "wrong", { seat: p.seat, text: "No customer ordered that." });
      }
      const share = order.leftMs / order.patienceMs;
      const tip =
        (share > 0.5 ? TUNING.tipHappy : share > 0.2 ? TUNING.tipOk : 0) *
        (order.vip ? TUNING.vipTipTimes : 1);
      const coins = TUNING.price[order.style] + tip;
      s.orders = s.orders.filter((o) => o.id !== order.id);
      p.hand = null;
      s.stats.served++;
      s.stats.coins += coins;
      emit(s, "serve", {
        text: `${orderName(order)} served${tip ? `, +${tip} tip` : ""}.`,
        coins,
      });
      return;
    }
    case "bin": {
      if (!p.hand) return nope(s, p.seat, "Nothing to throw away.");
      p.hand = null;
      s.stats.wasted++;
      s.stats.coins += TUNING.wasteCoins;
      emit(s, "bin", { seat: p.seat, coins: TUNING.wasteCoins });
      return;
    }
  }
}

function usePass(s: GameState, p: PlayerState, slot?: number) {
  if (slot !== undefined) {
    if (!Number.isInteger(slot) || slot < 0 || slot >= s.pass.length) return;
  }
  if (p.hand) {
    const i = slot ?? s.pass.indexOf(null);
    if (i < 0) return nope(s, p.seat, "The pass shelf is full.");
    if (s.pass[i]) return nope(s, p.seat, "That spot is taken.");
    s.pass[i] = p.hand;
    p.hand = null;
    emit(s, "pass", { seat: p.seat });
  } else {
    const i = slot ?? s.pass.findIndex((t) => t !== null);
    if (i < 0 || !s.pass[i]) return nope(s, p.seat, "Nothing there to pick up.");
    p.hand = s.pass[i];
    s.pass[i] = null;
    emit(s, "take", { seat: p.seat });
  }
}

const STATIONS: StationId[] = ["fold", "steamer", "fryer", "jhol", "achar", "serve", "bin"];

/** Check an action that came over the network before using it. */
export function isAction(x: unknown): x is Action {
  if (!x || typeof x !== "object") return false;
  const a = x as Record<string, unknown>;
  switch (a.type) {
    case "go":
      return STATIONS.includes(a.station as StationId);
    case "move":
      return a.dir === 1 || a.dir === -1;
    case "use":
    case "shoo":
      return true;
    case "filling":
      return a.filling === "buff" || a.filling === "chicken" || a.filling === "veg";
    case "pass":
      return a.slot === undefined || (typeof a.slot === "number" && Number.isInteger(a.slot));
    default:
      return false;
  }
}

/** One player does one thing. Unknown players and bad actions change nothing. */
export function act(state: GameState, seat: number, action: Action): GameState {
  if (state.phase === "done") return state;
  if (!state.players.some((p) => p.seat === seat)) return state;
  const s = clone(state);
  const p = s.players.find((x) => x.seat === seat)!;
  const level = levelOf(s);

  if (action.type === "filling") {
    if (level.fillings.includes(action.filling)) s.fold.filling = action.filling;
    return s;
  }
  if (s.phase !== "playing") {
    // Before the doors open you can only walk to your spot.
    if (p.walk || p.busy) return s;
    if (action.type === "go") walkTo(s, p, action.station);
    if (action.type === "move") {
      const i = level.stations.indexOf(p.at) + action.dir;
      if (i >= 0 && i < level.stations.length) walkTo(s, p, level.stations[i]);
    }
    return s;
  }
  if (action.type === "shoo") {
    if (s.dog?.phase === "coming") {
      s.dog = { phase: "leaving", leftMs: 1_200, withTray: false };
      emit(s, "shooed", { text: `${p.name} shooed the dog away!` });
    }
    return s;
  }
  if (p.walk || p.busy) return s;
  switch (action.type) {
    case "go":
      walkTo(s, p, action.station);
      break;
    case "move": {
      const i = level.stations.indexOf(p.at) + action.dir;
      if (i >= 0 && i < level.stations.length) walkTo(s, p, level.stations[i]);
      break;
    }
    case "use":
      useStation(s, p);
      break;
    case "pass":
      usePass(s, p, action.slot);
      break;
  }
  return s;
}

// ---- results -------------------------------------------------------------

export function starsFor(coins: number, bestCoins: number): number {
  if (bestCoins <= 0) return 0;
  const share = Math.max(0, coins) / bestCoins;
  return TUNING.starCuts.filter((c) => share >= c).length;
}

export interface Results {
  stars: number;
  coins: number;
  served: number;
  walkouts: number;
  wasted: number;
  bestCoins: number;
}

export function results(s: GameState): Results {
  return { ...s.stats, stars: starsFor(s.stats.coins, s.stats.bestCoins) };
}

/** Where a player is right now, as a station index with a fraction while walking. */
export function playerSpot(s: GameState, p: PlayerState): number {
  const st = levelOf(s).stations;
  if (!p.walk) return st.indexOf(p.at);
  const from = st.indexOf(p.walk.from);
  const to = st.indexOf(p.walk.to);
  const k = 1 - Math.max(0, p.walk.leftMs) / p.walk.totalMs;
  return from + (to - from) * k;
}
