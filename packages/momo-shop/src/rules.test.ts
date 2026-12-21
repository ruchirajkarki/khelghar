import { describe, expect, it } from "vitest";
import { getLevel, LEVELS } from "./levels";
import { cleanName, isLevelId, NAME_MAX } from "./protocol";
import {
  type Action,
  act,
  addPlayer,
  burnMs,
  cookOf,
  createGame,
  dishFor,
  isAction,
  matches,
  orderName,
  playerSpot,
  readyMs,
  removePlayer,
  results,
  starsFor,
  step,
  TUNING,
} from "./rules";
import type { Filling, GameState, StationId, Style, Tray } from "./types";

const solo = (level = 1, seed = 7) =>
  createGame({ level, players: [{ seat: 0, name: "Subash" }], seed });

/** Run the clock in small steps, like the game loop does. */
function run(s: GameState, ms: number, tick = 50) {
  for (let t = 0; t < ms; t += tick) s = step(s, tick);
  return s;
}

const open = (s: GameState) => run(s, TUNING.countdownMs + 50);
const me = (s: GameState, seat = 0) => s.players.find((p) => p.seat === seat)!;

function doing(s: GameState, a: Action, seat = 0) {
  s = act(s, seat, a);
  // Finish any walk or short job it started.
  while (me(s, seat).walk || me(s, seat).busy) s = step(s, 50);
  return s;
}

function foldTray(s: GameState, filling: Filling, seat = 0) {
  s = doing(s, { type: "go", station: "fold" }, seat);
  s = act(s, seat, { type: "filling", filling });
  for (let i = 0; i < TUNING.foldTaps; i++) {
    s = act(s, seat, { type: "use" });
    s = step(s, TUNING.foldTapGap + 10);
  }
  return s;
}

describe("a tray from fold to serve", () => {
  it("starts with a countdown, then opens the doors", () => {
    let s = solo();
    expect(s.phase).toBe("countdown");
    s = open(s);
    expect(s.phase).toBe("playing");
    expect(s.events.some((e) => e.kind === "start")).toBe(true);
  });

  it("folds, steams, adds achar and serves a steamed order", () => {
    let s = open(solo());
    s = run(s, 2_100); // first customer
    expect(s.orders.length).toBe(1);
    const order = s.orders[0];
    expect(order.style).toBe("steamed");

    s = foldTray(s, order.filling);
    expect(me(s).hand).toMatchObject({ filling: order.filling, cook: "raw", achar: false });

    s = doing(s, { type: "go", station: "steamer" });
    s = doing(s, { type: "use" });
    expect(me(s).hand).toBeNull();
    expect(s.steamer[0].tray).not.toBeNull();

    s = doing(s, { type: "use" });
    expect(me(s).hand).toBeNull(); // not ready yet
    expect(s.events.at(-1)).toMatchObject({ kind: "nope", text: "Not ready yet." });

    s = run(s, readyMs("steamer"));
    s = doing(s, { type: "use" });
    expect(me(s).hand?.cook).toBe("steamed");

    s = doing(s, { type: "go", station: "achar" });
    s = doing(s, { type: "use" });
    expect(me(s).hand?.achar).toBe(true);

    s = doing(s, { type: "go", station: "serve" });
    s = doing(s, { type: "use" });
    expect(me(s).hand).toBeNull();
    expect(s.orders.find((o) => o.id === order.id)).toBeUndefined();
    expect(s.stats.served).toBe(1);
    expect(s.stats.coins).toBe(TUNING.price.steamed + TUNING.tipHappy);
  });

  it("a fold needs separate taps, not one held key", () => {
    let s = open(solo());
    s = doing(s, { type: "go", station: "fold" });
    for (let i = 0; i < 20; i++) s = act(s, 0, { type: "use" });
    expect(s.fold.taps).toBe(1);
  });

  it("walking takes time and you can't act on the way", () => {
    let s = open(solo());
    s = act(s, 0, { type: "go", station: "serve" });
    expect(me(s).walk).not.toBeNull();
    s = act(s, 0, { type: "use" });
    expect(s.fold.taps).toBe(0);
    s = run(s, TUNING.walkPerStep * 3 + 50);
    expect(me(s).at).toBe("serve");
  });

  it("rejects trays nobody ordered and asks for achar first", () => {
    let s = open(solo(1, 3));
    s = run(s, 2_100);
    const want = s.orders[0].filling;
    const other: Filling = want === "buff" ? "veg" : "buff";
    s = foldTray(s, other);
    s = doing(s, { type: "go", station: "steamer" });
    s = doing(s, { type: "use" });
    s = run(s, readyMs("steamer"));
    s = doing(s, { type: "use" });
    s = doing(s, { type: "go", station: "serve" });
    s = doing(s, { type: "use" });
    expect(s.events.at(-1)?.text).toBe("Add achar before serving.");
    s = doing(s, { type: "go", station: "achar" });
    s = doing(s, { type: "use" });
    s = doing(s, { type: "go", station: "serve" });
    s = doing(s, { type: "use" });
    expect(s.events.at(-1)).toMatchObject({ kind: "wrong" });
    expect(me(s).hand).not.toBeNull();
    s = doing(s, { type: "go", station: "bin" });
    s = doing(s, { type: "use" });
    expect(me(s).hand).toBeNull();
    expect(s.stats.wasted).toBe(1);
    expect(s.stats.coins).toBe(TUNING.wasteCoins);
  });
});

describe("cooking", () => {
  it("momo left too long are ruined", () => {
    let s = open(solo());
    s = foldTray(s, "buff");
    s = doing(s, { type: "go", station: "steamer" });
    s = doing(s, { type: "use" });
    s = run(s, burnMs("steamer") + 100);
    expect(s.events.some((e) => e.kind === "burnt")).toBe(true);
    s = doing(s, { type: "use" });
    expect(me(s).hand?.cook).toBe("burnt");
    s = doing(s, { type: "go", station: "achar" });
    s = doing(s, { type: "use" });
    expect(me(s).hand?.achar).toBe(false);
  });

  it("the steamer fills up", () => {
    let s = open(solo());
    const slots = getLevel(1).steamerSlots;
    for (let i = 0; i <= slots; i++) {
      s = foldTray(s, "veg");
      s = doing(s, { type: "go", station: "steamer" });
      s = doing(s, { type: "use" });
    }
    expect(s.events.at(-1)?.text).toBe("The steamer is full.");
    expect(me(s).hand).not.toBeNull();
  });

  it("fries in the fryer on Thamel", () => {
    let s = open(solo(2));
    s = foldTray(s, "chicken");
    s = doing(s, { type: "go", station: "fryer" });
    s = doing(s, { type: "use" });
    s = run(s, readyMs("fryer"));
    s = doing(s, { type: "use" });
    expect(me(s).hand?.cook).toBe("fried");
  });

  it("Asan has no fryer: you can't walk to one", () => {
    let s = open(solo(1));
    s = doing(s, { type: "go", station: "fryer" });
    expect(me(s).at).toBe("fold");
  });

  it("jhol goes on steamed momo and the pot needs refilling", () => {
    let s = open(solo(3));
    s.schedule = []; // no load shedding in the middle of this one
    for (let i = 0; i <= TUNING.potServings; i++) {
      s = foldTray(s, "buff");
      s = doing(s, { type: "go", station: "steamer" });
      s = doing(s, { type: "use" });
      s = run(s, readyMs("steamer"));
      s = doing(s, { type: "use" });
      s = doing(s, { type: "go", station: "jhol" });
      s = doing(s, { type: "use" });
      if (i < TUNING.potServings) {
        expect(me(s).hand?.jhol).toBe(true);
        s = doing(s, { type: "go", station: "bin" });
        s = doing(s, { type: "use" });
      }
    }
    expect(s.pot.servings).toBe(0);
    expect(me(s).hand?.jhol).toBe(false);
    s = doing(s, { type: "pass" });
    s = doing(s, { type: "use" }); // refill with empty hands
    expect(s.pot.servings).toBe(TUNING.potServings);
  });

  it("matches orders by filling, cooking, achar and jhol", () => {
    const tray: Tray = { id: 1, filling: "buff", cook: "steamed", achar: true, jhol: true };
    const order = (style: Style) => ({
      id: 2,
      filling: "buff" as Filling,
      style,
      patienceMs: 1,
      leftMs: 1,
      vip: false,
      rush: false,
      face: 0,
    });
    expect(matches(tray, order("jhol"))).toBe(true);
    expect(matches(tray, order("steamed"))).toBe(false);
    expect(matches({ ...tray, jhol: false }, order("steamed"))).toBe(true);
    expect(matches({ ...tray, jhol: false, achar: false }, order("steamed"))).toBe(false);
    expect(matches({ ...tray, jhol: false, cook: "fried" }, order("fried"))).toBe(true);
  });
});

describe("pass shelf", () => {
  it("passes a tray from one cook to another", () => {
    let s = open(
      createGame({
        level: 1,
        players: [
          { seat: 0, name: "A" },
          { seat: 1, name: "B" },
        ],
        seed: 1,
      }),
    );
    s = foldTray(s, "veg", 0);
    s = doing(s, { type: "pass" }, 0);
    expect(me(s, 0).hand).toBeNull();
    expect(s.pass.filter(Boolean).length).toBe(1);
    s = doing(s, { type: "pass" }, 1);
    expect(me(s, 1).hand?.filling).toBe("veg");
  });

  it("a cook who leaves drops their tray on the shelf", () => {
    let s = open(
      createGame({
        level: 1,
        players: [
          { seat: 0, name: "A" },
          { seat: 2, name: "C" },
        ],
        seed: 1,
      }),
    );
    s = foldTray(s, "buff", 2);
    s = removePlayer(s, 2);
    expect(s.players.length).toBe(1);
    expect(s.pass[0]?.filling).toBe("buff");
    s = addPlayer(s, 3, "D");
    expect(s.players.map((p) => p.seat)).toEqual([0, 3]);
  });
});

describe("surprises and customers", () => {
  it("customers leave when they wait too long", () => {
    let s = open(solo());
    s = run(s, 2_100);
    const first = s.orders[0];
    s = run(s, first.patienceMs);
    expect(s.orders.find((o) => o.id === first.id)).toBeUndefined();
    expect(s.stats.walkouts).toBeGreaterThan(0);
    expect(s.events.some((e) => e.kind === "walkout")).toBe(true);
  });

  it("load shedding stops the steamer for a while", () => {
    let s = open(solo());
    s = foldTray(s, "buff");
    s = doing(s, { type: "go", station: "steamer" });
    s = doing(s, { type: "use" });
    s.schedule.unshift({ at: s.t, kind: "power" });
    s = step(s, 50);
    expect(s.powerOffMs).toBeGreaterThan(0);
    const before = s.steamer[0].ms;
    s = run(s, 5_000);
    expect(s.steamer[0].ms).toBe(before);
    s = run(s, TUNING.powerMs);
    expect(s.powerOffMs).toBe(0);
    expect(s.steamer[0].ms).toBeGreaterThan(before);
  });

  it("the dog takes a tray from the shelf unless someone shoos it", () => {
    let s = open(solo());
    s = foldTray(s, "veg");
    s = doing(s, { type: "pass" });
    s.schedule.unshift({ at: s.t, kind: "dog" });
    s = step(s, 50);
    expect(s.dog?.phase).toBe("coming");
    s = run(s, TUNING.dogWarnMs + 100);
    expect(s.pass.every((t) => t === null)).toBe(true);
    expect(s.stats.wasted).toBe(1);

    s = run(s, 2_000);
    s.schedule.unshift({ at: s.t, kind: "dog" });
    s = step(s, 50);
    s = act(s, 0, { type: "shoo" });
    expect(s.dog?.phase).toBe("leaving");
    expect(s.stats.wasted).toBe(1);
  });

  it("the bus brings a rush of customers on Thamel", () => {
    let s = open(solo(2));
    s.schedule = [{ at: s.t, kind: "bus" }];
    s = run(s, 50);
    s = run(s, TUNING.rushGap * getLevel(2).rushSize);
    expect(s.orders.filter((o) => o.rush).length + s.stats.walkouts).toBe(getLevel(2).rushSize);
  });

  it("a regular waits less and tips more", () => {
    let s = open(solo());
    s.schedule = [{ at: s.t, kind: "vip" }];
    s = step(s, 50);
    const vip = s.orders.find((o) => o.vip)!;
    expect(vip.patienceMs).toBe(getLevel(1).patience * 1000 * TUNING.vipPatience);
  });

  it("ends at closing time with a star rating", () => {
    let s = open(
      createGame({ level: 1, players: [{ seat: 0, name: "A" }], seed: 1, roundMs: 20_000 }),
    );
    s = run(s, 20_100);
    expect(s.phase).toBe("done");
    expect(results(s).stars).toBe(0);
    expect(starsFor(80, 100)).toBe(4);
    expect(starsFor(100, 100)).toBe(5);
    expect(starsFor(-30, 100)).toBe(0);
  });

  it("the same seed makes the same day", () => {
    const a = run(open(solo(3, 42)), 60_000);
    const b = run(open(solo(3, 42)), 60_000);
    expect(a.orders).toEqual(b.orders);
    expect(a.stats).toEqual(b.stats);
  });

  it("never changes the state it was given", () => {
    const s = open(solo());
    const copy = structuredClone(s);
    step(s, 500);
    act(s, 0, { type: "go", station: "serve" });
    expect(s).toEqual(copy);
  });

  it("only accepts well-formed actions from the network", () => {
    expect(isAction({ type: "go", station: "steamer" })).toBe(true);
    expect(isAction({ type: "go", station: "roof" })).toBe(false);
    expect(isAction({ type: "move", dir: 2 })).toBe(false);
    expect(isAction({ type: "pass", slot: 1.5 })).toBe(false);
    expect(isAction({ type: "filling", filling: "pork" })).toBe(false);
    expect(isAction(null)).toBe(false);
  });

  it("validates protocol helpers, cook boundaries, station guards, tips, dog fallback and playerSpot", () => {
    expect(cleanName(null)).toBe("");
    expect(cleanName("  Bishal   Dai ")).toBe("Bishal Dai");
    expect(cleanName("m".repeat(NAME_MAX + 5))).toHaveLength(NAME_MAX);
    expect(isLevelId(1)).toBe(true);
    expect(isLevelId(2)).toBe(true);
    expect(isLevelId(3)).toBe(true);
    expect(isLevelId(0)).toBe(false);
    expect(isLevelId(4)).toBe(false);
    expect(isLevelId("1")).toBe(false);

    expect(cookOf("steamer", readyMs("steamer") - 1)).toBe("raw");
    expect(cookOf("steamer", readyMs("steamer"))).toBe("steamed");
    expect(cookOf("steamer", burnMs("steamer") - 1)).toBe("steamed");
    expect(cookOf("steamer", burnMs("steamer"))).toBe("burnt");
    expect(cookOf("fryer", readyMs("fryer"))).toBe("fried");
    expect(cookOf("fryer", burnMs("fryer"))).toBe("burnt");

    expect(orderName({ filling: "buff", style: "jhol" })).toContain("Jhol");
    expect(orderName({ filling: "veg", style: "fried" })).toContain("Fried");
    expect(
      dishFor({
        id: 9,
        filling: "chicken",
        style: "jhol",
        patienceMs: 1000,
        leftMs: 1000,
        vip: false,
        rush: false,
        face: 0,
      }),
    ).toEqual({ id: 9, filling: "chicken", cook: "steamed", achar: true, jhol: true });

    expect(starsFor(50, 0)).toBe(0);
    expect(starsFor(50, -10)).toBe(0);

    // Countdown movement & filling restrictions + playerSpot interpolation.
    let pre = solo(1);
    pre = act(pre, 0, { type: "filling", filling: "chicken" }); // Asan has no chicken
    expect(pre.fold.filling).toBe("buff");
    pre = act(pre, 0, { type: "move", dir: -1 }); // already at leftmost station
    expect(me(pre).walk).toBeNull();
    pre = act(pre, 0, { type: "move", dir: 1 });
    expect(me(pre).walk?.to).toBe("steamer");
    expect(playerSpot(pre, me(pre))).toBe(0);
    expect(step(pre, 0)).toBe(pre);
    expect(act(pre, 99, { type: "use" })).toBe(pre);
    let walking = act(open(solo(1)), 0, { type: "move", dir: 1 });
    walking = step(walking, TUNING.walkPerStep / 2);
    expect(playerSpot(walking, me(walking))).toBeCloseTo(0.5, 2);

    // addPlayer / removePlayer guards.
    const lobby = createGame({
      level: 1,
      players: [0, 1, 2, 3].map((seat) => ({ seat, name: `P${seat}` })),
      seed: 1,
    });
    expect(addPlayer(lobby, 0, "Dup")).toBe(lobby);
    expect(addPlayer(lobby, 4, "Overflow")).toBe(lobby);
    expect(removePlayer(lobby, 99)).toBe(lobby);

    // Station nope guards & pass slot checks on Wedding shop (level 3).
    let s = open(solo(3));
    s.schedule = [];
    // Empty steamer, jhol full, achar empty, serve empty, bin empty, pass empty.
    s = doing(s, { type: "go", station: "steamer" });
    s = act(s, 0, { type: "use" });
    expect(s.events.at(-1)?.text).toBe("Nothing in the steamer.");
    s = doing(s, { type: "go", station: "jhol" });
    s = act(s, 0, { type: "use" });
    expect(s.events.at(-1)?.text).toBe("The jhol pot is full.");
    s = doing(s, { type: "go", station: "achar" });
    s = act(s, 0, { type: "use" });
    expect(s.events.at(-1)?.text).toBe("Bring a cooked tray here for achar.");
    s = doing(s, { type: "go", station: "serve" });
    s = act(s, 0, { type: "use" });
    expect(s.events.at(-1)?.text).toBe("Bring a finished tray to serve.");
    s = doing(s, { type: "go", station: "bin" });
    s = act(s, 0, { type: "use" });
    expect(s.events.at(-1)?.text).toBe("Nothing to throw away.");
    s = act(s, 0, { type: "pass", slot: 0 });
    expect(s.events.at(-1)?.text).toBe("Nothing there to pick up.");

    // Dog with nothing anywhere leaves empty-handed; dog with tray in steamer steals from steamer.
    s.schedule = [{ at: s.t, kind: "dog" }];
    s = step(s, 50);
    s = run(s, TUNING.dogWarnMs + 100);
    if (s.dog?.phase !== "leaving") throw new Error("dog should be leaving");
    expect(s.dog.withTray).toBe(false);
    expect(s.stats.wasted).toBe(0);
    s = run(s, 1_600); // dog gone

    s = foldTray(s, "buff");
    // Folding while holding a tray is refused.
    s = act(s, 0, { type: "use" });
    expect(s.events.at(-1)?.text).toContain("hands are full");
    // Raw tray refused at achar and jhol.
    s = doing(s, { type: "go", station: "achar" });
    s = act(s, 0, { type: "use" });
    expect(s.events.at(-1)?.text).toBe("Cook it first.");
    s = doing(s, { type: "go", station: "jhol" });
    s = act(s, 0, { type: "use" });
    expect(s.events.at(-1)?.text).toBe("Jhol goes on steamed momo.");

    // Put in steamer, cook, then test double-cook / double-achar / double-jhol / occupied pass slot.
    s = doing(s, { type: "go", station: "steamer" });
    s = doing(s, { type: "use" });
    s = run(s, readyMs("steamer"));
    s = doing(s, { type: "use" });
    s = act(s, 0, { type: "use" });
    expect(s.events.at(-1)?.text).toBe("That tray is already cooked.");
    s = doing(s, { type: "go", station: "jhol" });
    s = doing(s, { type: "use" });
    s = act(s, 0, { type: "use" });
    expect(s.events.at(-1)?.text).toBe("It already has jhol.");
    s = doing(s, { type: "go", station: "achar" });
    s = doing(s, { type: "use" });
    s = act(s, 0, { type: "use" });
    expect(s.events.at(-1)?.text).toBe("It already has achar.");

    // Pass slot bounds and occupied slot check.
    s = act(s, 0, { type: "pass", slot: 9 }); // out of range ignored
    expect(me(s).hand).not.toBeNull();
    s = act(s, 0, { type: "pass", slot: 1 });
    expect(me(s).hand).toBeNull();
    s = foldTray(s, "buff");
    s = act(s, 0, { type: "pass", slot: 1 });
    expect(s.events.at(-1)?.text).toBe("That spot is taken.");

    // Medium tip (0.2 < share <= 0.5) and zero tip (share <= 0.2) + VIP multiplier.
    s = act(s, 0, { type: "pass", slot: 0 }); // clear hand
    s = act(s, 0, { type: "pass", slot: 1 }); // pick up finished buff jhol tray
    s.orders = [
      {
        id: 500,
        filling: "buff",
        style: "jhol",
        patienceMs: 10_000,
        leftMs: 3_500,
        vip: true,
        rush: false,
        face: 0,
      },
    ];
    const coinsBefore = s.stats.coins;
    s = doing(s, { type: "go", station: "serve" });
    s = doing(s, { type: "use" });
    expect(s.stats.coins - coinsBefore).toBe(TUNING.price.jhol + TUNING.tipOk * TUNING.vipTipTimes);
  });
});

// ---- a simple cook that plays a whole round, to check the levels are fair ----

function botTurn(s: GameState): Action | null {
  const p = me(s);
  if (p.walk || p.busy) return null;
  const level = getLevel(s.level);
  const go = (station: StationId): Action =>
    p.at === station ? { type: "use" } : { type: "go", station };
  if (s.dog?.phase === "coming") return { type: "shoo" };

  // Which orders don't have a tray on the way yet?
  const pipeline: { filling: Filling; fried: boolean; tray: Tray | null }[] = [];
  s.steamer.forEach(
    (x) => x.tray && pipeline.push({ filling: x.tray.filling, fried: false, tray: x.tray }),
  );
  s.fryer.forEach(
    (x) => x.tray && pipeline.push({ filling: x.tray.filling, fried: true, tray: x.tray }),
  );
  if (p.hand && p.hand.cook !== "burnt")
    pipeline.push({ filling: p.hand.filling, fried: p.hand.cook === "fried", tray: p.hand });
  const open = s.orders.filter((o) => {
    const i = pipeline.findIndex(
      (x) => x.filling === o.filling && x.fried === (o.style === "fried"),
    );
    if (i < 0) return true;
    pipeline.splice(i, 1);
    return false;
  });

  if (p.hand) {
    const h = p.hand;
    if (h.cook === "burnt") return go("bin");
    if (h.cook === "raw") {
      const wantsFried =
        open.some((o) => o.filling === h.filling && o.style === "fried") ||
        s.orders.some(
          (o) => o.filling === h.filling && o.style === "fried" && !s.steamer.some(() => false),
        );
      const fryFree = s.fryer.some((x) => !x.tray);
      if (wantsFried && fryFree && level.stations.includes("fryer")) return go("fryer");
      if (s.steamer.some((x) => !x.tray)) return go("steamer");
      return go("bin");
    }
    const target = s.orders.find(
      (o) =>
        o.filling === h.filling &&
        (o.style === "fried") === (h.cook === "fried") &&
        (o.style !== "jhol" || h.cook === "steamed"),
    );
    if (!target) return go("bin");
    if (target.style === "jhol" && !h.jhol) {
      if (s.pot.servings > 0) return go("jhol");
      const free = s.pass.indexOf(null);
      return free >= 0 ? { type: "pass", slot: free } : go("bin");
    }
    if (!h.achar) return go("achar");
    return go("serve");
  }

  // Empty hands: pick up from the shelf, take what's ready, refill, or fold.
  if (s.pass.some(Boolean) && s.pot.servings > 0) return { type: "pass" };
  for (const kind of ["fryer", "steamer"] as const) {
    if (s[kind].some((x) => x.tray && x.ms >= readyMs(kind))) return go(kind);
  }
  if (level.stations.includes("jhol") && s.pot.servings < 2) return go("jhol");
  const need = open[0];
  if (need) {
    const cooker = need.style === "fried" ? s.fryer : s.steamer;
    if (!cooker.some((x) => !x.tray)) return null;
    if (s.fold.filling !== need.filling) return { type: "filling", filling: need.filling };
    if (s.t - p.lastFoldAt < TUNING.foldTapGap) return null;
    return go("fold");
  }
  return null;
}

/** reaction: how long the cook takes between moves, in ms. */
function playRound(level: number, seed: number, reaction = 250) {
  let s = open(solo(level, seed));
  let wait = 0;
  while (s.phase !== "done") {
    s = step(s, 50);
    // A person needs a moment between moves.
    wait -= 50;
    if (wait > 0) continue;
    const a = botTurn(s);
    if (a) {
      s = act(s, 0, a);
      wait = a.type === "use" && me(s).at === "fold" ? Math.min(reaction, 250) : reaction;
    }
  }
  return results(s);
}

describe("the levels are fair for one cook", () => {
  for (const level of LEVELS) {
    it(`${level.name}: a steady cook gets 3 stars or more`, () => {
      const r = [11, 12, 13].map((seed) => playRound(level.id, seed));
      for (const x of r) expect(x.stars).toBeGreaterThanOrEqual(3);
    });
  }

  it("the wedding is hard for a slower cook (a person needs about 3/4 s a move)", () => {
    const r = [11, 12, 13].map((seed) => playRound(3, seed, 750));
    for (const x of r) {
      expect(x.stars).toBeGreaterThanOrEqual(2);
      expect(x.stars).toBeLessThan(5);
    }
  });
});
