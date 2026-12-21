import { describe, expect, it } from "vitest";
import {
  type Action,
  act,
  advanceDay,
  altitudeCostFactor,
  awayDays,
  bedPrice,
  beds,
  catchUp,
  DASHAIN_DAYS,
  DASHAIN_START,
  DAYS_PER_SEASON,
  DAYS_PER_YEAR,
  dayOfSeason,
  type GameState,
  GEAR_COST,
  GOALS,
  hotWater,
  isDashain,
  isGameState,
  loadCost,
  MAX_ROOMS,
  mealPrice,
  newGame,
  newLodge,
  nextLodgeCost,
  nextLodgeStop,
  planLoad,
  porterBlocked,
  porterNeedsGear,
  porterPosition,
  roomCost,
  rupees,
  STOPS,
  SUPPLY_PRICE,
  seasonOf,
  showerPrice,
  stockTarget,
  storeCapacity,
  USE,
  upgradeCost,
  yearOf,
} from "./index";

function must(s: GameState, a: Action): GameState {
  const r = act(s, a);
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}
function days(s: GameState, n: number) {
  for (let i = 0; i < n; i++) s = advanceDay(s);
  return s;
}

describe("setup and calendar", () => {
  it("starts with one teahouse, one porter and play money", () => {
    const s = newGame(1);
    expect(s.lodges).toHaveLength(1);
    expect(beds(s.lodges[0])).toBe(4);
    expect(s.porters[0].lodge).toBe(0);
    expect(s.cash).toBeGreaterThan(0);
    expect(isGameState(s)).toBe(true);
    expect(isGameState({ v: 2 })).toBe(false);
  });

  it("runs spring, monsoon, autumn, winter", () => {
    expect(seasonOf(0)).toBe("spring");
    expect(seasonOf(DAYS_PER_SEASON)).toBe("monsoon");
    expect(seasonOf(DAYS_PER_SEASON * 2)).toBe("autumn");
    expect(seasonOf(DAYS_PER_SEASON * 3)).toBe("winter");
    expect(seasonOf(DAYS_PER_SEASON * 4)).toBe("spring");
    expect(isDashain(DAYS_PER_SEASON * 2 + DASHAIN_START)).toBe(true);
    expect(isDashain(DASHAIN_START)).toBe(false);
  });

  it("is deterministic for the same seed and state", () => {
    const a = days(newGame(42), 30);
    const b = days(newGame(42), 30);
    expect(a).toEqual(b);
  });

  it("keeps the forecast it showed", () => {
    const s = newGame(7);
    const next = advanceDay(s);
    expect(next.weather).toBe(s.forecast[0]);
    expect(next.forecast[0]).toBe(s.forecast[1]);
  });
});

describe("porters and supplies", () => {
  it("buys a load, carries it up and delivers it", () => {
    let s = newGame(3);
    s.lodges[0].food = 0;
    s.lodges[0].fuel = 0;
    const cash = s.cash;
    s = advanceDay(s);
    const p = s.porters[0];
    // Either still walking up or already delivered on a one-day trip.
    expect(["up", "down", "idle"]).toContain(p.phase);
    expect(s.stats.spent).toBeGreaterThan(0);
    expect(cash).not.toBe(s.cash);
    s = days(s, 3);
    expect(s.stats.porterTrips).toBeGreaterThanOrEqual(1);
  });

  it("never loads a porter beyond 30 kg", () => {
    const s = newGame(4);
    for (const load of [20, 25, 30]) {
      const t = must(s, { type: "load", load });
      t.lodges[0].food = 0;
      t.lodges[0].fuel = 0;
      const l = planLoad(t, 0);
      expect(l.food + l.fuel).toBeLessThanOrEqual(load);
      expect(l.food + l.fuel).toBeGreaterThan(0);
    }
    expect(act(s, { type: "load", load: 40 }).ok).toBe(false);
  });

  it("does not send porters when the store room is full", () => {
    const s = newGame(5);
    s.lodges[0].food = 1000;
    s.lodges[0].fuel = 1000;
    expect(planLoad(s, 0)).toEqual({ food: 0, fuel: 0 });
  });

  it("needs warm gear to carry above 3,500 m", () => {
    let s = newGame(6);
    s.cash = 1_000_000;
    for (let i = 0; i < 3; i++) s = must(s, { type: "buildLodge" });
    expect(s.lodges[3].stop).toBe(3);
    s = must(s, { type: "assign", porter: s.porters[0].id, lodge: 3 });
    expect(porterBlocked(s, s.porters[0])).toMatch(/gear/);
    s = must(s, { type: "gear" });
    expect(porterBlocked(s, s.porters[0])).toBeNull();
    expect(s.porters[0].gear).toBe(true);
  });

  it("gives new hires gear when the policy is on", () => {
    let s = newGame(8);
    s.cash = 100_000;
    s = must(s, { type: "gear" });
    const before = s.cash;
    s = must(s, { type: "hire" });
    expect(s.porters).toHaveLength(2);
    expect(s.porters[1].gear).toBe(true);
    expect(s.cash).toBeLessThan(before);
  });

  it("pays a few days' wages when a porter is let go", () => {
    let s = newGame(9);
    s.porters[0].phase = "idle";
    const before = s.cash;
    s = must(s, { type: "letGo", porter: s.porters[0].id });
    expect(s.porters).toHaveLength(0);
    expect(s.cash).toBe(before - 3 * s.policy.wage);
  });

  it("sends porters home for Dashain, with a bonus when it is on", () => {
    let s = newGame(10);
    s.day = DAYS_PER_SEASON * 2 + DASHAIN_START;
    s.porters[0].phase = "idle";
    s.lodges[0].food = 1000;
    s.lodges[0].fuel = 1000;
    const morale = s.morale;
    const spentBefore = s.stats.spent;
    s = advanceDay(s);
    expect(s.porters[0].phase).toBe("home");
    expect(s.stats.spent - spentBefore).toBeGreaterThanOrEqual(5 * s.policy.wage);
    expect(s.morale).toBeGreaterThan(morale);

    let t = newGame(10);
    t = must(t, { type: "dashainBonus", on: false });
    t.day = DAYS_PER_SEASON * 2 + DASHAIN_START;
    t.porters[0].phase = "idle";
    const m = t.morale;
    t = advanceDay(t);
    expect(t.morale).toBeLessThan(m);
  });

  it("lowers morale on low pay and heavy loads, raises it on fair treatment", () => {
    let low = must(must(newGame(11), { type: "wage", wage: 1200 }), { type: "load", load: 30 });
    let good = must(must(newGame(11), { type: "wage", wage: 2000 }), { type: "load", load: 20 });
    good.cash = 100_000;
    good = must(good, { type: "gear" });
    low = days(low, 15);
    good = days(good, 15);
    expect(good.morale).toBeGreaterThan(low.morale + 20);
  });
});

describe("guests and lodges", () => {
  it("never puts more guests in a lodge than it has beds", () => {
    let s = newGame(12);
    for (let i = 0; i < 40; i++) {
      s = advanceDay(s);
      for (const l of s.lodges) {
        const g = l.last!;
        expect(g.backpackers + g.comfort + g.group).toBeLessThanOrEqual(beds(l));
      }
    }
  });

  it("earns money from guests in spring", () => {
    const s = days(newGame(13), 10);
    expect(s.stats.guests).toBeGreaterThan(10);
    expect(s.stats.income).toBeGreaterThan(5000);
  });

  it("guests go hungry without food, and the rating falls", () => {
    let s = newGame(14);
    s.porters = [];
    s.lodges[0].food = 0;
    s.lodges[0].fuel = 0;
    s.lodges[0].rating = 4;
    s = days(s, 5);
    expect(s.lodges[0].last!.hungry).toBeGreaterThan(0);
    expect(s.lodges[0].rating).toBeLessThan(4);
  });

  it("gas showers use fuel, solar showers need sun", () => {
    let s = newGame(15);
    s.cash = 1_000_000;
    s = must(s, { type: "upgrade", lodge: 0, kind: "shower" });
    expect(s.lodges[0].shower).toBe(1);
    s = must(s, { type: "upgrade", lodge: 0, kind: "shower" });
    expect(s.lodges[0].shower).toBe(2);
    expect(upgradeCost(s.lodges[0], "shower")).toBeNull();
  });

  it("opens lodges in order up the trail, costing more up high", () => {
    let s = newGame(16);
    s.cash = 10_000_000;
    let last = 0;
    for (let i = 1; i < STOPS.length; i++) {
      s = must(s, { type: "buildLodge" });
      expect(s.lodges[i].stop).toBe(i);
      expect(STOPS[i].lodgeCost).toBeGreaterThan(last);
      last = STOPS[i].lodgeCost;
    }
    expect(act(s, { type: "buildLodge" }).ok).toBe(false);
    expect(upgradeCost(newLodge(4), "kitchen")!).toBeGreaterThan(
      upgradeCost(newLodge(0), "kitchen")!,
    );
  });

  it("won't let you spend money you don't have", () => {
    const s = newGame(17);
    s.cash = 100;
    const r = act(s, { type: "buildLodge" });
    expect(r.ok).toBe(false);
  });

  it("keeps guests who are snowed in", () => {
    let s = newGame(18);
    s.cash = 1_000_000;
    s = must(s, { type: "buildLodge" });
    s = must(s, { type: "buildLodge" });
    s = must(s, { type: "upgrade", lodge: 2, kind: "rooms" });
    s.lodges[2].last = {
      backpackers: 3,
      comfort: 1,
      group: 0,
      turnedAway: 0,
      hungry: 0,
      hotShowers: 0,
      coldShowers: 0,
      income: 0,
      happiness: 3,
    };
    s.lodges[2].food = 100;
    s.lodges[2].fuel = 100;
    s.snowClosed = { from: 2, days: 3 };
    s = advanceDay(s);
    const g = s.lodges[2].last!;
    expect(g.backpackers + g.comfort).toBe(4);
  });
});

describe("away time and helpers", () => {
  it("catches up the days that passed while away", () => {
    const s = newGame(19);
    const { state, summary } = catchUp(s, 5);
    expect(state.day).toBe(5);
    expect(summary.days).toBe(5);
    expect(summary.cashChange).toBe(state.cash - s.cash);
  });

  it("counts away days with a cap", () => {
    expect(awayDays(0)).toBe(0);
    expect(awayDays(4 * 60_000)).toBe(0);
    expect(awayDays(11 * 60_000)).toBe(2);
    expect(awayDays(24 * 3600_000)).toBe(10);
    expect(awayDays(NaN)).toBe(0);
  });

  it("formats rupees the Nepali way", () => {
    expect(rupees(500)).toBe("Rs 500");
    expect(rupees(25_000)).toBe("Rs 25,000");
    expect(rupees(125_000)).toBe("Rs 1,25,000");
    expect(rupees(12_345_678)).toBe("Rs 1,23,45,678");
    expect(rupees(-2500)).toBe("-Rs 2,500");
  });

  it("has unique goal ids", () => {
    expect(new Set(GOALS.map((g) => g.id)).size).toBe(GOALS.length);
  });

  it("validates pricing formulas, hotWater, porterPosition, action guards, goals and save checks", () => {
    expect(yearOf(0)).toBe(1);
    expect(yearOf(DAYS_PER_YEAR - 1)).toBe(1);
    expect(yearOf(DAYS_PER_YEAR)).toBe(2);
    expect(dayOfSeason(DAYS_PER_SEASON + 4)).toBe(4);
    expect(isDashain(DAYS_PER_SEASON * 2 + DASHAIN_START + DASHAIN_DAYS - 1)).toBe(true);
    expect(isDashain(DAYS_PER_SEASON * 2 + DASHAIN_START + DASHAIN_DAYS)).toBe(false);

    // Pricing and cost formulas in data.ts.
    expect(bedPrice(0)).toBe(200);
    expect(bedPrice(3)).toBe(500);
    expect(mealPrice(0, 0)).toBe(650);
    expect(mealPrice(2, 2)).toBe(Math.round((650 + 440) * 1.3));
    expect(showerPrice(0)).toBe(150);
    expect(showerPrice(2)).toBe(250);
    expect(altitudeCostFactor(0)).toBe(1);
    expect(altitudeCostFactor(4)).toBe(2);
    expect(roomCost(0, 2)).toBe(Math.round((6000 * 1.3) / 100) * 100);
    expect(loadCost({ food: 10, fuel: 5 })).toBe(10 * SUPPLY_PRICE.food + 5 * SUPPLY_PRICE.fuel);

    // stockTarget, storeCapacity, hotWater branches.
    const l0 = newLodge(0);
    expect(hotWater(l0, "clear", "spring")).toBe(false);
    const solarHigh = { ...newLodge(2), shower: 1, comfort: 1 };
    expect(hotWater(solarHigh, "clear", "winter")).toBe(true);
    expect(hotWater(solarHigh, "cloudy", "spring")).toBe(true);
    expect(hotWater(solarHigh, "cloudy", "winter")).toBe(false);
    expect(hotWater(solarHigh, "rain", "spring")).toBe(false);
    const gas = { ...newLodge(0), shower: 2, fuel: USE.showerFuel };
    expect(hotWater(gas, "storm", "winter")).toBe(true);
    expect(hotWater({ ...gas, fuel: USE.showerFuel - 0.01 }, "clear", "spring")).toBe(false);
    expect(stockTarget(gas).fuel).toBeGreaterThan(stockTarget(l0).fuel);
    expect(stockTarget(solarHigh).fuel).toBeGreaterThan(stockTarget(newLodge(2)).fuel);
    expect(storeCapacity(l0)).toEqual({
      food: stockTarget(l0).food * 2,
      fuel: stockTarget(l0).fuel * 2,
    });

    // porterNeedsGear, porterPosition, porterBlocked, nextLodgeStop/Cost.
    expect(porterNeedsGear(0)).toBe(false);
    expect(porterNeedsGear(3)).toBe(true);
    let s = newGame(21);
    expect(nextLodgeStop(s)).toBe(1);
    expect(nextLodgeCost(s)).toBe(STOPS[1].lodgeCost);
    const p = s.porters[0];
    expect(porterPosition(p)).toBe(0);
    expect(porterPosition({ ...p, lodge: 1, phase: "up", legDays: 2, daysLeft: 1 }, 0)).toBeCloseTo(
      1,
    );
    expect(
      porterPosition({ ...p, lodge: 1, phase: "down", legDays: 2, daysLeft: 1 }, 0),
    ).toBeCloseTo(1);
    expect(porterPosition({ ...p, lodge: null, phase: "up", legDays: 2, daysLeft: 1 })).toBe(0);
    expect(porterBlocked(s, { ...p, lodge: null })).toBe("Resting");
    s.snowClosed = { from: 0, days: 2 };
    expect(porterBlocked(s, p)).toBe("Trail closed by snow");
    s.snowClosed = null;

    // Action rejection and update branches.
    expect(act(s, { type: "upgrade", lodge: 9, kind: "rooms" })).toEqual({
      ok: false,
      reason: "No such lodge",
    });
    expect(act(s, { type: "price", lodge: 9, price: "high" })).toEqual({
      ok: false,
      reason: "No such lodge",
    });
    s = must(s, { type: "price", lodge: 0, price: "high" });
    expect(s.lodges[0].price).toBe("high");
    s.lodges[0].rooms = MAX_ROOMS;
    expect(upgradeCost(s.lodges[0], "rooms")).toBeNull();
    expect(act(s, { type: "upgrade", lodge: 0, kind: "rooms" })).toEqual({
      ok: false,
      reason: "Already the best",
    });
    s.lodges[0].rooms = 2;
    s.cash = 10;
    expect(act(s, { type: "upgrade", lodge: 0, kind: "kitchen" })).toEqual({
      ok: false,
      reason: "Not enough money",
    });
    expect(act(s, { type: "gear" })).toEqual({ ok: false, reason: "Not enough money" });

    s.hireable = 0;
    expect(act(s, { type: "hire" }).ok).toBe(false);
    s.hireable = 2;
    s.policy.gear = true;
    s.cash = GEAR_COST - 1;
    expect(act(s, { type: "hire" })).toEqual({
      ok: false,
      reason: "Not enough money for their gear",
    });
    expect(act(s, { type: "gear" })).toEqual({
      ok: false,
      reason: "Everyone has gear already",
    });

    expect(act(s, { type: "letGo", porter: 999 })).toEqual({
      ok: false,
      reason: "No such porter",
    });
    expect(act(s, { type: "assign", porter: 999, lodge: 0 })).toEqual({
      ok: false,
      reason: "No such porter",
    });
    expect(act(s, { type: "assign", porter: p.id, lodge: 9 })).toEqual({
      ok: false,
      reason: "No such lodge",
    });
    s.porters[0].phase = "up";
    expect(act(s, { type: "letGo", porter: p.id }).ok).toBe(false);
    expect(act(s, { type: "assign", porter: p.id, lodge: null }).ok).toBe(false);
    s.porters[0].phase = "idle";
    s = must(s, { type: "assign", porter: p.id, lodge: null });
    expect(s.porters[0].lodge).toBeNull();
    expect(act(s, { type: "wage", wage: 999 })).toEqual({ ok: false, reason: "Unknown wage" });

    // Save validation guards.
    expect(isGameState(null)).toBe(false);
    expect(isGameState("save")).toBe(false);
    expect(isGameState({ ...s, lodges: [] })).toBe(false);
    expect(isGameState({ ...s, porters: "bad" })).toBe(false);
    expect(isGameState({ ...s, cash: "100" })).toBe(false);

    // Goal predicates.
    const rich = newGame(22);
    rich.policy.gear = true;
    rich.morale = 75;
    rich.lodges[0].rating = 4.5;
    rich.day = DAYS_PER_YEAR;
    rich.stats.income = 500_000;
    rich.stats.guests = 2000;
    for (let stop = 1; stop < STOPS.length; stop++) rich.lodges.push(newLodge(stop));
    expect(GOALS.find((g) => g.id === "fair-boss")!.done(rich)).toBe(true);
    expect(GOALS.find((g) => g.id === "five-star")!.done(rich)).toBe(true);
    expect(GOALS.find((g) => g.id === "full-year")!.done(rich)).toBe(true);
    expect(GOALS.find((g) => g.id === "yak")!.done(rich)).toBe(true);
    expect(GOALS.find((g) => g.id === "glacier")!.done(rich)).toBe(true);
    expect(GOALS.find((g) => g.id === "half-million")!.done(rich)).toBe(true);
    expect(GOALS.find((g) => g.id === "legend")!.done(rich)).toBe(true);
  });
});

describe("a simple player over two years", () => {
  it("can grow a chain of lodges without breaking", () => {
    let s = newGame(2024);
    const tryAct = (a: Action) => {
      const r = act(s, a);
      if (r.ok) s = r.state;
      return r.ok;
    };
    for (let d = 0; d < 160; d++) {
      // Keep a buffer, then grow: rooms, then a lodge, then upgrades, porters, gear.
      const buffer = 15_000;
      for (const [i, l] of s.lodges.entries()) {
        if (
          s.cash > buffer + (upgradeCost(l, "rooms") ?? Infinity) &&
          (l.last?.turnedAway ?? 0) > 0
        )
          tryAct({ type: "upgrade", lodge: i, kind: "rooms" });
        for (const kind of ["kitchen", "shower", "comfort"] as const) {
          const c = upgradeCost(l, kind);
          if (c !== null && s.cash > buffer * 2 + c) tryAct({ type: "upgrade", lodge: i, kind });
        }
      }
      const lodgeCost =
        s.lodges.length < STOPS.length ? STOPS[s.lodges.length].lodgeCost : Infinity;
      if (s.cash > buffer + lodgeCost) tryAct({ type: "buildLodge" });
      if (!s.policy.gear && s.lodges.length >= 3) tryAct({ type: "gear" });
      // One porter per lodge at least, more for high lodges.
      const wanted = s.lodges.reduce((n, l) => n + 1 + Math.floor(l.stop / 2), 0);
      if (s.porters.length < wanted && s.cash > buffer) tryAct({ type: "hire" });
      s.porters.forEach((p, i) => {
        if (p.phase !== "up") {
          const target = i % s.lodges.length;
          if (p.lodge !== target) tryAct({ type: "assign", porter: p.id, lodge: target });
        }
      });
      s = advanceDay(s);
      expect(Number.isFinite(s.cash)).toBe(true);
      for (const l of s.lodges) {
        expect(l.food).toBeGreaterThanOrEqual(0);
        expect(l.fuel).toBeGreaterThanOrEqual(0);
        expect(l.rating).toBeGreaterThanOrEqual(0);
        expect(l.rating).toBeLessThanOrEqual(5);
      }
    }
    // A sensible player should have grown.
    expect(s.lodges.length).toBeGreaterThanOrEqual(3);
    expect(s.stats.guests).toBeGreaterThan(500);
    expect(s.goals.length).toBeGreaterThanOrEqual(5);
    console.log(
      `after 2 years: cash ${s.cash}, lodges ${s.lodges.length}, porters ${s.porters.length}, guests ${s.stats.guests}, morale ${Math.round(s.morale)}, goals ${s.goals.join(",")}`,
    );
  });
});
