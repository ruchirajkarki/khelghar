import { describe, expect, it } from "vitest";
import type { Mat } from "./index";
import {
  add,
  at,
  ball,
  blockKey,
  buildSkin,
  CELL,
  Flow,
  frameAt,
  Ground,
  LOOSE,
  lookAlong,
  MAT,
  mul,
  norm,
  type Plan,
  rotate,
  SPAN,
  type V3,
} from "./index";

const plan = (features: Plan["features"] = [], mat: Mat = MAT.loam): Plan => ({
  seed: 5,
  radius: 200,
  land: () => 0,
  layer: () => mat,
  features,
});
const blocksRound = (p: V3) =>
  p.map((x) => Math.floor((x / CELL + SPAN / 2) / 16)) as [number, number, number];

describe("ground", () => {
  it("is ground below the surface and air above it", () => {
    const g = new Ground(plan());
    expect(g.sample(0, 190, 0)).toBeGreaterThan(2);
    expect(g.sample(0, 204, 0)).toBeLessThan(-2);
    expect(Math.abs(g.sample(0, 200, 0))).toBeLessThan(0.7);
  });

  it("carves a round hole you can see through, and says how much came out", () => {
    const g = new Ground(plan());
    const out = g.carve([0, 170, 0], [20, 170, 0], 2.5);
    expect(out).toBeGreaterThan(120);
    for (let x = 0; x <= 20; x += 2) expect(g.sample(x, 170, 0)).toBeLessThan(-1.2);
    expect(g.sample(10, 174, 0)).toBeGreaterThan(0.5);
    expect(g.ray([1, 170, 0], [1, 0, 0], 40)).toBeGreaterThan(19);
  });

  it("leaves the builders' plate alone", () => {
    const g = new Ground(plan([], MAT.plate));
    g.carve([0, 100, 0], [10, 100, 0], 2.5);
    expect(g.sample(5, 100, 0)).toBeGreaterThan(2);
    g.carve([0, 100, 0], [10, 100, 0], 2.5, true);
    expect(g.sample(5, 100, 0)).toBeLessThan(-1);
  });

  it("comes back to how it was from a snapshot", () => {
    const g = new Ground(plan());
    g.carve([0, 150, 0], [0, 150, 0], 3);
    const keep = g.snapshot();
    g.carve([0, 130, 0], [30, 130, 0], 3);
    g.fill([0, 150, 0], 3, MAT.rubble);
    g.restore(keep);
    expect(g.sample(0, 150, 0)).toBeLessThan(-1.5);
    expect(g.sample(20, 130, 0)).toBeGreaterThan(2);
  });

  it("points out of the ground", () => {
    const g = new Ground(plan());
    const n = g.outward([0, 200, 0]);
    expect(n[1]).toBeGreaterThan(0.95);
  });
});

describe("surface", () => {
  it("wraps a cave in a skin whose faces look into the open", () => {
    const c: V3 = [10, 120, 10];
    const g = new Ground(plan([{ op: "cave", s: ball(c, 8) }]));
    const [x, y, z] = blocksRound(c);
    let faces = 0;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const w = g.window(blockKey(x + i, y + j, z + k));
          if (!w) continue;
          const s = buildSkin(w);
          if (!s.ground) continue;
          const { position: p, index, normal } = s.ground;
          for (let t = 0; t < index.length; t += 3) {
            const v = [0, 1, 2].map((q) => {
              const o = index[t + q] * 3;
              return [p[o] + s.origin[0], p[o + 1] + s.origin[1], p[o + 2] + s.origin[2]] as V3;
            });
            const a = add(v[1], mul(v[0], -1));
            const b = add(v[2], mul(v[0], -1));
            const n: V3 = [
              a[1] * b[2] - a[2] * b[1],
              a[2] * b[0] - a[0] * b[2],
              a[0] * b[1] - a[1] * b[0],
            ];
            const into = norm(add(c, mul(v[0], -1)));
            expect(n[0] * into[0] + n[1] * into[1] + n[2] * into[2]).toBeGreaterThan(-0.05);
            const o = index[t] * 4;
            expect(
              (normal[o] * into[0] + normal[o + 1] * into[1] + normal[o + 2] * into[2]) / 127,
            ).toBeGreaterThan(0.3);
            // And it lies on the ball.
            const r = Math.hypot(v[0][0] - c[0], v[0][1] - c[1], v[0][2] - c[2]);
            expect(Math.abs(r - 8)).toBeLessThan(0.6);
            faces++;
          }
        }
    expect(faces).toBeGreaterThan(600);
  });
});

describe("water, lava and sand", () => {
  const cave = (dir: V3, kind: 1 | 2) => {
    const c = mul(norm(dir), 120);
    const f = frameAt(c);
    const low = at(c, f, 4, -26, 0);
    const g = new Ground(
      plan([
        { op: "cave", s: ball(c, 7, 5, 7) },
        { op: "cave", s: ball(low, 9, 6, 9) },
        { op: "pool", s: ball(c, 9), kind, level: 121 },
      ]),
    );
    return { g, c, low, f, flow: new Flow(g) };
  };

  // Down is a different way at every place: try straight, slanting and sideways.
  it.each([[[0, 1, 0]], [[1, 1, 1]], [[-1, 0.2, 0.4]]] as [V3][])(
    "drains through a hole towards the middle of the planet, at %j",
    (dir) => {
      const { g, c, low, f, flow } = cave(dir, LOOSE.water);
      const before = flow.amount(c, 11, LOOSE.water);
      expect(before).toBeGreaterThan(200);
      expect(flow.amount(low, 11, LOOSE.water)).toBe(0);
      g.carve(at(c, f, 1, -2, 0), low, 2.5);
      for (let i = 0; i < 700; i++) flow.step();
      const above = flow.amount(c, 9, LOOSE.water);
      expect(above).toBeLessThan(before * 0.2);
      // None of it is lost or made on the way, but for the last damp.
      const all = flow.amount(at(c, f, 2, -14, 0), 32, LOOSE.water);
      expect(all).toBeGreaterThan(before * 0.93);
      expect(all).toBeLessThan(before * 1.02);
    },
  );

  it("stays put until something disturbs it", () => {
    const { flow } = cave([0, 1, 0], LOOSE.water);
    for (let i = 0; i < 10; i++) flow.step();
    expect(flow.busy).toBe(0);
  });

  it("turns lava to stone and itself to steam", () => {
    const { g, c, f, flow } = cave([0, 1, 0], LOOSE.lava);
    const lava = flow.amount(c, 11, LOOSE.lava);
    g.pour(at(c, f, 0, 2.5, 0), 3, LOOSE.water);
    let steam = 0;
    for (let i = 0; i < 200; i++) {
      flow.step();
      steam += flow.steam.length;
      flow.steam.length = 0;
    }
    expect(steam).toBeGreaterThan(5);
    expect(flow.amount(c, 11, LOOSE.lava)).toBeLessThan(lava);
    const column = Array.from({ length: 16 }, (_, i) => g.matAt(at(c, f, 0, 4 - i * 0.6, 0)));
    expect(column).toContain(MAT.basalt);
  });

  it("lets sand run out of a roof and pile up", () => {
    const c: V3 = [0, 120, 0];
    const g = new Ground(
      plan([
        { op: "mat", s: ball([0, 130, 0], 6), mat: MAT.sand },
        { op: "cave", s: ball(c, 6) },
      ]),
    );
    const flow = new Flow(g);
    g.carve([0, 122, 0], [0, 128, 0], 2);
    for (let i = 0; i < 300; i++) flow.step();
    const floor = g.ray([0, 120, 0], [0, -1, 0], 12);
    expect(floor).toBeLessThan(5.4);
    expect(flow.amount(c, 8, LOOSE.sand)).toBeGreaterThan(20);
  });

  it("freezes hard enough to stand on", () => {
    const { g, c, flow } = cave([0, 1, 0], LOOSE.water);
    expect(flow.amount(c, 4, LOOSE.water)).toBeGreaterThan(20);
    g.fill(c, 3.6, MAT.ice, LOOSE.water);
    expect(g.solid(c)).toBeGreaterThan(0.5);
    expect(g.matAt(c)).toBe(MAT.ice);
  });
});

describe("turning", () => {
  it("looks along a line the right way up", () => {
    const q = lookAlong([1, 0, 0], [0, 1, 0]);
    expect(rotate(q, [0, 0, -1])[0]).toBeCloseTo(1);
    expect(rotate(q, [0, 1, 0])[1]).toBeCloseTo(1);
  });
});
