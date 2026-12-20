import { describe, expect, it } from "vitest";
import {
  addOffline,
  autoWork,
  buy,
  checkPurchase,
  checkSave,
  fastestEarning,
  IMPORT_LIMIT,
  ITEMS,
  money,
  newProgress,
  offlineEarnings,
  offlineHours,
  openShop,
  type Progress,
  parseProgress,
  type Shop,
  STAGES,
  seats,
  spent,
  step,
  stoves,
  tap,
  UPGRADES,
  upgradeCost,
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
