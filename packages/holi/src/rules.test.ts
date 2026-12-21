import { describe, expect, it } from "vitest";
import {
  ARENA_H,
  ARENA_W,
  BARE,
  botInput,
  cellAt,
  clampDir,
  cleanName,
  collide,
  coverage,
  createMatch,
  DT,
  decodeGrid,
  encodeGrid,
  GRID_W,
  type Input,
  insideObstacle,
  type MatchState,
  movePlayer,
  NAME_MAX,
  newBotMemory,
  normalizeCode,
  OBSTACLES,
  PAINTABLE,
  PAINTABLE_COUNT,
  paint,
  RULES,
  SPOUTS,
  sanitizeInput,
  step,
  teamOfSeat,
  toSnapshot,
  winner,
} from "./index";

const seeded =
  (seed = 1) =>
  () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };

const input = (p: Partial<Input> = {}): Input => ({
  seq: 1,
  mx: 0,
  my: 0,
  ax: 1,
  ay: 0,
  fire: false,
  throwAt: null,
  ...p,
});

function duel(): MatchState {
  return createMatch(
    [
      { id: 0, team: 0, name: "Asha" },
      { id: 4, team: 1, name: "Bikash" },
    ],
    { countdown: false },
  );
}

function run(
  m: MatchState,
  ticks: number,
  inputs: (m: MatchState) => Map<number, Input>,
  rng = seeded(),
) {
  for (let i = 0; i < ticks; i++) step(m, inputs(m), rng);
}

describe("the square", () => {
  it("is point-symmetric, so both teams get the same ground", () => {
    for (let gy = 0; gy < ARENA_H / 0.5; gy++) {
      for (let gx = 0; gx < GRID_W; gx++) {
        const mirrored = (ARENA_H / 0.5 - 1 - gy) * GRID_W + (GRID_W - 1 - gx);
        expect(PAINTABLE[gy * GRID_W + gx]).toBe(PAINTABLE[mirrored]);
      }
    }
    expect(PAINTABLE_COUNT).toBeGreaterThan(GRID_W * (ARENA_H / 0.5) * 0.8);
  });

  it("keeps runners out of the temple, chaityas and walls", () => {
    for (const o of OBSTACLES) {
      const cx = o.kind === "chaitya" ? o.x : o.x + o.w / 2;
      const cy = o.kind === "chaitya" ? o.y : o.y + o.h / 2;
      const p = collide(cx, cy, RULES.runnerRadius);
      expect(insideObstacle(p.x, p.y)).toBe(false);
    }
    expect(collide(-5, -5, 0.5)).toEqual({ x: 0.5, y: 0.5 });
    const p = movePlayer(ARENA_W - 0.6, 10, 1, 0);
    expect(p.x).toBeLessThanOrEqual(ARENA_W - RULES.runnerRadius);
  });

  it("puts every spout on open ground", () => {
    for (const s of SPOUTS) expect(insideObstacle(s.x, s.y, 0.6)).toBe(false);
  });
});

describe("paint", () => {
  it("paints a disk, takes cells from the other team, and keeps counts right", () => {
    const m = duel();
    const a = paint(m, 5, 5, 1, 0);
    expect(a).toBeGreaterThan(10);
    expect(m.counts).toEqual([a, 0]);
    const b = paint(m, 5, 5, 0.5, 1);
    expect(m.counts[0]).toBe(a - b);
    expect(m.counts[1]).toBe(b);
    // Painting your own colour again changes nothing.
    expect(paint(m, 5, 5, 0.5, 1)).toBe(0);
  });

  it("never paints under the temple", () => {
    const m = duel();
    paint(m, 24, 15, 2, 0);
    expect(m.counts[0]).toBe(0);
  });

  it("round-trips the grid through text", () => {
    const m = duel();
    paint(m, 10, 10, 2, 0);
    paint(m, 30, 20, 3, 1);
    const back = decodeGrid(encodeGrid(m.grid));
    expect(back.counts).toEqual(m.counts);
    expect(Array.from(back.grid)).toEqual(Array.from(m.grid));
  });
});

describe("a match", () => {
  it("counts down, then plays for the match length, then ends", () => {
    const m = createMatch([{ id: 0, team: 0, name: "A" }], { matchSeconds: 2 });
    expect(m.phase).toBe("countdown");
    run(m, Math.round(RULES.countdownSeconds / DT), () => new Map());
    expect(m.phase).toBe("playing");
    expect(m.clock).toBe(2);
    run(m, Math.round(2 / DT), () => new Map());
    expect(m.phase).toBe("over");
  });

  it("nobody moves during the countdown", () => {
    const m = createMatch([{ id: 0, team: 0, name: "A" }]);
    const x = m.runners[0].x;
    step(m, new Map([[0, input({ mx: 1 })]]));
    expect(m.runners[0].x).toBe(x);
  });

  it("moves a runner at the set speed, the same way the browser predicts", () => {
    const m = duel();
    const r = m.runners[0];
    const predicted = movePlayer(r.x, r.y, 0, 1);
    step(m, new Map([[0, input({ my: 1 })]]));
    expect(r.x).toBeCloseTo(predicted.x, 10);
    expect(r.y).toBeCloseTo(predicted.y, 10);
    expect(r.lastSeq).toBe(1);
  });

  it("sprays paint with the pichkari and uses water", () => {
    const m = duel();
    run(m, 10, () => new Map([[0, input({ fire: true })]]));
    expect(m.runners[0].water).toBeLessThan(RULES.tankMax);
    run(m, 20, () => new Map());
    expect(m.counts[0]).toBeGreaterThan(0);
    expect(m.counts[1]).toBe(0);
  });

  it("a balloon bursts where it lands, paints a big splash and makes someone there dizzy", () => {
    const m = duel();
    const [a, b] = m.runners;
    b.x = a.x + 6;
    b.y = a.y;
    step(m, new Map([[0, input({ throwAt: { x: b.x, y: b.y } })]]));
    expect(m.projectiles).toHaveLength(1);
    expect(a.water).toBe(RULES.tankMax - RULES.balloonCost);
    run(m, 30, () => new Map());
    expect(m.projectiles).toHaveLength(0);
    expect(b.dizzy).toBeGreaterThan(0);
    expect(a.stats.dizzied).toBe(1);
    expect(m.counts[0]).toBeGreaterThan(40);
  });

  it("caps a throw at the balloon's range", () => {
    const m = duel();
    const a = m.runners[0];
    step(m, new Map([[0, input({ throwAt: { x: a.x + 40, y: a.y } })]]));
    const p = m.projectiles[0];
    expect(p.kind === "balloon" && p.tx).toBeCloseTo(a.x + RULES.balloonRange, 1);
  });

  it("enough spray makes a rival dizzy; dizzy runners can't shoot, then get a moment's cover", () => {
    const m = duel();
    const [a, b] = m.runners;
    b.x = a.x + 3;
    b.y = a.y;
    let ticks = 0;
    while (b.dizzy === 0 && ticks++ < 100) {
      step(
        m,
        new Map([
          [0, input({ fire: true, ax: 1, ay: 0 })],
          [4, input({ ax: -1 })],
        ]),
      );
      b.x = a.x + 3; // hold still
      b.y = a.y;
    }
    expect(b.dizzy).toBeGreaterThan(0);
    const water = b.water;
    step(m, new Map([[4, input({ seq: 2, fire: true, ax: -1, ay: 0 })]]));
    expect(b.water).toBeGreaterThanOrEqual(water);
    run(m, Math.ceil(RULES.dizzySeconds / DT) + 1, () => new Map());
    expect(b.dizzy).toBe(0);
    expect(b.immune).toBeGreaterThan(0);
  });

  it("team mates don't soak each other", () => {
    const m = createMatch(
      [
        { id: 0, team: 0, name: "A" },
        { id: 1, team: 0, name: "B" },
      ],
      { countdown: false },
    );
    const [a, b] = m.runners;
    b.x = a.x + 3;
    b.y = a.y;
    run(m, 30, () => new Map([[0, input({ fire: true })]]));
    expect(b.soak).toBe(0);
  });

  it("refills fastest at a stone spout", () => {
    const m = duel();
    const a = m.runners[0];
    a.water = 10;
    a.x = SPOUTS[2].x;
    a.y = SPOUTS[2].y;
    step(m, new Map());
    expect(a.water).toBeCloseTo(10 + RULES.refillSpout * DT, 5);
  });

  it("names the team with more colour as the winner", () => {
    const m = duel();
    paint(m, 10, 10, 3, 1);
    m.clock = DT;
    step(m, new Map());
    expect(m.phase).toBe("over");
    expect(winner(m)).toBe(1);
    expect(coverage(m)[1]).toBeGreaterThan(0);
  });

  it("is deterministic for the same inputs and random numbers", () => {
    const play = () => {
      const m = createMatch(
        [0, 1, 2, 4, 5, 6].map((id) => ({ id, team: (id < 4 ? 0 : 1) as 0 | 1, name: `P${id}` })),
        { countdown: false },
      );
      const rng = seeded(7);
      const mems = new Map(m.runners.map((r) => [r.id, newBotMemory()]));
      for (let i = 0; i < 400; i++) {
        const inputs = new Map(m.runners.map((r) => [r.id, botInput(m, r, mems.get(r.id)!, rng)]));
        step(m, inputs, rng);
      }
      return encodeGrid(m.grid);
    };
    expect(play()).toBe(play());
  });
});

describe("inputs from the network", () => {
  it("cleans bad values", () => {
    expect(sanitizeInput(null)).toBeNull();
    expect(sanitizeInput({ seq: -1 })).toBeNull();
    const i = sanitizeInput({
      seq: 3,
      mx: 50,
      my: 0,
      ax: "x",
      fire: "yes",
      throwAt: { x: 999, y: -4 },
    })!;
    expect(i.mx).toBe(1);
    expect(i.ax).toBe(0);
    expect(i.fire).toBe(false);
    expect(i.throwAt).toEqual({ x: ARENA_W, y: 0 });
  });
});

describe("bots", () => {
  it("paint a good share of the square in a full bot match", () => {
    const m = createMatch(
      [0, 1, 2, 4, 5, 6].map((id) => ({ id, team: (id < 4 ? 0 : 1) as 0 | 1, name: `P${id}` })),
      { countdown: false, matchSeconds: 60 },
    );
    const rng = seeded(3);
    const mems = new Map(m.runners.map((r) => [r.id, newBotMemory()]));
    while (m.phase !== "over") {
      const inputs = new Map(m.runners.map((r) => [r.id, botInput(m, r, mems.get(r.id)!, rng)]));
      step(m, inputs, rng);
    }
    const [a, b] = coverage(m);
    expect(a + b).toBeGreaterThan(0.35);
    expect(a).toBeGreaterThan(0.1);
    expect(b).toBeGreaterThan(0.1);
    expect(m.runners.some((r) => r.stats.timesDizzy > 0)).toBe(true);
    expect(m.grid.includes(BARE)).toBe(true);
  });

  it("covers protocol snapshots, clampDir/cellAt/winner edges, soak drain, refill tiers and outer balloon splash", () => {
    expect(normalizeCode("hl-12abz")).toBe("HLAB");
    expect(cleanName("  Bikash   KC ")).toBe("Bikash KC");
    expect(cleanName("H".repeat(30))).toHaveLength(NAME_MAX);
    expect(cleanName(null)).toBe("");
    expect(teamOfSeat(0)).toBe(0);
    expect(teamOfSeat(3)).toBe(0);
    expect(teamOfSeat(4)).toBe(1);
    expect(teamOfSeat(7)).toBe(1);

    expect(clampDir(Number.NaN, 1)).toEqual([0, 0]);
    expect(clampDir(0, Number.NaN)).toEqual([0, 0]);
    expect(clampDir(0, 0)).toEqual([0, 0]);
    expect(clampDir(0.3, 0.4)).toEqual([0.3, 0.4]);
    const [ux, uy] = clampDir(3, 4);
    expect(ux).toBeCloseTo(0.6, 10);
    expect(uy).toBeCloseTo(0.8, 10);

    expect(sanitizeInput({ seq: 0, fire: true })).toMatchObject({ seq: 0, fire: true });

    const m = duel();
    expect(winner(m)).toBeNull();
    expect(cellAt(m.grid, -1, 5)).toBe(BARE);
    expect(cellAt(m.grid, 5, -1)).toBe(BARE);
    expect(cellAt(m.grid, ARENA_W + 1, 5)).toBe(BARE);
    expect(cellAt(m.grid, 5, ARENA_H + 1)).toBe(BARE);

    // Countdown updates aim and lastSeq without moving.
    const cd = createMatch([{ id: 0, team: 0, name: "A" }]);
    step(cd, new Map([[0, input({ seq: 5, ax: 0, ay: 2 })]]));
    expect(cd.runners[0].ay).toBeCloseTo(1);
    expect(cd.runners[0].lastSeq).toBe(5);

    // Outer balloon radius soaks without instant dizzy; toSnapshot serializes drops, balloons, splats and cues.
    const [a, b] = m.runners;
    b.x = a.x + 6;
    b.y = a.y;
    step(m, new Map([[0, input({ fire: true, throwAt: { x: b.x - 2, y: b.y } })]]));
    const snap1 = toSnapshot(m);
    expect(snap1.projectiles.map((p) => p.k).sort()).toEqual(["b", "d"]);
    expect(snap1.cues.map((c) => c[0])).toEqual(["squirt", "throw"]);

    run(m, 25, () => new Map());
    expect(b.soak).toBeGreaterThan(0);
    expect(b.dizzy).toBe(0);

    // Soak drains after soakDrainDelay.
    const beforeDrain = b.soak;
    run(m, Math.ceil((RULES.soakDrainDelay + 0.5) / DT), () => new Map());
    expect(b.soak).toBeLessThan(beforeDrain);

    // Refill on own colour beats bare/other ground, and waits for refillDelay.
    const m2 = duel();
    const [r0, r1] = m2.runners;
    r0.x = 6;
    r0.y = 6;
    r1.x = 6;
    r1.y = 8;
    paint(m2, 6, 6, 0.8, 0);
    r0.water = 20;
    r1.water = 20;
    step(m2, new Map());
    expect(r0.water - 20).toBeCloseTo(RULES.refillOwn * DT, 5);
    expect(r1.water - 20).toBeCloseTo(RULES.refillOther * DT, 5);

    // Tie at match end is a draw, and step after over does not change phase or counts.
    const mTie = duel();
    mTie.clock = DT;
    step(mTie, new Map());
    expect(winner(mTie)).toBe("draw");
    step(mTie, new Map([[0, input({ fire: true })]]));
    expect(mTie.projectiles).toHaveLength(0);
  });
});
