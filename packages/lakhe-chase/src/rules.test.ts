import { describe, expect, it } from "vitest";
import { distanceField, getGrid, MAPS, TILE, tileCentre } from "./map";
import { clampStick, dist, moveBody } from "./physics";
import { cleanName, NAME_MAX } from "./protocol";
import {
  canMove,
  cleanSettings,
  createGame,
  DEFAULT_CONFIG,
  dash,
  dashCooldown,
  dashProblem,
  drainEvents,
  endRound,
  type GameState,
  kidsFree,
  nextRound,
  renamePlayer,
  runnerOf,
  setStick,
  speedOf,
  startersFor,
  step,
  summarize,
  winners,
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

  it("covers stick clamping, solid-tile ejection, simultaneous final catch, speed tiers, ties and renames", () => {
    expect(cleanName(undefined)).toBe("");
    expect(cleanName("  Raju   Shakya ")).toBe("Raju Shakya");
    expect(cleanName("z".repeat(NAME_MAX + 5))).toHaveLength(NAME_MAX);

    expect(clampStick("x", null)).toEqual({ x: 0, y: 0 });
    expect(clampStick(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({ x: 0, y: 0 });
    expect(clampStick(0.05, 0.05)).toEqual({ x: 0, y: 0 });
    expect(clampStick(0.5, 0)).toEqual({ x: 0.5, y: 0 });
    const diag = clampStick(3, 4);
    expect(diag.x).toBeCloseTo(0.6, 10);
    expect(diag.y).toBeCloseTo(0.8, 10);
    expect(dist({ x: 0, y: 0 }, { x: 3, y: 4 })).toBe(5);

    // Body placed directly on a solid house tile gets pushed out into an open street and clamped in bounds.
    const grid = getGrid("bazaar");
    const solidIdx = grid.solid.findIndex((v, idx) => {
      if (!v) return false;
      const col = idx % grid.cols;
      const row = Math.floor(idx / grid.cols);
      return col > 1 && col < grid.cols - 2 && row > 1 && row < grid.rows - 2;
    });
    const centre = tileCentre(grid, solidIdx);
    const ejected = moveBody(grid, centre, 0, 0, 50, 8);
    expect(dist(ejected, centre)).toBeGreaterThan(0);
    const clamped = moveBody(grid, { x: -100, y: -100 }, -500, -500, 50, 8);
    expect(clamped.x).toBeGreaterThanOrEqual(8);
    expect(clamped.y).toBeGreaterThanOrEqual(8);

    // dashProblem, speedOf (kid vs starter Lakhe vs joined Lakhe + dashBoost), dashCooldown.
    const g = newGame(4);
    const starter = g.runners.find((r) => r.starter)!;
    const [k1, k2, k3] = kidsFree(g);
    expect(dashProblem(g, "missing", 0)).toBe("You're not in this game.");
    expect(dashProblem(g, starter.id, 100)).toBe("You can't dash right now.");
    expect(canMove(g, starter, 100)).toBe(false);
    expect(canMove(g, k1!, 100)).toBe(true);
    expect(dashCooldown(k1!, DEFAULT_CONFIG)).toBe(DEFAULT_CONFIG.kidDashCooldownMs);
    expect(dashCooldown(starter, DEFAULT_CONFIG)).toBe(DEFAULT_CONFIG.lakheDashCooldownMs);

    runTo(g, 50, DEFAULT_CONFIG.readyMs + 50);
    const t0 = DEFAULT_CONFIG.readyMs + 100;
    expect(speedOf(k1!, DEFAULT_CONFIG, t0)).toBe(DEFAULT_CONFIG.kidSpeed);
    expect(speedOf(starter, DEFAULT_CONFIG, t0)).toBe(DEFAULT_CONFIG.lakheSpeed);
    expect(dash(g, starter.id, t0)).toBe(true);
    expect(speedOf(starter, DEFAULT_CONFIG, t0 + 10)).toBe(
      DEFAULT_CONFIG.lakheSpeed * DEFAULT_CONFIG.dashBoost,
    );
    expect(dashProblem(g, starter.id, t0 + 10)).toBe("Your dash isn't ready yet.");

    // First catch creates a joined Lakhe (slower than starter); then catch remaining two kids simultaneously -> allCaught!
    k1!.x = starter.x + 5;
    k1!.y = starter.y;
    step(g, t0 + 50, seeded(7));
    expect(k1!.role).toBe("lakhe");
    expect(k1!.starter).toBe(false);
    expect(speedOf(k1!, DEFAULT_CONFIG, t0 + DEFAULT_CONFIG.maskOnMs + 100)).toBe(
      DEFAULT_CONFIG.joinedSpeed,
    );

    const tCatchAll = t0 + DEFAULT_CONFIG.maskOnMs + 200;
    k2!.x = starter.x + 4;
    k2!.y = starter.y;
    k3!.x = starter.x - 4;
    k3!.y = starter.y;
    step(g, tCatchAll, seeded(8));
    expect(g.phase).toBe("roundOver");
    expect(g.lastResult?.reason).toBe("allCaught");
    expect(g.lastResult?.winners.sort()).toEqual([k2!.id, k3!.id].sort());

    // Guards in roundOver, renamePlayer, and tied standings places.
    const historyLen = g.history.length;
    endRound(g, tCatchAll + 50, "time");
    expect(g.history).toHaveLength(historyLen);
    step(g, tCatchAll + 100, seeded(9));
    expect(g.now).toBe(tCatchAll + 100);

    renamePlayer(g, "missing", "Ghost", true);
    k1!.stickX = 1;
    renamePlayer(g, k1!.id, "NewBot", true);
    expect(k1!.name).toBe("NewBot");
    expect(k1!.isBot).toBe(true);
    expect(k1!.stickX).toBe(0);
    setStick(g, "missing", 1, 1);

    g.runners[0]!.score = 500;
    g.runners[1]!.score = 500;
    g.runners[2]!.score = 300;
    g.runners[3]!.score = 100;
    expect(winners(g)).toEqual([g.runners[0]!.id, g.runners[1]!.id]);
    expect(summarize(g).standings.map((s) => s.place)).toEqual([1, 1, 3, 4]);

    // nextRound ignores calls while chasing.
    nextRound(g, seeded(10), tCatchAll + 150);
    expect(g.phase).toBe("ready");
    const roundNow = g.round;
    nextRound(g, seeded(11), tCatchAll + 200);
    expect(g.round).toBe(roundNow);
  });
});
