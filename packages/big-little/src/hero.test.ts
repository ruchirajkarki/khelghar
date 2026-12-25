import { describe, expect, it } from "vitest";
import { Hero, still } from "./hero";
import { BODY, type Size } from "./tuning";
import { box, F, Grid, type Shape, type World } from "./world";

const flat = (shapes: Shape[] = [], more: Partial<World> = {}): World => ({
  ground: () => 0,
  grids: [new Grid(shapes)],
  movers: [],
  waters: [],
  winds: [],
  bounds: { x0: -200, x1: 200, z0: -200, z1: 200 },
  ...more,
});
const run = (h: Hero, w: World, ticks: number, input: Partial<ReturnType<typeof still>> = {}) => {
  for (let i = 0; i < ticks; i++) h.step({ ...still(), ...input }, w);
};
const at = (size: Size, x = 0, y = 0, z = 0) => {
  const h = new Hero();
  h.place(x, y, z, size);
  return h;
};

describe("moving", () => {
  it.each([0, 1, 2] as Size[])("size %i runs, stops and jumps as tuned", (size) => {
    const w = flat();
    const h = at(size);
    run(h, w, 5);
    expect(h.mode).toBe("ground");
    run(h, w, 40, { mx: 1 });
    expect(h.speed).toBeCloseTo(BODY[size].run, 1);
    run(h, w, 40);
    expect(h.speed).toBeLessThan(0.01);
    let top = 0;
    for (let i = 0; i < 120; i++) {
      h.step({ ...still(), jump: true }, w);
      top = Math.max(top, h.y);
    }
    const want = BODY[size].jump ** 2 / 2 / BODY[size].rise;
    expect(top / want).toBeGreaterThan(0.9);
    expect(top / want).toBeLessThan(1.1);
  });

  it("keeps its speed when shrinking, and shoots through a keyhole", () => {
    // A wall with a hole 9 cm wide and 10 cm tall.
    const w = flat([
      box(10, 10.4, 0, 4, -6, -0.045),
      box(10, 10.4, 0, 4, 0.045, 6),
      box(10, 10.4, 0.1, 4, -0.045, 0.045),
    ]);
    const h = at(1);
    run(h, w, 60, { mx: 1 });
    expect(h.x).toBeLessThan(8);
    h.step({ ...still(), mx: 1, size: -1 }, w);
    expect(h.size).toBe(0);
    expect(h.speed).toBeGreaterThan(5.9);
    run(h, w, 60, { mx: 1 });
    expect(h.x).toBeGreaterThan(10.5);
  });

  it("never grows into a wall or a ceiling", () => {
    const w = flat([box(-2, 2, 1, 1.2, -2, 2), box(3, 3.2, 0, 9, -9, 9)]);
    const under = at(0);
    run(under, w, 5);
    under.step({ ...still(), size: 1 }, w);
    expect(under.size).toBe(0);
    expect(under.blocked).toBeGreaterThan(0);
    const beside = at(0, 2.95);
    run(beside, w, 5);
    beside.step({ ...still(), size: 1 }, w);
    expect(beside.size).toBe(1);
    expect(beside.x).toBeLessThan(3 - BODY[1].r + 1e-6);
  });

  it("lands like a boulder after growing in the air", () => {
    const w = flat();
    const h = at(0);
    run(h, w, 5);
    run(h, w, 12, { jump: true });
    h.step({ ...still(), jump: true, size: 1 }, w);
    expect(h.size).toBe(1);
    const all: string[] = [];
    for (let i = 0; i < 60; i++) {
      h.events.length = 0;
      h.step(still(), w);
      for (const e of h.events) if (e.type === "land") all.push(String(e.heavy));
    }
    expect(all).toContain("true");
  });

  it("climbs brick when tiny, and pulls up onto ledges when normal", () => {
    const w = flat([box(1, 2, 0, 0.8, -1, 1, F.CLIMB)]);
    const t = at(0);
    run(t, w, 170, { mx: 1 });
    expect(t.y).toBeCloseTo(0.8, 1);
    const high = flat([box(1, 4, 0, 2.6, -1, 1)]);
    const n = at(1);
    run(n, high, 20, { mx: 1 });
    run(n, high, 45, { mx: 1, jump: true });
    expect(n.y).toBeCloseTo(2.6, 1);
  });

  it("floats down when tiny, and rides rising air", () => {
    const w = flat([], { winds: [{ x: 0, z: 0, r: 0.5, y0: 0, y1: 3, ux: 0, uy: 1.2, uz: 0 }] });
    const h = at(0, 0, 0.4);
    let top = 0;
    for (let i = 0; i < 400; i++) {
      h.step({ ...still(), jump: i > 2 }, w);
      top = Math.max(top, h.y);
    }
    expect(top).toBeGreaterThan(2);
  });
});
