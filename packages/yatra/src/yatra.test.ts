import { describe, expect, it } from "vitest";
import {
  type Action,
  act,
  BANDIPUR,
  blocked,
  canBuild,
  converse,
  homeScore,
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
});
