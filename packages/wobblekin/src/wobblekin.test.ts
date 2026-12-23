import { describe, expect, it } from "vitest";
import { centre, makeBody, stepBody } from "./body";
import { child, clutch, randomGenome } from "./breed";
import { packGenes, readCode, shareCode } from "./code";
import { buildCourse, groundAt, START, zoneAt } from "./course";
import { GENE_INDEX, GENES, isGenome, traitsOf } from "./genes";
import {
  courseOf,
  ISLANDS,
  islandById,
  RELAY,
  ribbonFor,
  TIDES,
  tideIsland,
  tideOfDay,
} from "./islands";
import { childName, nameText } from "./names";
import { cosTurn, hashText, makeRng, sinTurn } from "./random";
import {
  bringBack,
  CAMP_SIZE,
  CLAY_MAX,
  campOf,
  genomeOf,
  isOpen,
  isState,
  kinById,
  MEMORY,
  meadowOf,
  nest,
  newGame,
  recordRace,
  recordRelay,
  relayReady,
  reshape,
  retire,
  STARTERS,
  sail,
  weakest,
} from "./state";
import { PATIENCE, runTrial, score, startTrial, stepTrial, TIME_LIMIT } from "./trial";

const far = (n: number) => ({ far: n, time: null, ending: "tired" as const });
const home = (time: number) => ({ far: 19, time, ending: "home" as const });

describe("numbers", () => {
  it("has a sine that matches the real one", () => {
    for (let t = -2; t < 2; t += 0.013) {
      expect(sinTurn(t)).toBeCloseTo(Math.sin(t * Math.PI * 2), 6);
      expect(cosTurn(t)).toBeCloseTo(Math.cos(t * Math.PI * 2), 6);
    }
  });
  it("gives the same random run for the same seed", () => {
    const a = makeRng(9);
    const b = makeRng(9);
    for (let i = 0; i < 50; i++) expect(a()).toBe(b());
    expect(hashText("a")).not.toBe(hashText("b"));
  });
});

describe("the ground", () => {
  it("is as high, deep and wide as its pieces say", () => {
    const c = buildCourse([
      { kind: "log", high: 0.4 },
      { kind: "flat", long: 2 },
      { kind: "gap", wide: 1 },
      { kind: "flat", long: 2 },
      { kind: "stream", long: 6, deep: 1 },
    ]);
    const [log, gap, stream] = c.zones;
    const mid = (z: { from: number; to: number }) => (z.from + z.to) / 2;
    expect(groundAt(c, mid(log))).toBeCloseTo(0.4, 1);
    expect(groundAt(c, mid(gap))).toBeLessThan(-0.9);
    expect(groundAt(c, mid(stream))).toBeCloseTo(-1, 1);
    expect(groundAt(c, 0)).toBe(0);
    expect(groundAt(c, START - 50)).toBe(0);
    expect(groundAt(c, c.length + 500)).toBe(0);
    expect(zoneAt(c, mid(gap))?.kind).toBe("gap");
    expect(zoneAt(c, 0)).toBeUndefined();
  });
});

describe("bodies", () => {
  it("never blows up or gives a bad number, whatever the genes", () => {
    const rng = makeRng(404);
    const courses = [...ISLANDS, tideIsland(3)].map(courseOf);
    const extremes = [GENES.map(() => 0), GENES.map(() => 31)];
    for (const g of GENES.keys()) {
      extremes.push(GENES.map((_, i) => (i === g ? 31 : 0)));
    }
    const all = [...extremes, ...Array.from({ length: 50 }, () => randomGenome(rng))];
    all.forEach((genome, i) => {
      const t = startTrial(genome, courses[i % courses.length]);
      let highest = 0;
      let furthest = 0;
      for (let s = 0; s < 420; s++) {
        stepTrial(t);
        for (let n = 0; n < t.body.n; n++) {
          highest = Math.max(highest, Math.abs(t.body.y[n]));
          furthest = Math.max(furthest, Math.abs(t.body.x[n]));
        }
      }
      // Nothing flies off or falls through the world.
      expect(highest).toBeLessThan(9);
      expect(furthest).toBeLessThan(60);
    });
  }, 60000);

  it("holds together: bones and jelly stay near their own size", () => {
    const rng = makeRng(8);
    for (let k = 0; k < 20; k++) {
      const b = makeBody(randomGenome(rng));
      const c = courseOf(ISLANDS[1]);
      for (let s = 0; s < 600; s++) stepBody(b, c);
      for (const s of b.springs) {
        const long = Math.hypot(b.x[s.b] - b.x[s.a], b.y[s.b] - b.y[s.a]);
        expect(long).toBeGreaterThan(s.rest * 0.2);
        expect(long).toBeLessThan(s.rest * 2.4);
      }
    }
  });

  it("lifts off the ground when picked up, and lands when let go", () => {
    const b = makeBody(genomeOf(STARTERS[0]));
    const c = buildCourse([]);
    b.mood = "held";
    b.grip = { node: 2, x: 0, y: 3 };
    for (let s = 0; s < 240; s++) stepBody(b, c);
    expect(centre(b).y).toBeGreaterThan(1.9);
    b.grip = null;
    b.mood = "rest";
    for (let s = 0; s < 300; s++) stepBody(b, c);
    expect(centre(b).y).toBeLessThan(1.9);
    expect(centre(b).y).toBeGreaterThan(0.1);
  });

  it("floats when light and sinks when heavy", () => {
    const c = buildCourse([{ kind: "stream", long: 12, deep: 3 }]);
    const drop = (density: number) => {
      const g = [...genomeOf(STARTERS[0])];
      g[GENE_INDEX.density] = density;
      const b = makeBody(g, 8.5, 0);
      b.mood = "rest";
      for (let s = 0; s < 360; s++) stepBody(b, c);
      return centre(b).y;
    };
    expect(drop(0)).toBeGreaterThan(drop(31) + 0.6);
  });
});

describe("goes", () => {
  it("are the same every time for the same creature and course", () => {
    const rng = makeRng(31);
    for (const island of ISLANDS) {
      const g = randomGenome(rng);
      expect(runTrial(g, courseOf(island))).toEqual(runTrial([...g], courseOf(island)));
    }
  });

  it("end when a creature stops getting anywhere", () => {
    const still = GENES.map((_, i) => (i >= GENE_INDEX.swingFront && i <= GENE_INDEX.wave ? 0 : 6));
    const t = startTrial(still, courseOf(ISLANDS[0]));
    while (!t.done) stepTrial(t);
    expect(t.done).toBe("tired");
    expect(t.steps / 60).toBeLessThan(PATIENCE * 3);
  });

  it("drop the egg if the ride is too rough, and that ends it", () => {
    const rng = makeRng(2);
    const hill = courseOf(ISLANDS[7]);
    const endings = Array.from({ length: 30 }, () => runTrial(randomGenome(rng), hill).ending);
    expect(endings).toContain("egg");
    expect(endings.filter((e) => e === "egg").length).toBeLessThan(30);
  });

  it("score further, then faster", () => {
    expect(score(home(10))).toBeGreaterThan(score(home(20)));
    expect(score(home(TIME_LIMIT))).toBeGreaterThan(score(far(19)));
    expect(score(far(5))).toBeGreaterThan(score(far(4)));
  });

  it("start with nobody able to reach the first flag", () => {
    for (const s of STARTERS) {
      const r = runTrial(genomeOf(s), courseOf(ISLANDS[0]));
      expect(r.time).toBeNull();
      expect(r.far).toBeGreaterThan(1);
    }
  });
});

describe("children", () => {
  it("are always sound, and closer to their parents than strangers are", () => {
    const rng = makeRng(12);
    let kin = 0;
    let stranger = 0;
    const gap = (a: readonly number[], b: readonly number[]) =>
      a.reduce((sum, g, i) => sum + Math.abs(g - b[i]), 0);
    for (let k = 0; k < 60; k++) {
      const mum = randomGenome(rng);
      const dad = randomGenome(rng);
      for (const g of clutch(mum, dad, rng)) {
        expect(isGenome(g)).toBe(true);
        kin += Math.min(gap(g, mum), gap(g, dad));
        stranger += Math.min(gap(randomGenome(rng), mum), gap(randomGenome(rng), dad));
      }
    }
    expect(kin).toBeLessThan(stranger * 0.7);
  });

  it("are not all the same", () => {
    const rng = makeRng(5);
    const g = genomeOf(STARTERS[0]);
    const kids = Array.from({ length: 20 }, () => packGenes(child(g, g, rng)));
    expect(new Set(kids).size).toBeGreaterThan(14);
  });

  it("take half a name from each parent, and no two in a brood share one", () => {
    const rng = makeRng(77);
    const taken: (readonly [number, number])[] = [
      [1, 2],
      [3, 4],
    ];
    for (let i = 0; i < 4; i++) taken.push(childName([1, 2], [3, 4], taken, rng));
    expect(new Set(taken.map(nameText)).size).toBe(6);
  });
});

describe("share codes", () => {
  it("come back exactly, however they are pasted", () => {
    const rng = makeRng(99);
    for (let i = 0; i < 200; i++) {
      const g = randomGenome(rng);
      const name = [i % 32, (i * 7) % 32] as const;
      const code = shareCode(g, name);
      expect(code).toMatch(/^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/);
      expect(readCode(code)).toEqual({ genome: g, name });
      expect(readCode(` ${code.toLowerCase().replaceAll("-", " ")}\n`)?.genome).toEqual(g);
      expect(readCode(`https://x.test/wobblekin?friend=${code}&a=1`)?.genome).toEqual(g);
    }
  });

  it("catch a slip of the finger", () => {
    const rng = makeRng(3);
    let caught = 0;
    for (let i = 0; i < 300; i++) {
      const code = shareCode(randomGenome(rng), [1, 2]);
      const at = Math.floor(rng() * 4);
      const wrong = code.slice(0, at) + (code[at] === "7" ? "8" : "7") + code.slice(at + 1);
      if (!readCode(wrong)) caught++;
    }
    expect(caught).toBeGreaterThan(290);
    for (const bad of ["", "hello", "0000", "?friend=", "U".repeat(32)])
      expect(readCode(bad)).toBeNull();
  });
});

describe("the voyage", () => {
  const start = newGame(5);

  it("opens islands one at a time", () => {
    expect(isOpen(start, ISLANDS[0].id)).toBe(true);
    expect(isOpen(start, ISLANDS[1].id)).toBe(false);
    expect(sail(start, ISLANDS[1].id)).toBe(start);
    expect(isOpen(start, "tide-0")).toBe(false);
    expect(isOpen(start, "nowhere")).toBe(false);
    const won = recordRace(start, [{ id: 1, result: home(12) }]);
    expect(isOpen(won, ISLANDS[1].id)).toBe(true);
    expect(isOpen(won, ISLANDS[2].id)).toBe(false);
    expect(isOpen(won, "tide-0")).toBe(true);
    expect(isOpen(won, `tide-${TIDES}`)).toBe(false);
  });

  it("meets a stray once, and the slowest makes room for it", () => {
    let s = recordRace(start, [
      { id: 1, result: home(12) },
      ...[2, 3, 4, 5, 6].map((id) => ({ id, result: far(id) })),
    ]);
    s = sail(s, ISLANDS[1].id);
    expect(s.camp).toHaveLength(CAMP_SIZE);
    expect(s.camp).not.toContain(2);
    expect(campOf(s).some((k) => k.genes === ISLANDS[1].stray)).toBe(true);
    expect(sail(s, ISLANDS[1].id).kin).toHaveLength(s.kin.length);
  });

  it("keeps the pair and their four children, and loses nobody", () => {
    const s = nest(start, 2, 5);
    expect(s.camp).toHaveLength(6);
    expect(s.camp.slice(0, 2)).toEqual([2, 5]);
    expect(
      meadowOf(s)
        .map((k) => k.id)
        .sort(),
    ).toEqual([1, 3, 4, 6]);
    for (const k of campOf(s).slice(2)) expect([k.mum, k.dad, k.gen]).toEqual([2, 5, 1]);
    expect(nest(start, 2, 2)).toBe(start);
    expect(nest(start, 2, 99)).toBe(start);
    // The same nest always gives the same eggs, so reloading can't reroll them.
    expect(nest(start, 2, 5)).toEqual(s);
  });

  it("finds a strange egg on an island nobody can beat", () => {
    let s = recordRace(start, [{ id: 1, result: home(12) }]);
    s = sail(s, ISLANDS[1].id);
    const stray = genomeOf({ genes: ISLANDS[1].stray as string });
    const like = (g: readonly number[]) => g.filter((v, i) => v === stray[i]).length;
    s = nest(nest(nest(s, 1, 3), 1, 3), 1, 3);
    expect(like(genomeOf(campOf(s)[5]))).toBeGreaterThan(6);
  });

  it("remembers best goes and the winner", () => {
    let s = recordRace(start, [{ id: 3, result: far(4) }]);
    s = recordRace(s, [{ id: 3, result: far(2) }]);
    expect(kinById(s, 3)?.runs[s.island]).toEqual({ far: 4, time: null });
    s = recordRace(s, [{ id: 3, result: home(20) }]);
    s = recordRace(s, [{ id: 4, result: home(25) }]);
    expect(s.wins[s.island]).toMatchObject({ kin: 3, time: 20, nests: 0 });
    expect(ribbonFor(ISLANDS[0], null)).toBe(0);
    expect(ribbonFor(ISLANDS[0], ISLANDS[0].gold)).toBe(3);
    expect(ribbonFor(ISLANDS[0], ISLANDS[0].silver)).toBe(2);
    expect(ribbonFor(ISLANDS[0], 39)).toBe(1);
  });

  it("swaps with the meadow, but never empties camp", () => {
    let s = nest(start, 1, 2);
    expect(bringBack(s, 3)).toBe(s);
    s = bringBack(s, 3, 2);
    expect(s.camp).toContain(3);
    expect(s.camp).not.toContain(2);
    for (const id of [...s.camp]) s = retire(s, id);
    expect(s.camp).toHaveLength(2);
    expect(bringBack(s, 2).camp).toHaveLength(3);
  });

  it("never gives a stray a name somebody has", () => {
    for (let seed = 0; seed < 300; seed++) {
      const s = sail(recordRace(newGame(seed), [{ id: 1, result: home(12) }]), ISLANDS[1].id);
      expect(new Set(s.kin.map((k) => nameText(k.name))).size).toBe(s.kin.length);
    }
  });

  it("sends the slowest away, never one that hasn't had its go", () => {
    const s = recordRace(
      start,
      [1, 2, 3, 4, 5].map((id) => ({ id, result: far(10 - id) })),
    );
    expect(weakest(s).id).toBe(5);
    expect(weakest(start).id).toBe(6);
  });

  it("lets hands reshape a body only as far as the clay goes", () => {
    const before = genomeOf(campOf(start)[1]);
    const at = GENE_INDEX.legFront;
    const s = reshape(start, 2, { legFront: before[at] - 5 });
    expect(genomeOf(campOf(s)[1])[at]).toBe(before[at] - 5);
    expect(s.clay).toBe(CLAY_MAX - 5);
    expect(kinById(s, 2)?.clay).toBe(true);
    expect(reshape(start, 2, { legFront: before[at] - CLAY_MAX - 1 })).toBe(start);
    expect(recordRace(s, []).clay).toBe(CLAY_MAX - 1);
  });

  it("forgets old strangers, never the camp, its parents or a champion", () => {
    let s = recordRace(start, [{ id: 6, result: home(9) }]);
    const rng = makeRng(1);
    for (let i = 0; i < 60; i++) {
      const [a, b] = [...s.camp].sort(() => rng() - 0.5);
      s = nest(s, a, b);
      expect(s.kin.length).toBeLessThanOrEqual(MEMORY);
      expect(campOf(s)).toHaveLength(CAMP_SIZE);
      expect(kinById(s, a) && kinById(s, b) && kinById(s, 6)).toBeTruthy();
      expect(isState(JSON.parse(JSON.stringify(s)))).toBe(true);
    }
    expect(JSON.stringify(s).length).toBeLessThan(40000);
  });

  it("keeps only the best relay time", () => {
    expect(relayReady(start)).toBe(false);
    expect(recordRelay(recordRelay(start, 50), 60).relay).toBe(50);
    expect(recordRelay(recordRelay(start, 50), 40).relay).toBe(40);
  });

  it("turns away broken saves", () => {
    const good = JSON.parse(JSON.stringify(nest(start, 1, 2)));
    expect(isState(good)).toBe(true);
    const breaks: ((s: Record<string, unknown>) => void)[] = [
      (s) => (s.v = 2),
      (s) => (s.kin = null),
      (s) => (s.camp = [1]),
      (s) => (s.camp = [1, 999]),
      (s) => (s.camp = [1, 1]),
      (s) => (s.island = "atlantis"),
      (s) => (s.clay = 1e9),
      (s) => (s.next = 1),
      (s) => (s.wins = { a: 1 }),
      (s) => (s.relay = "x"),
      (s) => ((s.kin as Record<string, unknown>[])[0].genes = "UUU"),
      (s) => ((s.kin as Record<string, unknown>[])[0].name = [99, 1]),
      (s) => ((s.kin as Record<string, unknown>[])[0].runs = { a: { far: "1" } }),
    ];
    for (const spoil of breaks) {
      const s = structuredClone(good);
      spoil(s);
      expect(isState(s)).toBe(false);
    }
    for (const junk of [null, 1, "x", [], {}]) expect(isState(junk)).toBe(false);
  });
});

describe("islands", () => {
  it("can be looked up, and the tide turns with the date", () => {
    expect(islandById(ISLANDS[3].id)).toBe(ISLANDS[3]);
    expect(islandById("tide-4")?.name).toBe(tideIsland(4).name);
    expect(islandById("tide-99")).toBeNull();
    expect(tideOfDay("2026-12-22")).not.toBe(tideOfDay("2026-12-23"));
    expect(tideOfDay("nonsense")).toBe(0);
    expect(new Set(Array.from({ length: TIDES }, (_, i) => tideIsland(i).name)).size).toBe(TIDES);
    expect(RELAY).toHaveLength(3);
  });
  it("reads genes the way the doc says", () => {
    const t = traitsOf(GENES.map(() => 31));
    expect(t.legSets).toBe(3);
    expect(traitsOf(GENES.map(() => 0)).legSets).toBe(1);
  });
});
