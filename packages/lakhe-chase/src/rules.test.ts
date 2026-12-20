import { describe, expect, it } from "vitest";
import { distanceField, getGrid, MAPS, TILE, tileCentre } from "./map";
import { moveBody } from "./physics";
import {
  cleanSettings,
  createGame,
  DEFAULT_CONFIG,
  dash,
  drainEvents,
  type GameState,
  kidsFree,
  nextRound,
  runnerOf,
  setStick,
  startersFor,
  step,
  summarize,
} from "./rules";

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const players = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: String(i), name: `P${i}`, isBot: false }));

function newGame(n = 4, settings = {}, seed = 1) {
  return createGame(players(n), { settings, rng: seeded(seed), now: 0 });
}

/** Run the clock to `until` in 50 ms steps. */
function runTo(g: GameState, from: number, until: number, rng = seeded(9)) {
  for (let t = from; t <= until; t += 50) step(g, t, rng);
}

describe("maps", () => {
  for (const def of MAPS) {
    it(`${def.name}: rows line up and every street joins up`, () => {
      const g = getGrid(def.id);
      expect(def.rows.every((r) => r.length === g.cols)).toBe(true);
      const d = distanceField(g, [g.lakheStart]);
      const cut = g.open.filter((i) => d[i] === Infinity);
      expect(cut).toEqual([]);
      expect(g.open.length).toBeGreaterThan(150);
    });
  }
});

describe("movement", () => {
  it("never walks through a house", () => {
    const g = getGrid("bazaar");
    let p = tileCentre(g, g.lakheStart);
    for (let i = 0; i < 400; i++) {
      const a = (i * 0.37) % (Math.PI * 2);
      p = moveBody(g, p, Math.cos(a) * 300, Math.sin(a) * 300, 50, 11);
      for (const [dx, dy] of [
        [0, 0],
        [10, 0],
        [-10, 0],
        [0, 10],
        [0, -10],
      ]) {
        const c = Math.floor((p.x + dx!) / TILE);
        const r = Math.floor((p.y + dy!) / TILE);
        expect(g.solid[r * g.cols + c]).toBe(false);
      }
    }
  });
});

describe("setting up", () => {
  it("one Lakhe starts, everyone else is a kid, kids start away from the Lakhe", () => {
    const g = newGame(6);
    const lakhes = g.runners.filter((r) => r.role === "lakhe");
    expect(lakhes).toHaveLength(1);
    expect(lakhes[0]!.starter).toBe(true);
    for (const k of kidsFree(g))
      expect(Math.hypot(k.x - lakhes[0]!.x, k.y - lakhes[0]!.y)).toBeGreaterThan(TILE * 4);
  });

  it("two Lakhes when asked, but only with five or more players", () => {
    expect(newGame(6, { lakhes: 2 }).runners.filter((r) => r.role === "lakhe")).toHaveLength(2);
    expect(newGame(4, { lakhes: 2 }).runners.filter((r) => r.role === "lakhe")).toHaveLength(1);
  });

  it("needs three players", () => {
    expect(() => newGame(2)).toThrow();
  });

  it("each round a different player starts as the Lakhe", () => {
    const g = newGame(4, { rounds: 3 });
    const seen = [0, 1, 2, 3].map((r) => startersFor(g, r)[0]);
    expect(new Set(seen).size).toBe(4);
  });

  it("settings from outside are cleaned", () => {
    const s = cleanSettings({ map: "mars", roundSecs: 7, lakhes: 2, sweets: "yes", size: 8 });
    expect(s).toMatchObject({ map: "square", roundSecs: 90, lakhes: 2, sweets: true, size: 8 });
  });
});

describe("the chase", () => {
  it("the Lakhe waits during the head start while kids can run", () => {
    const g = newGame(4);
    const lakhe = g.runners.find((r) => r.starter)!;
    const kid = kidsFree(g)[0]!;
    const l0 = { x: lakhe.x, y: lakhe.y };
    const k0 = { x: kid.x, y: kid.y };
    for (const r of g.runners) setStick(g, r.id, 1, 0);
    setStick(g, kid.id, 0, 1);
    setStick(g, kid.id, 1, 0);
    runTo(g, 50, 1000);
    expect({ x: lakhe.x, y: lakhe.y }).toEqual(l0);
    expect(kid.x !== k0.x || kid.y !== k0.y).toBe(true);
    runTo(g, 1050, DEFAULT_CONFIG.readyMs + 100);
    expect(g.phase).toBe("chase");
  });

  it("touching a kid turns them into a Lakhe, who stands still while the mask goes on", () => {
    const g = newGame(4);
    runTo(g, 50, DEFAULT_CONFIG.readyMs + 50);
    drainEvents(g);
    const lakhe = g.runners.find((r) => r.starter)!;
    const kid = kidsFree(g)[0]!;
    kid.x = lakhe.x + 15;
    kid.y = lakhe.y;
    const t = DEFAULT_CONFIG.readyMs + 100;
    step(g, t, seeded(3));
    expect(kid.role).toBe("lakhe");
    expect(kid.caughtBy).toBe(lakhe.id);
    expect(lakhe.score).toBe(DEFAULT_CONFIG.catchPoints);
    expect(drainEvents(g).some((e) => e.kind === "catch")).toBe(true);
    // Frozen while the mask goes on.
    const p = { x: kid.x, y: kid.y };
    setStick(g, kid.id, 1, 0);
    step(g, t + 200, seeded(3));
    expect({ x: kid.x, y: kid.y }).toEqual(p);
  });

  it("the round ends with the last kid standing, who gets the bonus", () => {
    const g = newGame(4);
    runTo(g, 50, DEFAULT_CONFIG.readyMs + 50);
    const lakhe = g.runners.find((r) => r.starter)!;
    const [a, b, c] = kidsFree(g);
    let t = DEFAULT_CONFIG.readyMs + 100;
    for (const k of [a!, b!]) {
      k.x = lakhe.x + 10;
      k.y = lakhe.y;
      step(g, (t += 50), seeded(4));
    }
    expect(g.phase).toBe("roundOver");
    expect(g.lastResult!.reason).toBe("lastKid");
    expect(g.lastResult!.winners).toEqual([c!.id]);
    expect(g.lastResult!.lines.find((l) => l.id === c!.id)!.bonus).toBe(
      DEFAULT_CONFIG.lastKidBonus,
    );
  });

  it("when time runs out every free kid wins, and kids score for time free", () => {
    const g = newGame(4, { roundSecs: 60 });
    const end = DEFAULT_CONFIG.readyMs + 60_000;
    // Nobody moves: the Lakhe stands at the start, kids far away.
    runTo(g, 50, end + 50);
    expect(g.phase).toBe("roundOver");
    expect(g.lastResult!.reason).toBe("time");
    expect(g.lastResult!.winners).toHaveLength(3);
    const line = g.lastResult!.lines.find((l) => g.lastResult!.winners.includes(l.id))!;
    expect(line.free).toBe(60);
    expect(line.bonus).toBe(DEFAULT_CONFIG.timeUpBonus);
  });

  it("kids pick up sweets for points and a fresh dash", () => {
    const g = newGame(4);
    runTo(g, 50, DEFAULT_CONFIG.readyMs + 50);
    const kid = kidsFree(g)[0]!;
    kid.dashReadyAt = 1e9;
    const s = g.sweets[0]!;
    kid.x = s.x;
    kid.y = s.y;
    step(g, DEFAULT_CONFIG.readyMs + 100, seeded(5));
    expect(kid.sweets).toBe(1);
    expect(kid.score).toBe(DEFAULT_CONFIG.sweetPoints);
    expect(kid.dashReadyAt).toBeLessThan(1e9);
  });

  it("no sweets when the host turns them off", () => {
    const g = newGame(4, { sweets: false });
    runTo(g, 50, DEFAULT_CONFIG.readyMs + 10_000);
    expect(g.sweets).toHaveLength(0);
  });

  it("dash has a cooldown", () => {
    const g = newGame(4);
    runTo(g, 50, DEFAULT_CONFIG.readyMs + 50);
    const kid = kidsFree(g)[0]!;
    const t = DEFAULT_CONFIG.readyMs + 100;
    expect(dash(g, kid.id, t)).toBe(true);
    expect(dash(g, kid.id, t + 1000)).toBe(false);
    expect(dash(g, kid.id, t + DEFAULT_CONFIG.kidDashCooldownMs)).toBe(true);
  });

  it("a whole game adds up and names a winner", () => {
    const g = newGame(4, { rounds: 3, roundSecs: 60 });
    let t = 0;
    for (let round = 0; round < 3; round++) {
      runTo(g, t + 50, (t += DEFAULT_CONFIG.readyMs + 60_100));
      expect(g.phase).toBe("roundOver");
      nextRound(g, seeded(round), (t += 50));
    }
    expect(g.phase).toBe("finished");
    const sum = summarize(g);
    expect(sum.rounds).toBe(3);
    expect(sum.standings[0]!.place).toBe(1);
    const total = g.history.flatMap((h) => h.lines).reduce((a, l) => a + l.points, 0);
    expect(g.runners.reduce((a, r) => a + r.score, 0)).toBe(total);
    expect(runnerOf(g, "0")).toBeDefined();
  });
});
