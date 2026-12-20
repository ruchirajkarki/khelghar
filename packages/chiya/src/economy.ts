import {
  CUSTOMERS,
  type CustomerType,
  customerInfo,
  type ItemId,
  itemInfo,
  STAGES,
  UPGRADES,
  type UpgradeId,
  upgradeInfo,
} from "./content";

/**
 * The part of the game that is saved: what you own and how much you have
 * earned. Money is never stored. It is always worked out from what you
 * earned minus what you spent, so a save can be checked for sense.
 */
export interface Progress {
  version: 1;
  /** 0 = thela ... 3 = café. */
  stage: number;
  /** Items on the menu (dudh chiya is always there). */
  menu: ItemId[];
  upgrades: Record<UpgradeId, number>;
  /** All rupees ever earned (whole rupees). */
  earned: number;
  served: number;
  /** Customers who walked off without being served. */
  missed: number;
  /** When this shop was opened (ms). */
  startedAt: number;
}

/** Rupees you start with: none. The first few glasses of chiya pay for the first upgrade. */
export const START_MONEY = 0;

export function newProgress(now: number): Progress {
  return {
    version: 1,
    stage: 0,
    menu: ["dudh-chiya"],
    upgrades: { stove: 0, kettle: 0, bench: 0, sign: 0, radio: 0, didi: 0, wifi: 0 },
    earned: 0,
    served: 0,
    missed: 0,
    startedAt: now,
  };
}

export function upgradeCost(id: UpgradeId, level: number): number {
  const u = upgradeInfo(id);
  return Math.round(u.base * u.growth ** level);
}

/** Everything bought so far, in rupees. */
export function spent(p: Progress): number {
  let total = 0;
  for (let s = 1; s <= p.stage; s++) total += STAGES[s].cost;
  for (const id of p.menu) total += itemInfo(id).unlock;
  for (const u of UPGRADES)
    for (let l = 0; l < p.upgrades[u.id]; l++) total += upgradeCost(u.id, l);
  return total;
}

export function money(p: Progress): number {
  return START_MONEY + p.earned - spent(p);
}

// ---- What the current shop can do ------------------------------------------

export const stoves = (p: Progress) => 1 + p.upgrades.stove;
export const kettleSpeed = (p: Progress) => 1 + 0.25 * p.upgrades.kettle;
export const seats = (p: Progress) => STAGES[p.stage].seats + 2 * p.upgrades.bench;
export const arrivalRate = (p: Progress) => STAGES[p.stage].arrivals * (1 + 0.15 * p.upgrades.sign);
export const patienceBoost = (p: Progress) => 1 + 0.2 * p.upgrades.radio;
/** Hours of earnings that build up while you're away. */
export const offlineHours = (p: Progress) => 2 + 2 * p.upgrades.didi;

/** Work (seconds of brewing) your stoves do by themselves each second. */
export function autoWork(p: Progress): number {
  // The first stove simmers slowly on its own; every extra stove has a helper.
  return (0.12 + 0.7 * (stoves(p) - 1)) * kettleSpeed(p);
}

/** Work one tap does. */
export const tapWork = (p: Progress) => 0.7 * kettleSpeed(p);

/** How likely each customer type is to walk up, right now. */
export function customerWeights(p: Progress): { type: CustomerType; weight: number }[] {
  return CUSTOMERS.map((c) => {
    let weight = c.weight[p.stage];
    if (c.type === "office" && p.upgrades.wifi > 0) weight *= 2;
    return { type: c.type, weight };
  }).filter((c) => c.weight > 0);
}

export function tipFor(p: Progress, type: CustomerType): number {
  const base = customerInfo(type).tip;
  return type === "office" && p.upgrades.wifi > 0 ? base + 0.15 : base;
}

/** What a customer of this type orders, as weights over the menu. */
export function orderWeights(p: Progress, type: CustomerType): { item: ItemId; weight: number }[] {
  const likes = customerInfo(type).likes;
  return p.menu.map((item) => ({ item, weight: likes[item] ?? 1 }));
}

/** Rupees this customer pays for this item (whole rupees). */
export function salePrice(p: Progress, type: CustomerType, item: ItemId): number {
  return Math.round(itemInfo(item).price * tipFor(p, type));
}

/** Average rupees and brewing work per customer, over who comes and what they order. */
export function averageOrder(p: Progress): { value: number; work: number } {
  let value = 0,
    work = 0,
    total = 0;
  for (const c of customerWeights(p)) {
    const orders = orderWeights(p, c.type);
    const sum = orders.reduce((a, o) => a + o.weight, 0);
    for (const o of orders) {
      const w = (c.weight * o.weight) / sum;
      value += w * salePrice(p, c.type, o.item);
      work += w * itemInfo(o.item).prep;
      total += w;
    }
  }
  return { value: value / total, work: work / total };
}

/** The most one customer can ever pay in this shop. */
export function maxSale(p: Progress): number {
  let best = 0;
  for (const c of customerWeights(p))
    for (const item of p.menu) best = Math.max(best, salePrice(p, c.type, item));
  return best;
}

// ---- Buying ---------------------------------------------------------------

export type Purchase =
  { kind: "upgrade"; id: UpgradeId } | { kind: "item"; id: ItemId } | { kind: "stage" };

export type PurchaseCheck =
  | { ok: true; cost: number }
  | { ok: false; reason: "maxed" | "locked" | "owned" | "money"; cost?: number };

export function maxUpgradeLevel(p: Progress, id: UpgradeId): number {
  const u = upgradeInfo(id);
  if (id === "stove") return Math.min(u.maxLevel, STAGES[p.stage].maxStoves - 1);
  return u.maxLevel;
}

export function checkPurchase(p: Progress, what: Purchase): PurchaseCheck {
  const have = money(p);
  let cost: number;
  if (what.kind === "stage") {
    const next = STAGES[p.stage + 1];
    if (!next) return { ok: false, reason: "maxed" };
    cost = next.cost;
  } else if (what.kind === "item") {
    const item = itemInfo(what.id);
    if (!item) return { ok: false, reason: "locked" };
    if (p.menu.includes(what.id)) return { ok: false, reason: "owned" };
    if (item.stage > p.stage) return { ok: false, reason: "locked", cost: item.unlock };
    cost = item.unlock;
  } else {
    const u = upgradeInfo(what.id);
    if (!u) return { ok: false, reason: "locked" };
    if (u.stage > p.stage)
      return { ok: false, reason: "locked", cost: upgradeCost(what.id, p.upgrades[what.id]) };
    const level = p.upgrades[what.id];
    const cap = maxUpgradeLevel(p, what.id);
    if (level >= cap) {
      // A stove you can't fit yet is "locked" (the next stage has room), not maxed.
      return level < u.maxLevel
        ? { ok: false, reason: "locked", cost: upgradeCost(what.id, level) }
        : { ok: false, reason: "maxed" };
    }
    cost = upgradeCost(what.id, level);
  }
  return have >= cost ? { ok: true, cost } : { ok: false, reason: "money", cost };
}

/** Buy something. Returns the same object if you can't. */
export function buy(p: Progress, what: Purchase): Progress {
  if (!checkPurchase(p, what).ok) return p;
  if (what.kind === "stage") return { ...p, stage: p.stage + 1 };
  if (what.kind === "item") return { ...p, menu: [...p.menu, what.id] };
  return { ...p, upgrades: { ...p.upgrades, [what.id]: p.upgrades[what.id] + 1 } };
}
