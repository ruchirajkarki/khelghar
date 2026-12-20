import { describe, expect, it } from "vitest";
import {
  BOARD,
  POCKETS,
  rotatePoint,
  type Side,
  STRIKER_RADIUS,
  strikerSpot,
  toLocalPoint,
} from "./board";
import { rack } from "./game";
import { type Disc, simulate } from "./physics";

const coin = (id: number, x: number, y: number, vx = 0, vy = 0): Disc => ({
  id,
  kind: "white",
  x,
  y,
  vx,
  vy,
  on: true,
});
const striker = (x: number, y: number, vx: number, vy: number): Disc => ({
  id: 0,
  kind: "striker",
  x,
  y,
  vx,
  vy,
  on: true,
});

describe("board geometry", () => {
  it("turns points round the board and back exactly", () => {
    const p = { x: 123.5, y: 601.25 };
    for (const s of [0, 1, 2, 3] as Side[]) {
      expect(toLocalPoint(rotatePoint(p, s), s)).toEqual(p);
    }
  });
  it("puts each side's striker near its own edge", () => {
    expect(strikerSpot(0, 0.5).y).toBeGreaterThan(BOARD / 2);
    expect(strikerSpot(1, 0.5).x).toBeGreaterThan(BOARD / 2);
    expect(strikerSpot(2, 0.5).y).toBeLessThan(BOARD / 2);
    expect(strikerSpot(3, 0.5).x).toBeLessThan(BOARD / 2);
  });
});

describe("physics", () => {
  it("a sliding disc slows down and stops", () => {
    const r = simulate([striker(370, 600, 0, -800)]);
    expect(r.discs[0].vy).toBe(0);
    expect(r.discs[0].y).toBeLessThan(600);
    expect(r.discs[0].y).toBeGreaterThan(STRIKER_RADIUS);
  });

  it("bounces off the frame", () => {
    const r = simulate([striker(370, 100, 0, -1500)]);
    expect(r.discs[0].y).toBeGreaterThan(STRIKER_RADIUS);
  });

  it("a straight hit passes speed to the coin", () => {
    const r = simulate([striker(370, 600, 0, -1200), coin(2, 370, 400)]);
    expect(r.firstHit).toBe(2);
    expect(r.discs[1].y).toBeLessThan(400);
  });

  it("a coin rolled into a corner drops", () => {
    const p = POCKETS[0];
    const r = simulate([coin(2, p.x + 100, p.y + 100, -600, -600)]);
    expect(r.pocketed).toEqual([2]);
    expect(r.discs[0].on).toBe(false);
  });

  it("is deterministic: the same shot gives the same result", () => {
    const start = [striker(370, 622, 30, -2600), ...rack()];
    const a = simulate(start);
    const b = simulate(start);
    expect(a).toEqual(b);
    expect(a.steps).toBeGreaterThan(100);
  });

  it("the rack has 9 white, 9 black and the queen, none overlapping", () => {
    const d = rack();
    expect(d.filter((x) => x.kind === "white")).toHaveLength(9);
    expect(d.filter((x) => x.kind === "black")).toHaveLength(9);
    expect(d.filter((x) => x.kind === "queen")).toHaveLength(1);
    for (let i = 0; i < d.length; i++)
      for (let j = i + 1; j < d.length; j++)
        expect(Math.hypot(d[i].x - d[j].x, d[i].y - d[j].y)).toBeGreaterThanOrEqual(31.8);
  });
});
