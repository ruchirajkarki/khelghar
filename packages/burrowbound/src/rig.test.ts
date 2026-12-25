import { describe, expect, it } from "vitest";
import {
  ball,
  dist,
  Flow,
  Game,
  Ground,
  hurt,
  IDLE,
  type Input,
  LOOSE,
  len,
  lookAlong,
  MAT,
  type Mat,
  newChase,
  newRig,
  norm,
  type Plan,
  RIG,
  type RigEvent,
  solid,
  steerTo,
  stepChase,
  stepRig,
  storyFrom,
  sub,
  TICK,
  type V3,
} from "./index";

const plan = (mat: Mat = MAT.loam, features: Plan["features"] = []): Plan => ({
  seed: 5,
  radius: 200,
  land: () => 0,
  layer: () => mat,
  features,
});
function run(
  p: Plan,
  from: V3,
  look: V3,
  seconds: number,
  drive: (t: number) => Partial<Input>,
  set?: (r: ReturnType<typeof newRig>) => void,
) {
  const g = new Ground(p);
  const flow = new Flow(g);
  const rig = newRig(from, lookAlong(look, norm(from)));
  set?.(rig);
  const events: RigEvent[] = [];
  for (let i = 0; i < seconds * 60; i++)
    stepRig(rig, g, flow, { ...IDLE, ...drive(i / 60) }, TICK, events);
  return { rig, g, events };
}

describe("the machine", () => {
  it("digs in any direction at the speed of the ground", () => {
    for (const look of [
      [0, -1, 0],
      [0, 1, 0],
      [1, 0, 0],
      [0.5, 0.5, -0.7],
    ] as V3[]) {
      const { rig } = run(plan(), [0, 120, 0], look, 3, () => ({ go: true }));
      const way = dist(rig.p, [0, 120, 0]);
      expect(way).toBeGreaterThan(14);
      expect(way).toBeLessThan(24);
      expect(rig.cutting).toBe(MAT.loam);
    }
  });

  it("is quicker, hotter and boils over when driven hard", () => {
    const soft = run(plan(MAT.slate), [0, 120, 0], [1, 0, 0], 4, () => ({ go: true }));
    const hard = run(plan(MAT.slate), [0, 120, 0], [1, 0, 0], 4, () => ({ hard: true }));
    expect(hard.rig.p[0]).toBeGreaterThan(soft.rig.p[0] * 1.35);
    expect(hard.rig.heat).toBeGreaterThan(soft.rig.heat + 25);
    const long = run(plan(MAT.slate), [0, 120, 0], [1, 0, 0], 9, () => ({ hard: true }));
    expect(long.events.some((e) => e.kind === "vent")).toBe(true);
  });

  it("stays where it is in its own tunnel, even straight up and down", () => {
    const { rig } = run(plan(), [0, 120, 0], [0, 1, 0], 5, (t) => ({ go: t < 2 }));
    expect(len(rig.v)).toBeLessThan(0.5);
    expect(rig.p[1]).toBeGreaterThan(130);
  });

  it("falls in a cave and stands on its floor", () => {
    const { rig, g } = run(
      plan(MAT.loam, [{ op: "cave", s: ball([0, 120, 0], 16) }]),
      [0, 128, 0],
      [1, 0, 0],
      5,
      () => ({}),
    );
    expect(rig.p[1]).toBeLessThan(108);
    expect(rig.down).toBe(true);
    expect(g.solid(rig.p)).toBeLessThan(-0.8);
  });

  it("floats at the middle and flies on its exhaust", () => {
    const cave = plan(MAT.loam, [{ op: "cave", s: ball([0, 0, 0], 28) }]);
    const still = run(cave, [0, 10, 0], [1, 0, 0], 3, () => ({}));
    expect(dist(still.rig.p, [0, 10, 0])).toBeLessThan(3);
    const fly = run(cave, [0, 10, 0], [1, 0, 0], 3, () => ({ go: true }));
    expect(fly.rig.p[0]).toBeGreaterThan(7);
  });

  it("turns towards where it is steered", () => {
    const goal: V3 = [40, 90, 30];
    const g = new Ground(plan());
    const flow = new Flow(g);
    const rig = newRig([0, 120, 0], lookAlong([-1, 0, 0], [0, 1, 0]));
    let near = 999;
    for (let i = 0; i < 60 * 20; i++) {
      stepRig(
        rig,
        g,
        flow,
        { ...IDLE, go: true, steer: steerTo(rig, norm(sub(goal, rig.p))) },
        TICK,
        [],
      );
      near = Math.min(near, dist(rig.p, goal));
    }
    expect(near).toBeLessThan(3);
  });

  it("can't cut the builders' plate, and backs away from it freely", () => {
    const room = plan(MAT.plate, [{ op: "cave", s: ball([0, 120, 0], 7) }]);
    const { rig, events } = run(room, [0, 116, 0], [1, 0, 0], 3, () => ({ go: true }));
    expect(rig.p[0]).toBeGreaterThan(2);
    expect(rig.p[0]).toBeLessThan(6.5);
    expect(events.length).toBeGreaterThan(0);
    const { rig: free } = run(room, [0, 116, 0], [1, 0, 0], 6, (t) => ({ go: t < 3, back: t > 3 }));
    expect(free.p[0]).toBeLessThan(rig.p[0] - 1.5);
  });

  it("limps rather than stops with an empty tank", () => {
    const { rig } = run(
      plan(),
      [0, 120, 0],
      [1, 0, 0],
      4,
      () => ({ go: true }),
      (r) => {
        r.fuel = 0;
      },
    );
    expect(rig.p[0]).toBeGreaterThan(8);
  });

  it("drowns slowly and burns quickly", () => {
    const wet = plan(MAT.loam, [
      { op: "cave", s: ball([0, 120, 0], 10) },
      { op: "pool", s: ball([0, 120, 0], 12), kind: LOOSE.water, level: 140 },
    ]);
    const a = run(wet, [0, 115, 0], [1, 0, 0], RIG.breath - 3, () => ({}));
    expect(a.rig.hull).toBe(100);
    const b = run(wet, [0, 115, 0], [1, 0, 0], RIG.breath + 6, () => ({}));
    expect(b.rig.hull).toBeLessThan(70);
    const hot = plan(MAT.loam, [
      { op: "cave", s: ball([0, 120, 0], 10) },
      { op: "pool", s: ball([0, 120, 0], 12), kind: LOOSE.lava, level: 118 },
    ]);
    const c = run(hot, [0, 119, 0], [1, 0, 0], 3, () => ({}));
    expect(c.rig.hull).toBeLessThan(70);
  });

  it("smashes what stands in the way", () => {
    const g = new Ground(plan(MAT.loam, [{ op: "cave", s: ball([0, 120, 0], 16) }]));
    const flow = new Flow(g);
    const rig = newRig([-6, 108, 0], lookAlong([1, 0, 0], [0, 1, 0]));
    const post = solid({
      id: "p",
      model: "column",
      at: [4, 104, 0],
      s: { k: "tube", a: [4, 104, 0], b: [4, 118, 0], r: 1.2 },
      mat: MAT.brick,
      hp: 0.8,
    });
    for (let i = 0; i < 60 * 5 && post.hp > 0; i++)
      stepRig(rig, g, flow, { ...IDLE, go: true }, TICK, [], 0, [post]);
    expect(post.hp).toBeLessThanOrEqual(0);
  });

  it("is hurt by blows and mends when left alone", () => {
    const { rig } = run(
      plan(),
      [0, 120, 0],
      [1, 0, 0],
      12,
      () => ({}),
      (r) => hurt(r, 50),
    );
    expect(rig.hull).toBeGreaterThan(55);
    expect(rig.hull).toBeLessThan(80);
  });
});

describe("the camera", () => {
  it("is never inside the ground, nor has ground in front of the machine", () => {
    const g = new Game(storyFrom(1));
    const c = newChase(g);
    let inside = 0;
    let frames = 0;
    for (let i = 0; i < 60 * 30; i++) {
      // Weave about, to make it swing.
      const t = i / 60;
      g.advance({ ...IDLE, go: true, steer: [Math.sin(t * 0.9), Math.sin(t * 0.6) * 0.8] });
      g.events.length = 0;
      if (g.towing > 0) continue;
      stepChase(c, g, TICK, { back: 9.5, calm: false });
      frames++;
      if (g.ground.solid(c.eye) > -0.2) inside++;
      expect(dist(c.eye, g.rig.p)).toBeLessThan(18);
    }
    expect(inside / frames).toBeLessThan(0.01);
  });
});
