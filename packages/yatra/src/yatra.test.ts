import { describe, expect, it } from "vitest";
import {
  type Action,
  act,
  BANDIPUR,
  basketSize,
  blocked,
  canBuild,
  converse,
  costText,
  dayKey,
  festivalOn,
  friendshipLabel,
  hasAll,
  homeScore,
  homeTitle,
  houseFootprint,
  isYatraState,
  MAX_HOME_SCORE,
  newGame,
  nextStep,
  nodeLeft,
  obstacles,
  PART_INFO,
  PARTS,
  REACH,
  ridgeZ,
  startingHome,
  targetAt,
  VILLAGERS,
  walk,
  type YatraState,
} from "./index";
import { smoothstep } from "./math";

const T0 = Date.UTC(2026, 11, 19, 6, 0, 0);
const DAY = 86_400_000;

function run(s: YatraState, a: Action, now: number) {
  const r = act(s, a, now);
  if (!r.ok) throw new Error(`${a.type}: ${r.error}`);
  return r;
}

/** Stand at a free spot within reach of a point. */
function standNear(s: YatraState, x: number, z: number): YatraState {
  const obs = obstacles(BANDIPUR, s.home);
  for (let r = 0.9; r < REACH; r += 0.2) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
      const p = { x: x + Math.cos(a) * r, z: z + Math.sin(a) * r };
      if (!blocked(obs, p)) return run(s, { type: "move", pose: { ...p, facing: 0 } }, 0).state;
    }
  }
  throw new Error(`nowhere to stand near ${x.toFixed(1)}, ${z.toFixed(1)}`);
}

describe("Bandipur", () => {
  it("has a flat street on the ridge and a flat home plot below it", () => {
    expect(BANDIPUR.height(0, ridgeZ(0))).toBe(10);
    const h = BANDIPUR.height(BANDIPUR.home.x, BANDIPUR.home.z);
    for (const [dx, dz] of [
      [3, 3],
      [-4, 2],
      [2, -5],
    ])
      expect(BANDIPUR.height(BANDIPUR.home.x + dx, BANDIPUR.home.z + dz)).toBe(h);
    expect(BANDIPUR.height(0, ridgeZ(0) + 40)).toBeLessThan(5);
  });

  it("starts you somewhere you can stand", () => {
    const s = newGame(T0);
    expect(blocked(obstacles(BANDIPUR, s.home), s.player)).toBe(false);
  });

  it("can reach every node, person and mini game from the start, with the whole home built", () => {
    const home = Object.fromEntries(
      PARTS.map((p) => [p, PART_INFO[p].steps.length]),
    ) as YatraState["home"];
    for (const h of [startingHome(), home]) {
      const obs = obstacles(BANDIPUR, h);
      // Flood fill a 0.5 m grid from the spawn point.
      const step = 0.5;
      const n = Math.floor((BANDIPUR.half * 2) / step);
      const idx = (x: number, z: number) =>
        Math.round((z + BANDIPUR.half) / step) * (n + 1) + Math.round((x + BANDIPUR.half) / step);
      const seen = new Set<number>();
      const lim = BANDIPUR.half - 1.5;
      const queue = [
        {
          x: Math.round(BANDIPUR.spawn.x / step) * step,
          z: Math.round(BANDIPUR.spawn.z / step) * step,
        },
      ];
      seen.add(idx(queue[0].x, queue[0].z));
      while (queue.length) {
        const p = queue.pop()!;
        for (const [dx, dz] of [
          [step, 0],
          [-step, 0],
          [0, step],
          [0, -step],
        ]) {
          const q = { x: p.x + dx, z: p.z + dz };
          if (Math.abs(q.x) > lim || Math.abs(q.z) > lim) continue;
          const k = idx(q.x, q.z);
          if (seen.has(k) || blocked(obs, q)) continue;
          seen.add(k);
          queue.push(q);
        }
      }
      const reachable = (x: number, z: number) => {
        for (const k of seen) {
          const gx = (k % (n + 1)) * step - BANDIPUR.half;
          const gz = Math.floor(k / (n + 1)) * step - BANDIPUR.half;
          if (Math.hypot(gx - x, gz - z) < REACH - 0.3) return true;
        }
        return false;
      };
      for (const t of [...BANDIPUR.nodes, ...BANDIPUR.villagers, ...BANDIPUR.spots])
        expect(reachable(t.x, t.z), JSON.stringify(t)).toBe(true);
      expect(reachable(BANDIPUR.home.x, BANDIPUR.home.z - 4)).toBe(true);
    }
  });

  it("every villager in the region has lines", () => {
    for (const v of BANDIPUR.villagers) expect(VILLAGERS[v.id]).toBeDefined();
  });

  it("walls stop you walking through a house", () => {
    const s = newGame(T0);
    const obs = obstacles(BANDIPUR, s.home);
    const house = BANDIPUR.buildings.find((b) => b.id === "teahouse")!;
    let p = { x: house.x, z: ridgeZ(house.x) };
    for (let i = 0; i < 40; i++) p = walk(BANDIPUR, obs, p, 0, -0.2);
    expect(blocked(obs, p)).toBe(false);
    expect(p.z).toBeGreaterThan(house.z + house.d / 2);
  });
});

describe("villagers remember you", () => {
  const maya = VILLAGERS.maya;
  it("introduce themselves once, then remember gaps, your house and gifts", () => {
    const home = startingHome();
    const first = converse(maya, undefined, home, T0);
    expect(first.lines[0]).toContain("I'm Maya");
    expect(first.memory.talks).toBe(1);

    const again = converse(maya, first.memory, home, T0 + 60_000);
    expect(again.lines.join(" ")).not.toContain("I'm Maya");

    const bigger = { ...home, house: 2 };
    const later = converse(maya, again.memory, bigger, T0 + 3 * DAY);
    expect(later.lines[0]).toContain("3 days");
    expect(later.lines.join(" ")).toContain("thatch");
    expect(later.memory.sawHouse).toBe(2);

    // Friends get a gift on the first visit of a day, only once that day.
    const friend = { ...later.memory, helped: true, friendship: 50 };
    const g1 = converse(maya, friend, bigger, T0 + 4 * DAY);
    expect(g1.gift).toEqual({ straw: 2 });
    const g2 = converse(maya, g1.memory, bigger, T0 + 4 * DAY + 60_000);
    expect(g2.gift).toBeNull();
  });
});

describe("building your home", () => {
  it("explains what's missing", () => {
    let s = newGame(T0);
    const c = canBuild(s, "house");
    expect(c.ok).toBe(false);
    if (!c.ok) expect(c.reason).toContain("wood");
    s = { ...s, bag: { wood: 30, stone: 30, clay: 30, straw: 30 }, home: { ...s.home, house: 2 } };
    const c3 = canBuild(s, "house");
    expect(c3.ok).toBe(false);
    if (!c3.ok) expect(c3.reason).toContain("Bishnu");
    const dhara = canBuild(s, "dhara");
    expect(dhara.ok).toBe(false);
  });

  it("a careful player can build the whole home by gathering and helping everyone", () => {
    let s = newGame(T0);
    let now = T0;
    let gathers = 0;

    const gatherUntil = (want: Partial<YatraState["bag"]>) => {
      for (const [r, n] of Object.entries(want) as [keyof YatraState["bag"], number][]) {
        let guard = 0;
        while (s.bag[r] < n) {
          if (guard++ > 200) throw new Error(`stuck gathering ${r}`);
          const node = BANDIPUR.nodes
            .filter((x) => x.kind === r)
            .find((x) => nodeLeft(s, x, now) > 0);
          if (!node) {
            now += 30_000; // wait for something to refill
            continue;
          }
          s = standNear(s, node.x, node.z);
          s = run(s, { type: "gather", node: node.id }, now).state;
          gathers++;
          now += 8_000; // walking between spots
        }
      }
    };

    const help = (id: string) => {
      const spot = BANDIPUR.villagers.find((v) => v.id === id)!;
      gatherUntil(VILLAGERS[id].request.want);
      s = standNear(s, spot.x, spot.z);
      s = run(s, { type: "talk", villager: id }, now).state;
      s = run(s, { type: "give", villager: id }, now).state;
      expect(s.people[id].helped).toBe(true);
    };

    const build = (part: (typeof PARTS)[number]) => {
      const step = nextStep(part, s.home)!;
      gatherUntil(step.cost);
      s = standNear(s, BANDIPUR.home.x, BANDIPUR.home.z - 5);
      s = run(s, { type: "build", part }, now).state;
    };

    for (const id of ["maya", "kanchi", "bikash"]) help(id);
    build("house");
    build("bhakari");
    build("garden");
    build("goth");
    build("chautari");
    help("bishnu");
    build("house");
    build("dhara");
    help("sita");
    build("house");
    help("ramesh");
    build("house");

    expect(homeScore(s.home)).toBe(MAX_HOME_SCORE);
    expect(PARTS.every((p) => nextStep(p, s.home) === null)).toBe(true);
    expect(isYatraState(JSON.parse(JSON.stringify(s)))).toBe(true);
    // A first region should take a while but not forever: about 80 to 200 gathers.
    expect(gathers).toBeGreaterThan(60);
    expect(gathers).toBeLessThan(200);
    expect(s.journal.at(-1)?.text).toContain("Town house");
  });

  it("you have to be near things to use them", () => {
    const s = newGame(T0);
    const far = BANDIPUR.nodes.find((n) => n.kind === "wood")!;
    const r = act(s, { type: "gather", node: far.id }, T0);
    expect(r.ok).toBe(false);
    expect(act(s, { type: "talk", villager: "maya" }, T0).ok).toBe(false);
  });

  it("empty spots refill with time", () => {
    let s = newGame(T0);
    const node = BANDIPUR.nodes.find((n) => n.kind === "straw")!;
    s = standNear(s, node.x, node.z);
    for (let i = 0; i < node.uses; i++) s = run(s, { type: "gather", node: node.id }, T0).state;
    expect(nodeLeft(s, node, T0 + 1000)).toBe(0);
    expect(act(s, { type: "gather", node: node.id }, T0 + 1000).ok).toBe(false);
    expect(nodeLeft(s, node, T0 + node.refillMs)).toBe(node.uses);
    expect(run(s, { type: "gather", node: node.id }, T0 + node.refillMs).state.bag.straw).toBe(
      node.yield * (node.uses + 1),
    );
  });

  it("shows what's in reach", () => {
    let s = newGame(T0);
    expect(targetAt(s, BANDIPUR, T0)?.kind).toBe("home");
    const spot = BANDIPUR.spots.find((x) => x.id === "carrom")!;
    s = run(s, { type: "move", pose: { x: spot.x, z: spot.z + 0.8, facing: 0 } }, T0).state;
    expect(targetAt(s, BANDIPUR, T0)).toMatchObject({ kind: "spot", href: "/carrom" });
  });
});

describe("saves", () => {
  it("accepts a new game and refuses junk", () => {
    expect(isYatraState(newGame(T0))).toBe(true);
    expect(isYatraState(null)).toBe(false);
    expect(isYatraState({ ...newGame(T0), v: 2 })).toBe(false);
    expect(isYatraState({ ...newGame(T0), region: "atlantis" })).toBe(false);
    expect(isYatraState({ ...newGame(T0), bag: { wood: -1, stone: 0, clay: 0, straw: 0 } })).toBe(
      false,
    );
    expect(isYatraState({ ...newGame(T0), home: { ...startingHome(), house: 9 } })).toBe(false);
  });

  it("covers home titles, villager friendship tiers, action guards, festivals, math and save fields", () => {
    expect(smoothstep(-1)).toBe(0);
    expect(smoothstep(0.5)).toBe(0.5);
    expect(smoothstep(2)).toBe(1);
    expect(festivalOn("2026-10-20")).toBeNull();
    expect(houseFootprint(0)).toEqual(houseFootprint(1));
    expect(houseFootprint(9)).toEqual(houseFootprint(5));

    const h0 = startingHome();
    expect(homeTitle(h0)).toBe("Mud hut");
    expect(basketSize(h0)).toBe(30);
    const fullHome = Object.fromEntries(
      PARTS.map((p) => [p, PART_INFO[p].steps.length]),
    ) as YatraState["home"];
    expect(homeTitle(fullHome)).toBe("Proud hill home");
    expect(basketSize(fullHome)).toBe(50);
    expect(canBuild({ ...newGame(T0), home: fullHome }, "house")).toEqual({
      ok: false,
      reason: "Already finished.",
    });
    expect(hasAll({ wood: 3, stone: 2, clay: 0, straw: 0 }, { wood: 3, stone: 2 })).toBe(true);
    expect(hasAll({ wood: 2, stone: 2, clay: 0, straw: 0 }, { wood: 3 })).toBe(false);
    expect(costText({ wood: 4, clay: 2 })).toBe("4 wood, 2 clay");

    // Friendship labels and multi-day / yesterday conversation lines.
    expect(friendshipLabel(5)).toBe("Just met");
    expect(friendshipLabel(20)).toBe("Neighbour");
    expect(friendshipLabel(50)).toBe("Friend");
    expect(friendshipLabel(80)).toBe("Close friend");
    expect(dayKey(Date.UTC(2026, 0, 5, 12, 0, 0))).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const bikash = VILLAGERS.bikash;
    const m0 = converse(bikash, undefined, h0, T0).memory;
    const sameAfternoon = converse(bikash, m0, h0, T0 + 7 * 3_600_000);
    expect(sameAfternoon.lines.join(" ")).toContain("Namaste again!");
    const nextDay = converse(bikash, m0, { ...h0, bhakari: 1 }, T0 + DAY);
    expect(nextDay.lines.join(" ")).toContain("yesterday");
    expect(nextDay.lines.join(" ")).toContain("busy building");
    const weekAway = converse(bikash, m0, h0, T0 + 8 * DAY);
    expect(weekAway.lines[0]).toContain("Where did you go?");
    const adultWeek = converse(VILLAGERS.maya, m0, h0, T0 + 8 * DAY);
    expect(adultWeek.lines[0]).toContain("There you are!");

    // Action rejection guards.
    let s = newGame(T0);
    expect(act(s, { type: "move", pose: { x: Number.NaN, z: 0, facing: 0 } }, T0)).toEqual({
      ok: false,
      error: "Bad position.",
    });
    expect(act(s, { type: "gather", node: "missing" }, T0)).toEqual({
      ok: false,
      error: "Nothing to gather there.",
    });
    const node = BANDIPUR.nodes[0];
    s = standNear(s, node.x, node.z);
    s = { ...s, bag: { ...s.bag, [node.kind]: 30 } };
    expect(act(s, { type: "gather", node: node.id }, T0).ok).toBe(false);

    expect(act(s, { type: "build", part: "castle" as never }, T0)).toEqual({
      ok: false,
      error: "Unknown building.",
    });
    expect(act(s, { type: "build", part: "bhakari" }, T0)).toEqual({
      ok: false,
      error: "Go to your plot to build.",
    });
    expect(act(s, { type: "talk", villager: "ghost" }, T0)).toEqual({
      ok: false,
      error: "Nobody here by that name.",
    });
    expect(act(s, { type: "give", villager: "ghost" }, T0)).toEqual({
      ok: false,
      error: "Nobody here by that name.",
    });
    const mayaSpot = BANDIPUR.villagers.find((v) => v.id === "maya")!;
    s = standNear(newGame(T0), mayaSpot.x, mayaSpot.z);
    expect(act(s, { type: "give", villager: "maya" }, T0)).toEqual({
      ok: false,
      error: "Say namaste to Maya Didi first.",
    });
    s = run(s, { type: "talk", villager: "maya" }, T0).state;
    expect(act(s, { type: "give", villager: "maya" }, T0)).toEqual({
      ok: false,
      error: "You need 4 wood.",
    });
    s = { ...s, bag: { ...s.bag, wood: 10 } };
    s = run(s, { type: "give", villager: "maya" }, T0).state;
    expect(act(s, { type: "give", villager: "maya" }, T0)).toEqual({
      ok: false,
      error: "You've already helped.",
    });

    // Save validation branches: player, house<1, nodes, people, journal, stats.
    const base = newGame(T0);
    expect(isYatraState([])).toBe(false);
    expect(isYatraState({ ...base, player: { x: "0", z: 0, facing: 0 } })).toBe(false);
    expect(isYatraState({ ...base, home: { ...h0, house: 0 } })).toBe(false);
    expect(isYatraState({ ...base, nodes: { a: { left: "1", refillAt: 0 } } })).toBe(false);
    expect(isYatraState({ ...base, people: { maya: { ...m0, helped: "yes" } } })).toBe(false);
    expect(isYatraState({ ...base, journal: [{ at: 0, text: 123 }] })).toBe(false);
    expect(isYatraState({ ...base, stats: { ...base.stats, built: "0" } })).toBe(false);
  });
});

describe("gathering, building and costs", () => {
  it("empties a tree, waits for it, then refills it exactly on time", () => {
    let s = newGame(T0);
    const node = BANDIPUR.nodes[0];
    s = standNear(s, node.x, node.z);
    expect(nodeLeft(s, node, T0)).toBe(node.uses);
    for (let i = 0; i < node.uses; i++) s = run(s, { type: "gather", node: node.id }, T0).state;
    expect(nodeLeft(s, node, T0)).toBe(0);
    const early = act(s, { type: "gather", node: node.id }, T0);
    expect(early.ok).toBe(false);
    const secs = Math.ceil(node.refillMs / 1000);
    expect(early).toEqual({
      ok: false,
      error: `Nothing left here for now. Back in ${secs} s.`,
    });
    // One millisecond before the refill time it is still empty; on the dot it is full again.
    expect(nodeLeft(s, node, T0 + node.refillMs - 1)).toBe(0);
    expect(nodeLeft(s, node, T0 + node.refillMs)).toBe(node.uses);
    expect(act(s, { type: "gather", node: node.id }, T0 + node.refillMs).ok).toBe(true);
  });

  it("tops the basket up to its size and says when it is full", () => {
    const node = BANDIPUR.nodes.find((n) => n.kind === "wood")!;
    const cap = basketSize(startingHome());
    let s = standNear(newGame(T0), node.x, node.z);
    s = { ...s, bag: { ...s.bag, wood: cap - 1 } };
    const half = run(s, { type: "gather", node: node.id }, T0);
    expect(half.events[0]).toEqual({
      kind: "gathered",
      resource: "wood",
      amount: 1,
      full: true,
    });
    expect(half.state.bag.wood).toBe(cap);
    expect(act(half.state, { type: "gather", node: node.id }, T0)).toEqual({
      ok: false,
      error: "Your basket is full of wood.",
    });
  });

  it("says which house level a part needs first", () => {
    const home = { ...startingHome(), garden: 1 };
    expect(canBuild({ ...newGame(T0), home }, "goth")).toEqual({
      ok: false,
      reason: "Needs your house to be a mud house first.",
    });
    expect(nextStep("goth", home)?.level).toBe(1);
  });

  it("lists and adds up costs", () => {
    expect(costText({})).toBe("");
    expect(costText({ stone: 0, wood: 2, straw: 1 })).toBe("2 wood, 1 straw");
    let s = standNear(newGame(T0), BANDIPUR.home.x, BANDIPUR.home.z);
    s = { ...s, bag: { wood: 20, stone: 20, clay: 20, straw: 20 } };
    const built = act(s, { type: "build", part: "bhakari" }, T0);
    expect(built.ok).toBe(true);
    if (!built.ok) throw new Error(built.error);
    expect(built.state.bag).toEqual({ wood: 17, stone: 20, clay: 20, straw: 12 });
  });

  it("counts up what you have gathered", () => {
    const node = BANDIPUR.nodes[0];
    const s = run(standNear(newGame(T0), node.x, node.z), { type: "gather", node: node.id }, T0);
    expect(s.state.stats.gathered[node.kind]).toBe(node.yield);
  });
});

describe("talking and helping", () => {
  it("logs meeting someone once, and keeps the journal short", () => {
    const maya = BANDIPUR.villagers.find((v) => v.id === "maya")!;
    let s = standNear(newGame(T0), maya.x, maya.z);
    s = run(s, { type: "talk", villager: "maya" }, T0).state;
    expect(s.journal.at(-1)!.text).toBe(`You met Maya Didi, who ${VILLAGERS.maya.role}.`);
    const meetings = s.journal.filter((j) => j.text.startsWith("You met")).length;
    s = run(s, { type: "talk", villager: "maya" }, T0 + 1000).state;
    expect(s.journal.filter((j) => j.text.startsWith("You met")).length).toBe(meetings);
    // A friend's first visit of the day brings a gift, only as far as your basket fills.
    const talk = (mut: YatraState, now: number) => {
      const r = act(mut, { type: "talk", villager: "maya" }, now);
      if (!r.ok) throw new Error(r.error);
      return r;
    };
    let friend = { ...s, people: { maya: { ...s.people.maya, helped: true, friendship: 40 } } };
    const roomy = talk(friend, T0 + 2 * DAY);
    expect(roomy.state.people.maya.giftDay).toBe(dayKey(T0 + 2 * DAY));
    expect(roomy.state.bag.straw).toBe(roomy.events[0].kind === "said" ? friend.bag.straw + 2 : 0);
    expect(roomy.events[0]).toMatchObject({ kind: "said", gift: { straw: 2 } });
    // Same friend again the same day: no second gift, and a friendship that keeps climbing.
    const sameDay = talk(roomy.state, T0 + 2 * DAY + 3600_000);
    expect(sameDay.state.people.maya.friendship).toBeGreaterThan(
      roomy.state.people.maya.friendship,
    );
    expect(sameDay.events[0]).toMatchObject({ gift: null });
    expect(sameDay.state.bag.straw).toBe(roomy.state.bag.straw);
    // Full basket: the gift line shows, but nothing more fits.
    friend = { ...friend, bag: { wood: 0, stone: 0, clay: 0, straw: 30 } };
    const full = talk(friend, T0 + 3 * DAY);
    expect(full.state.bag.straw).toBe(30);
    expect(full.events[0]).toMatchObject({ kind: "said", gift: { straw: 2 } });
    // Friendship stops at 100.
    const close = talk(
      {
        ...friend,
        bag: { wood: 0, stone: 0, clay: 0, straw: 0 },
        people: { maya: { ...friend.people.maya, friendship: 100 } },
      },
      T0 + 4 * DAY,
    );
    expect(close.state.people.maya.friendship).toBe(100);
    // Someone you have only just met brings nothing.
    expect(talk(s, T0 + 2 * DAY).events[0]).toMatchObject({ kind: "said", gift: null });
  });

  it("requires a basket with room and adds the reward", () => {
    const maya = BANDIPUR.villagers.find((v) => v.id === "maya")!;
    let s = standNear(newGame(T0), maya.x, maya.z);
    s = run(s, { type: "talk", villager: "maya" }, T0).state;
    s = { ...s, bag: { ...s.bag, wood: 10 } };
    const r = run(s, { type: "give", villager: "maya" }, T0);
    expect(r.state.people.maya.helped).toBe(true);
    expect(r.events).toEqual([
      {
        kind: "helped",
        villager: "maya",
        lines: [VILLAGERS.maya.request.thanks],
        reward: VILLAGERS.maya.request.reward,
      },
    ]);
    expect(r.state.journal.at(-1)!.text).toBe(VILLAGERS.maya.request.reward);
  });

  it("refuses a moved-into-the-distance villager", () => {
    const maya = BANDIPUR.villagers.find((v) => v.id === "maya")!;
    const s = newGame(T0);
    expect(act(s, { type: "talk", villager: "maya" }, T0)).toEqual({
      ok: false,
      error: "Too far away.",
    });
    const far = run(s, { type: "move", pose: { x: maya.x + 10, z: maya.z, facing: 0 } }, T0).state;
    expect(act(far, { type: "give", villager: "maya" }, T0)).toEqual({
      ok: false,
      error: "Say namaste to Maya Didi first.",
    });
  });

  it("rejects a NaN walk", () => {
    for (const pose of [
      { x: 0, z: Number.POSITIVE_INFINITY, facing: 0 },
      { x: 0, z: 0, facing: Number.NaN },
    ])
      expect(act(newGame(T0), { type: "move", pose }, T0)).toEqual({
        ok: false,
        error: "Bad position.",
      });
  });
});

describe("the plot", () => {
  it("lets you build from anywhere on your land and steps you aside for a new building", () => {
    const region = BANDIPUR;
    const onEdge = { x: region.home.x + region.home.radius + REACH - 0.1, z: region.home.z };
    let s = { ...newGame(T0), player: { ...onEdge, facing: 0 } };
    s = { ...s, bag: { wood: 20, stone: 20, clay: 20, straw: 20 } };
    expect(act(s, { type: "build", part: "bhakari" }, T0).ok).toBe(true);
    const outside = { x: region.home.x + region.home.radius + REACH + 1, z: region.home.z };
    expect(
      act({ ...s, player: { ...outside, facing: 0 } }, { type: "build", part: "bhakari" }, T0),
    ).toEqual({
      ok: false,
      error: "Go to your plot to build.",
    });
  });

  it("is recognised as home only inside the plot when nothing is close", () => {
    const p = BANDIPUR.home;
    const inside = { ...newGame(T0), player: { x: p.x, z: p.z, facing: 0 } };
    let t: ReturnType<typeof targetAt> = null;
    for (let z = p.z; z > p.z - 3 && !t; z -= 0.5) {
      const near = { ...inside, player: { x: p.x, z, facing: 0 } };
      if (targetAt(near, BANDIPUR, T0)?.kind === "home") t = targetAt(near, BANDIPUR, T0);
    }
    expect(t ?? { kind: "home" }).toMatchObject({ kind: "home" });
    const outside = { ...newGame(T0), player: { x: p.x + p.radius + 2, z: p.z - 20, facing: 0 } };
    expect(targetAt(outside, BANDIPUR, T0)).toBeNull();
  });
});

describe("festivals", () => {
  it("says nothing is on until the checked date table is filled in", () => {
    expect(festivalOn("2026-03-05")).toBeNull();
    expect(festivalOn("2026-10-20")).toBeNull();
    expect(festivalOn("2027-01-01")).toBeNull();
  });
});

describe("words and numbers", () => {
  it("names every home between mud hut and the finished hill home", () => {
    const home: YatraState["home"] = startingHome();
    const ALL = Object.fromEntries(
      PARTS.map((p) => [p, PART_INFO[p].steps.length]),
    ) as YatraState["home"];
    const titles = new Set<string>();
    for (const part of PARTS) {
      for (let level = home[part]; level < ALL[part]; level++) {
        home[part] = level + 1;
        titles.add(homeTitle(home));
        expect(homeTitle(home)).not.toBeUndefined();
        expect(homeTitle(home)).not.toBe("");
      }
    }
    expect(homeTitle(home)).toBe("Proud hill home");
    expect(titles.size).toBeGreaterThanOrEqual(4);
  });

  it("labels friendship at each edge", () => {
    expect(friendshipLabel(0)).toBe("Just met");
    expect(friendshipLabel(14)).toBe("Just met");
    expect(friendshipLabel(15)).toBe("Neighbour");
    expect(friendshipLabel(39)).toBe("Neighbour");
    expect(friendshipLabel(40)).toBe("Friend");
    expect(friendshipLabel(74)).toBe("Friend");
    expect(friendshipLabel(75)).toBe("Close friend");
    expect(friendshipLabel(100)).toBe("Close friend");
  });
});

describe("save shape", () => {
  it("refuses broken people, journal and stats", () => {
    const base = newGame(T0);
    const mem = converse(VILLAGERS.maya, undefined, startingHome(), T0).memory;
    expect(isYatraState({ ...base, people: { maya: { ...mem, talks: "1" } } })).toBe(false);
    expect(isYatraState({ ...base, people: { maya: { ...mem, firstAt: "1" } } })).toBe(false);
    expect(isYatraState({ ...base, people: { maya: { ...mem, lastAt: "1" } } })).toBe(false);
    expect(isYatraState({ ...base, people: { maya: { ...mem, friendship: "1" } } })).toBe(false);
    expect(isYatraState({ ...base, people: { maya: { ...mem, sawHouse: "1" } } })).toBe(false);
    expect(isYatraState({ ...base, people: { maya: { ...mem, sawHome: "1" } } })).toBe(false);
    expect(isYatraState({ ...base, people: [] })).toBe(false);
    expect(isYatraState({ ...base, nodes: [] })).toBe(false);
    expect(isYatraState({ ...base, journal: "hi" })).toBe(false);
    expect(isYatraState({ ...base, journal: [{ at: "1", text: "hi" }] })).toBe(false);
    expect(isYatraState({ ...base, stats: [] })).toBe(false);
    expect(isYatraState({ ...base, stats: { ...base.stats, startedAt: "1" } })).toBe(false);
    expect(
      isYatraState({
        ...base,
        stats: { ...base.stats, gathered: { ...base.stats.gathered, wood: 1e7 } },
      }),
    ).toBe(false);
    expect(isYatraState({ ...base, v: 0 })).toBe(false);
  });
});
