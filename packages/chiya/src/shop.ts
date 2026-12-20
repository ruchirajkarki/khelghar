import { type CustomerType, customerInfo, type ItemId, itemInfo } from "./content";
import {
  arrivalRate,
  autoWork,
  customerWeights,
  orderWeights,
  type Progress,
  patienceBoost,
  salePrice,
  seats,
  stoves,
  tapWork,
} from "./economy";

/**
 * The live shop while you play: who is waiting and what is on the stove.
 * Only `progress` is saved; a fresh queue starts every visit.
 */
export interface Customer {
  id: number;
  type: CustomerType;
  item: ItemId;
  /** Rupees they will pay. */
  pay: number;
  /** Brewing work their order needs, and how much is done. */
  work: number;
  done: number;
  /** Seconds left before they give up (only runs down before their order is started). */
  patience: number;
  maxPatience: number;
}

export type ShopEvent =
  | { kind: "arrive"; id: number }
  | { kind: "served"; id: number; type: CustomerType; item: ItemId; amount: number; byTap: boolean }
  | { kind: "left"; id: number }
  | { kind: "full" };

export interface Shop {
  progress: Progress;
  queue: Customer[];
  nextId: number;
  /** Seconds until the next customer walks up. */
  nextArrival: number;
  /** Random seed for who comes and what they order. */
  seed: number;
  /** What happened since the renderer last read it. */
  events: ShopEvent[];
}

/** Small fast seeded random (mulberry32). Returns the next seed and a value in [0, 1). */
export function rand(seed: number): [number, number] {
  let t = (seed + 0x6d2b79f5) | 0;
  const next = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return [next, ((t ^ (t >>> 14)) >>> 0) / 4294967296];
}

function pick<T>(seed: number, options: { value: T; weight: number }[]): [number, T] {
  const [s, r] = rand(seed);
  const total = options.reduce((a, o) => a + o.weight, 0);
  let x = r * total;
  for (const o of options) {
    x -= o.weight;
    if (x < 0) return [s, o.value];
  }
  return [s, options[options.length - 1].value];
}

/** Gap between customers: random, but between half and one and a half times the average. */
function arrivalGap(p: Progress, seed: number): [number, number] {
  const [s, r] = rand(seed);
  return [s, (0.5 + r) / arrivalRate(p)];
}

export function openShop(progress: Progress, seed = Date.now() | 0): Shop {
  const [s, gap] = arrivalGap(progress, seed);
  return { progress, queue: [], nextId: 1, nextArrival: Math.min(gap, 1), seed: s, events: [] };
}

function newCustomer(shop: Shop): Shop {
  const p = shop.progress;
  let seed = shop.seed;
  let type: CustomerType;
  let item: ItemId;
  [seed, type] = pick(
    seed,
    customerWeights(p).map((c) => ({ value: c.type, weight: c.weight })),
  );
  [seed, item] = pick(
    seed,
    orderWeights(p, type).map((o) => ({ value: o.item, weight: o.weight })),
  );
  const patience = customerInfo(type).patience * patienceBoost(p);
  const c: Customer = {
    id: shop.nextId,
    type,
    item,
    pay: salePrice(p, type, item),
    work: itemInfo(item).prep,
    done: 0,
    patience,
    maxPatience: patience,
  };
  return {
    ...shop,
    seed,
    nextId: shop.nextId + 1,
    queue: [...shop.queue, c],
    events: [...shop.events, { kind: "arrive", id: c.id }],
  };
}

/** Hand over every finished order and get paid. */
function settle(shop: Shop, byTap: boolean): Shop {
  const finished = shop.queue.filter((c) => c.done >= c.work - 1e-9);
  if (finished.length === 0) return shop;
  const amount = finished.reduce((a, c) => a + c.pay, 0);
  return {
    ...shop,
    queue: shop.queue.filter((c) => c.done < c.work - 1e-9),
    progress: {
      ...shop.progress,
      earned: shop.progress.earned + amount,
      served: shop.progress.served + finished.length,
    },
    events: [
      ...shop.events,
      ...finished.map((c) => ({
        kind: "served" as const,
        id: c.id,
        type: c.type,
        item: c.item,
        amount: c.pay,
        byTap,
      })),
    ],
  };
}

/** Run the shop clock forward by `dt` seconds (the game loop calls this every frame). */
export function step(shop: Shop, dt: number): Shop {
  if (dt <= 0) return shop;
  let s = shop;
  const p = s.progress;

  // Stoves: each of the first few orders brews by itself.
  const perStove = autoWork(p) / stoves(p);
  let missed = 0;
  const leaving: number[] = [];
  const queue = s.queue.map((c, i) => {
    if (i < stoves(p)) return { ...c, done: Math.min(c.work, c.done + perStove * dt) };
    // Someone whose order you've started (by tapping) waits happily.
    if (c.done > 0) return c;
    const patience = c.patience - dt;
    if (patience <= 0) {
      missed++;
      leaving.push(c.id);
    }
    return { ...c, patience };
  });
  s = {
    ...s,
    queue: queue.filter((c) => !leaving.includes(c.id)),
    progress: missed ? { ...p, missed: p.missed + missed } : p,
    events: [...s.events, ...leaving.map((id) => ({ kind: "left" as const, id }))],
  };
  s = settle(s, false);

  // New customers.
  let left = dt;
  while (left >= s.nextArrival) {
    left -= s.nextArrival;
    if (s.queue.length >= seats(s.progress)) {
      s = {
        ...s,
        progress: { ...s.progress, missed: s.progress.missed + 1 },
        events: [...s.events, { kind: "full" }],
      };
    } else {
      s = newCustomer(s);
    }
    const [seed, gap] = arrivalGap(s.progress, s.seed);
    s = { ...s, seed, nextArrival: gap };
  }
  return { ...s, nextArrival: s.nextArrival - left };
}

/** One tap on the stall: pour for whoever is at the front, spilling over to the next. */
export function tap(shop: Shop): Shop {
  if (shop.queue.length === 0) return shop;
  let work = tapWork(shop.progress);
  const queue = shop.queue.map((c) => {
    if (work <= 0) return c;
    const use = Math.min(work, c.work - c.done);
    work -= use;
    return { ...c, done: c.done + use };
  });
  return settle({ ...shop, queue }, true);
}

/** Swap in new progress (after buying), keeping the queue. Customers keep their orders. */
export function withProgress(shop: Shop, progress: Progress): Shop {
  return { ...shop, progress };
}

/** Take the events out for the renderer. */
export function drainEvents(shop: Shop): [Shop, ShopEvent[]] {
  return [{ ...shop, events: [] }, shop.events];
}
