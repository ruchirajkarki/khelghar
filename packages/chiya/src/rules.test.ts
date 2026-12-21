import { describe, expect, it } from "vitest";
import {
  addOffline,
  arrivalRate,
  autoWork,
  averageOrder,
  buy,
  checkPurchase,
  checkSave,
  customerInfo,
  customerWeights,
  drainEvents,
  fastestEarning,
  IMPORT_LIMIT,
  ITEMS,
  kettleSpeed,
  maxSale,
  money,
  newProgress,
  offlineEarnings,
  offlineHours,
  openShop,
  orderWeights,
  type Progress,
  parseProgress,
  patienceBoost,
  rand,
  type Shop,
  STAGES,
  salePrice,
  seats,
  spent,
  step,
  stoves,
  tap,
  tapWork,
  tipFor,
  UPGRADES,
  upgradeCost,
  withProgress,
} from "./index";

const T0 = 1_700_000_000_000;
const rich = (p: Progress, extra = 1_000_000): Progress => ({ ...p, earned: p.earned + extra });

function run(s: Shop, seconds: number, dt = 0.05) {
  for (let t = 0; t < seconds; t += dt) s = step(s, dt);
  return s;
}

describe("money", () => {
  it("is earned minus spent, and starts at zero", () => {
    const p = newProgress(T0);
    expect(money(p)).toBe(0);
    expect(spent(p)).toBe(0);
  });

  it("buying costs what it says and you can't go below zero", () => {
    let p = { ...newProgress(T0), earned: 100 };
    const check = checkPurchase(p, { kind: "upgrade", id: "kettle" });
    expect(check).toEqual({ ok: true, cost: 80 });
    p = buy(p, { kind: "upgrade", id: "kettle" });
    expect(p.upgrades.kettle).toBe(1);
    expect(money(p)).toBe(20);
    const again = buy(p, { kind: "upgrade", id: "kettle" });
    expect(again).toBe(p);
    expect(checkPurchase(p, { kind: "upgrade", id: "kettle" })).toEqual({
      ok: false,
      reason: "money",
      cost: upgradeCost("kettle", 1),
    });
  });

  it("upgrade costs grow each level", () => {
    for (const u of UPGRADES) {
      if (u.maxLevel < 2) continue;
      expect(upgradeCost(u.id, 1)).toBeGreaterThan(upgradeCost(u.id, 0));
    }
  });
});

describe("stages and unlocks", () => {
  it("items and upgrades wait for their stage", () => {
    const p = rich(newProgress(T0));
    expect(checkPurchase(p, { kind: "item", id: "samosa" })).toMatchObject({
      ok: false,
      reason: "locked",
    });
    expect(checkPurchase(p, { kind: "upgrade", id: "bench" })).toMatchObject({
      ok: false,
      reason: "locked",
    });
    const pasal = buy(p, { kind: "stage" });
    expect(pasal.stage).toBe(1);
    expect(checkPurchase(pasal, { kind: "item", id: "samosa" }).ok).toBe(true);
  });

  it("a thela has room for one stove; the next stage makes room for a second", () => {
    const p = rich(newProgress(T0));
    expect(checkPurchase(p, { kind: "upgrade", id: "stove" })).toMatchObject({
      ok: false,
      reason: "locked",
    });
    let pasal = buy(p, { kind: "stage" });
    pasal = buy(pasal, { kind: "upgrade", id: "stove" });
    expect(stoves(pasal)).toBe(2);
    expect(checkPurchase(pasal, { kind: "upgrade", id: "stove" })).toMatchObject({
      ok: false,
      reason: "locked",
    });
  });

  it("the café is the last stage and everything can be bought there", () => {
    let p = rich(newProgress(T0), 100_000_000);
    for (let i = 0; i < STAGES.length; i++) p = buy(p, { kind: "stage" });
    expect(p.stage).toBe(STAGES.length - 1);
    expect(checkPurchase(p, { kind: "stage" })).toEqual({ ok: false, reason: "maxed" });
    for (const item of ITEMS) p = buy(p, { kind: "item", id: item.id });
    expect(p.menu).toHaveLength(ITEMS.length);
    for (const u of UPGRADES)
      for (let l = 0; l < u.maxLevel + 2; l++) p = buy(p, { kind: "upgrade", id: u.id });
    for (const u of UPGRADES) expect(p.upgrades[u.id]).toBe(u.maxLevel);
    expect(money(p)).toBeGreaterThanOrEqual(0);
    expect(parseProgress(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
});

describe("the shop", () => {
  it("customers come, and tapping serves them and pays", () => {
    let s = openShop(newProgress(T0), 42);
    s = run(s, 10);
    expect(s.queue.length).toBeGreaterThan(0);
    const before = s.progress.earned;
    for (let i = 0; i < 40; i++) s = tap(s);
    expect(s.progress.earned).toBeGreaterThan(before);
    expect(s.progress.served).toBeGreaterThan(0);
    expect(s.events.some((e) => e.kind === "served" && e.byTap)).toBe(true);
  });

  it("the stove brews slowly on its own", () => {
    let s = openShop(newProgress(T0), 7);
    s = run(s, 120);
    expect(s.progress.served).toBeGreaterThan(0);
    expect(s.events.some((e) => e.kind === "served" && !e.byTap)).toBe(true);
  });

  it("never seats more people than there is room for; the rest are missed", () => {
    let s = openShop(newProgress(T0), 3);
    for (let i = 0; i < 600; i++) {
      s = step(s, 0.5);
      expect(s.queue.length).toBeLessThanOrEqual(seats(s.progress));
    }
    expect(s.progress.missed).toBeGreaterThan(0);
  });

  it("is the same every time for the same seed", () => {
    const a = run(openShop(newProgress(T0), 99), 60);
    const b = run(openShop(newProgress(T0), 99), 60);
    expect(a.progress).toEqual(b.progress);
  });

  it("only serves what is on the menu", () => {
    let p = rich(newProgress(T0));
    p = buy(p, { kind: "item", id: "biskut" });
    let s = openShop(p, 5);
    s = run(s, 30);
    for (const c of s.queue) expect(["dudh-chiya", "biskut"]).toContain(c.item);
  });

  it("more stoves earn more without tapping", () => {
    let p = buy(rich(newProgress(T0)), { kind: "stage" });
    const one = run(openShop(p, 11), 300).progress.earned - p.earned;
    p = buy(p, { kind: "upgrade", id: "stove" });
    const two = run(openShop(p, 11), 300).progress.earned - p.earned;
    expect(two).toBeGreaterThan(one);
  });
});

describe("while you're away", () => {
  it("a quick reload earns nothing", () => {
    expect(offlineEarnings(newProgress(T0), 30_000).amount).toBe(0);
  });

  it("earns a little, and stops at the cap", () => {
    const p = newProgress(T0);
    const hour = offlineEarnings(p, 3600_000);
    expect(hour.amount).toBeGreaterThan(0);
    const day = offlineEarnings(p, 24 * 3600_000);
    expect(day.capped).toBe(true);
    expect(day.seconds).toBe(offlineHours(p) * 3600);
    expect(day.amount).toBe(offlineEarnings(p, offlineHours(p) * 3600_000).amount);
  });

  it("didi keeps the shop going longer", () => {
    let p = buy(rich(newProgress(T0)), { kind: "stage" });
    const before = offlineEarnings(p, 24 * 3600_000).amount;
    p = buy(p, { kind: "upgrade", id: "didi" });
    expect(offlineEarnings(p, 24 * 3600_000).amount).toBeGreaterThan(before);
  });

  it("is roughly what the stoves make when you play hands-off, but less", () => {
    let p = buy(rich(newProgress(T0)), { kind: "stage" });
    p = buy(p, { kind: "upgrade", id: "stove" });
    const handsOff = run(openShop(p, 21), 1800, 0.1).progress.earned - p.earned;
    const away = offlineEarnings(p, 1800_000).amount;
    expect(away).toBeGreaterThan(0);
    expect(away).toBeLessThan(handsOff);
  });

  it("adds to earned and served", () => {
    const p = newProgress(T0);
    const e = offlineEarnings(p, 3600_000);
    const q = addOffline(p, e);
    expect(q.earned).toBe(e.amount);
    expect(q.served).toBe(e.customers);
  });
});

describe("checking saves", () => {
  it("reads back a real save and refuses junk", () => {
    const p = run(openShop(newProgress(T0), 1), 60).progress;
    expect(parseProgress(JSON.parse(JSON.stringify(p)))).toEqual(p);
    expect(parseProgress(null)).toBeNull();
    expect(parseProgress({ ...p, version: 2 })).toBeNull();
    expect(parseProgress({ ...p, stage: 9 })).toBeNull();
    expect(parseProgress({ ...p, earned: -5 })).toBeNull();
    expect(parseProgress({ ...p, earned: 1.5 })).toBeNull();
    expect(parseProgress({ ...p, menu: ["coffee", "dudh-chiya"] })).toBeNull();
    expect(parseProgress({ ...p, menu: ["kalo-chiya"] })).toBeNull();
    expect(parseProgress({ ...p, upgrades: { ...p.upgrades, kettle: 99 } })).toBeNull();
  });

  it("refuses a shop that spent more than it earned", () => {
    const p = { ...newProgress(T0), upgrades: { ...newProgress(T0).upgrades, kettle: 3 } };
    expect(parseProgress(p)).toBeNull();
  });

  it("refuses a stove that doesn't fit", () => {
    const p = { ...rich(newProgress(T0)), upgrades: { ...newProgress(T0).upgrades, stove: 1 } };
    expect(parseProgress(p)).toBeNull();
  });

  it("accepts honest play between saves", () => {
    let s = openShop(newProgress(T0), 8);
    const prev = s.progress;
    for (let i = 0; i < 200; i++) {
      s = step(s, 0.1);
      for (let k = 0; k < 8; k++) s = tap(s);
    }
    expect(checkSave(prev, s.progress, 20_000)).toEqual({ ok: true });
  });

  it("accepts offline earnings the server worked out", () => {
    const prev = newProgress(T0);
    const away = 5 * 3600_000;
    const next = addOffline(prev, offlineEarnings(prev, away));
    expect(checkSave(prev, next, away)).toEqual({ ok: true });
  });

  it("refuses money from nowhere, a fiddled clock, or going backwards", () => {
    const prev = run(openShop(newProgress(T0), 2), 30).progress;
    const tooRich = { ...prev, earned: prev.earned + 50_000 };
    expect(checkSave(prev, tooRich, 10_000).ok).toBe(false);
    // Claiming a week away does not help: the stoves stop at the cap.
    expect(checkSave(prev, { ...prev, earned: prev.earned + 500_000 }, 7 * 24 * 3600_000).ok).toBe(
      false,
    );
    expect(checkSave(prev, { ...prev, served: prev.served - 1 }, 10_000).ok).toBe(false);
    expect(checkSave(prev, { ...prev, startedAt: T0 + 1 }, 10_000).ok).toBe(false);
  });

  it("caps what a new account can bring over", () => {
    const small = { ...newProgress(T0), earned: 5_000 };
    expect(checkSave(null, small, 0).ok).toBe(true);
    expect(checkSave(null, { ...small, earned: IMPORT_LIMIT + 1 }, 0).ok).toBe(false);
  });

  it("the speed limit is above what anyone could really earn", () => {
    let p = buy(rich(newProgress(T0)), { kind: "stage" });
    p = buy(p, { kind: "item", id: "samosa" });
    let s = openShop(p, 4);
    const start = s.progress.earned;
    for (let i = 0; i < 600; i++) {
      s = step(s, 0.1);
      for (let k = 0; k < 10; k++) s = tap(s);
    }
    const perSecond = (s.progress.earned - start) / 60;
    expect(perSecond).toBeLessThan(fastestEarning(s.progress));
    expect(autoWork(p)).toBeGreaterThan(0);
  });
});

describe("economy calculations and purchase edge cases", () => {
  it("counts stage costs, menu unlock costs, and exact-money purchases", () => {
    let p = { ...newProgress(T0), earned: 80 };
    expect(checkPurchase(p, { kind: "upgrade", id: "kettle" })).toEqual({ ok: true, cost: 80 });
    p = buy(p, { kind: "upgrade", id: "kettle" });
    expect(money(p)).toBe(0);
    expect(parseProgress(JSON.parse(JSON.stringify(p)))).toEqual(p);

    const rich0 = rich(newProgress(T0), 50_000);
    const pasal = buy(rich0, { kind: "stage" });
    expect(spent(pasal)).toBe(STAGES[1].cost);
    const withSamosa = buy(pasal, { kind: "item", id: "samosa" });
    const samosaUnlock = ITEMS.find((i) => i.id === "samosa")!.unlock;
    expect(spent(withSamosa)).toBe(STAGES[1].cost + samosaUnlock);
    expect(checkPurchase(withSamosa, { kind: "item", id: "samosa" })).toEqual({
      ok: false,
      reason: "owned",
    });
  });

  it("scales kettle, bench, sign, radio, wifi and customer weights/tips", () => {
    let p = rich(newProgress(T0), 10_000_000);
    expect(customerWeights(p).every((c) => c.weight > 0)).toBe(true);
    expect(customerWeights(p).some((c) => c.type === "trekker")).toBe(false);

    while (p.stage < 2) p = buy(p, { kind: "stage" });
    const baseSpeed = kettleSpeed(p);
    const baseSeats = seats(p);
    const baseArrivals = arrivalRate(p);
    const basePatience = patienceBoost(p);
    const baseAuto = autoWork(p);
    const baseTap = tapWork(p);
    const officeBefore = customerWeights(p).find((c) => c.type === "office")!.weight;
    const studentBefore = customerWeights(p).find((c) => c.type === "student")!.weight;
    const officeTipBefore = tipFor(p, "office");
    const studentTipBefore = tipFor(p, "student");

    p = buy(p, { kind: "upgrade", id: "kettle" });
    p = buy(p, { kind: "upgrade", id: "bench" });
    p = buy(p, { kind: "upgrade", id: "sign" });
    p = buy(p, { kind: "upgrade", id: "radio" });
    p = buy(p, { kind: "upgrade", id: "wifi" });

    expect(kettleSpeed(p)).toBeCloseTo(baseSpeed + 0.25);
    expect(seats(p)).toBe(baseSeats + 2);
    expect(arrivalRate(p)).toBeCloseTo(baseArrivals * 1.15);
    expect(patienceBoost(p)).toBeCloseTo(basePatience + 0.2);
    expect(autoWork(p)).toBeGreaterThan(baseAuto);
    expect(tapWork(p)).toBeGreaterThan(baseTap);
    expect(customerWeights(p).find((c) => c.type === "office")!.weight).toBe(officeBefore * 2);
    expect(customerWeights(p).find((c) => c.type === "student")!.weight).toBe(studentBefore);
    expect(tipFor(p, "office")).toBeCloseTo(officeTipBefore + 0.15);
    expect(tipFor(p, "student")).toBe(studentTipBefore);
    expect(salePrice(p, "office", "dudh-chiya")).toBe(
      Math.round(ITEMS[0].price * tipFor(p, "office")),
    );
  });

  it("computes weighted averageOrder, orderWeights and maxSale, and marks maxed upgrades", () => {
    let p = rich(newProgress(T0), 10_000_000);
    p = buy(p, { kind: "stage" });
    p = buy(p, { kind: "item", id: "samosa" });
    const avg = averageOrder(p);
    expect(avg.value).toBeGreaterThan(ITEMS[0].price);
    expect(avg.value).toBeLessThanOrEqual(maxSale(p));
    expect(avg.work).toBeGreaterThan(ITEMS[0].prep);
    expect(orderWeights(p, "student")).toHaveLength(2);
    expect(customerInfo("student").type).toBe("student");

    const kettleMax = UPGRADES.find((u) => u.id === "kettle")!.maxLevel;
    for (let i = 0; i < kettleMax; i++) p = buy(p, { kind: "upgrade", id: "kettle" });
    expect(checkPurchase(p, { kind: "upgrade", id: "kettle" })).toEqual({
      ok: false,
      reason: "maxed",
    });
  });
});

describe("shop patience, tap spillover and save boundary checks", () => {
  it("caps initial arrival at 1s, ignores non-positive dt, and drains events", () => {
    const p = newProgress(T0);
    const s = openShop(p, 123);
    expect(s.nextArrival).toBeLessThanOrEqual(1);
    expect(step(s, 0)).toBe(s);
    expect(step(s, -2)).toBe(s);
    expect(tap(s)).toBe(s);

    const stepped = step(s, s.nextArrival);
    expect(stepped.events).toContainEqual({ kind: "arrive", id: 1 });
    expect(stepped.nextId).toBe(2);
    const [drained, ev] = drainEvents(stepped);
    expect(ev).toHaveLength(1);
    expect(drained.events).toEqual([]);
    const swapped = withProgress(drained, rich(p, 50));
    expect(swapped.progress.earned).toBe(50);
  });

  it("expires unstarted waiting customers, keeps partially poured ones, and spills tap work", () => {
    let p = rich(newProgress(T0), 100_000);
    p = buy(p, { kind: "stage" });
    p = buy(p, { kind: "upgrade", id: "radio" });
    const base = openShop(buy(rich(newProgress(T0), 100_000), { kind: "stage" }), 1);
    const sRadio = step(openShop(p, 1), 1);
    const sPlain = step(base, 1);
    expect(sRadio.queue[0].maxPatience).toBeGreaterThan(sPlain.queue[0].maxPatience);

    // Three customers in queue on 1 stove: #1 on stove, #2 partially tapped, #3 untouched.
    const c1 = {
      id: 1,
      type: "student" as const,
      item: "dudh-chiya" as const,
      pay: 20,
      work: 100,
      done: 99.8,
      patience: 5,
      maxPatience: 5,
    };
    const c2 = { ...c1, id: 2, work: 10, done: 0, patience: 2 };
    const c3 = { ...c1, id: 3, work: 10, done: 0, patience: 1 };
    let custom: Shop = { ...base, queue: [c1, c2, c3], nextId: 4, nextArrival: 100, events: [] };

    // One tap (0.7 work) finishes c1 (needs 0.2) and spills 0.5 onto c2, leaving c3 at 0.
    custom = tap(custom);
    expect(custom.queue.map((c) => c.id)).toEqual([2, 3]);
    expect(custom.queue[0].done).toBeCloseTo(0.5);
    expect(custom.queue[1].done).toBe(0);

    // Now put a slow customer at the front so #2 (done > 0) and #3 (done === 0) wait off-stove.
    custom = {
      ...custom,
      queue: [{ ...c1, id: 10, work: 100, done: 0 }, custom.queue[0], custom.queue[1]],
      events: [],
    };
    custom = step(custom, 1.5);
    // #3 ran out of patience and left; #2 had done > 0 so waited happily.
    expect(custom.queue.map((c) => c.id)).toEqual([10, 2]);
    expect(custom.progress.missed).toBe(1);
    expect(custom.events).toContainEqual({ kind: "left", id: 3 });
  });

  it("emits full event and produces well-spread deterministic rand values", () => {
    let s = openShop(newProgress(T0), 3);
    s = run(s, 300, 0.5);
    expect(s.events.some((e) => e.kind === "full")).toBe(true);

    let seed = 1;
    const vals: number[] = [];
    for (let i = 0; i < 40; i++) {
      const [next, r] = rand(seed);
      expect(next).not.toBe(seed);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(1);
      vals.push(r);
      seed = next;
    }
    expect(vals.some((v) => v < 0.25)).toBe(true);
    expect(vals.some((v) => v >= 0.75)).toBe(true);
  });

  it("checks offline boundaries and every parseProgress / checkSave rejection reason", () => {
    const p = newProgress(T0);
    expect(offlineEarnings(p, -5000)).toEqual({
      amount: 0,
      customers: 0,
      seconds: 0,
      capped: false,
    });
    expect(offlineEarnings(p, 59_999).amount).toBe(0);
    const at60 = offlineEarnings(p, 60_000);
    expect(at60.seconds).toBe(60);
    expect(at60.capped).toBe(false);
    const atCap = offlineEarnings(p, offlineHours(p) * 3600_000);
    expect(atCap.capped).toBe(false);

    // Shop with fast stoves vs slow arrivals exercises the arrivalRate cap in offlineEarnings.
    let fastStoves = rich(newProgress(T0), 10_000_000);
    while (fastStoves.stage < 3) fastStoves = buy(fastStoves, { kind: "stage" });
    for (let i = 0; i < 3; i++) fastStoves = buy(fastStoves, { kind: "upgrade", id: "stove" });
    for (let i = 0; i < 10; i++) fastStoves = buy(fastStoves, { kind: "upgrade", id: "kettle" });
    expect(offlineEarnings(fastStoves, 3600_000).customers).toBeLessThanOrEqual(
      Math.floor(arrivalRate(fastStoves) * 0.35 * 3600),
    );

    expect(parseProgress("bad")).toBeNull();
    expect(parseProgress({ ...p, stage: -1 })).toBeNull();
    expect(parseProgress({ ...p, stage: STAGES.length })).toBeNull();
    expect(parseProgress({ ...p, menu: "dudh-chiya" })).toBeNull();
    expect(parseProgress({ ...p, menu: Array(ITEMS.length + 1).fill("dudh-chiya") })).toBeNull();
    expect(parseProgress({ ...p, menu: ["dudh-chiya", "dudh-chiya"] })).toBeNull();
    expect(parseProgress({ ...p, menu: ["dudh-chiya", "samosa"] })).toBeNull();
    expect(parseProgress({ ...p, upgrades: null })).toBeNull();
    expect(
      parseProgress({ ...p, earned: 10_000, upgrades: { ...p.upgrades, bench: 1 } }),
    ).toBeNull();
    expect(parseProgress({ ...p, startedAt: Number.NaN })).toBeNull();

    expect(checkSave(null, { ...p, earned: IMPORT_LIMIT }, 0)).toEqual({ ok: true });
    expect(checkSave(null, { ...p, earned: IMPORT_LIMIT + 1 }, 0)).toEqual({
      ok: false,
      reason: "too much progress to bring over",
    });

    let prev = rich(newProgress(T0), 5_000);
    prev = buy(prev, { kind: "stage" });
    prev = buy(prev, { kind: "item", id: "samosa" });
    prev = buy(prev, { kind: "upgrade", id: "kettle" });
    prev = { ...prev, served: 10, missed: 4 };

    expect(checkSave(prev, { ...prev, stage: 0 }, 1000)).toEqual({
      ok: false,
      reason: "stage went back",
    });
    expect(checkSave(prev, { ...prev, menu: ["dudh-chiya"] }, 1000)).toEqual({
      ok: false,
      reason: "menu shrank",
    });
    expect(checkSave(prev, { ...prev, upgrades: { ...prev.upgrades, kettle: 0 } }, 1000)).toEqual({
      ok: false,
      reason: "kettle went back",
    });
    expect(checkSave(prev, { ...prev, earned: prev.earned - 1 }, 1000)).toEqual({
      ok: false,
      reason: "totals went back",
    });
    expect(checkSave(prev, { ...prev, missed: prev.missed - 1 }, 1000)).toEqual({
      ok: false,
      reason: "totals went back",
    });
    expect(checkSave(prev, { ...prev, served: prev.served + 10_000 }, 1000)).toEqual({
      ok: false,
      reason: "served too fast",
    });
  });
});
