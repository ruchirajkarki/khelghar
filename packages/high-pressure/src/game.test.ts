import { describe, expect, it } from "vitest";
import { Build } from "./build";
import { DT, Game, type Input, idle } from "./game";
import type { Place } from "./place";
import { bakery } from "./places/bakery";
import { theatre } from "./places/theatre";
import { flat, len } from "./vec";

/** A bare yard to try things in. */
function yard(more?: (b: Build) => void): Place {
  const b = new Build("yard", "Yard", "", {
    sky: "day",
    lo: [-30, 0, -30],
    hi: [30, 40, 30],
    start: [0, 0.1, 0],
    par: 60,
    keep: 0.5,
  });
  b.box("stone", [-30, -1, -30], [30, 0, 30]);
  b.hydrant(-4, 0, 0, 60);
  b.track([-20, 0, 20], [20, 0, 20]);
  // Something far off to keep the call open.
  b.box("planks", [25, 0, 25], [27, 1, 27], { fuel: "wood" });
  b.fire(26, 1, 26, 1.5);
  more?.(b);
  return b.done();
}
const go = (g: Game, seconds: number, input: Partial<Input> = {}) => {
  const i = { ...idle(), ...input };
  const seen: string[] = [];
  for (let n = 0; n < seconds / DT; n++) {
    g.step(i);
    for (const e of g.events) seen.push(e.do);
    g.events.length = 0;
  }
  return seen;
};

describe("the hose", () => {
  it("lifts you when it points down, and drops you when it stops", () => {
    const g = new Game(yard());
    go(g, 0.3);
    expect(g.grounded).toBe(true);
    go(g, 1.2, { fly: true });
    const top = g.p.y;
    expect(top).toBeGreaterThan(3);
    go(g, 3);
    expect(g.p.y).toBeLessThan(0.2);
  });

  it("leans the way the stick goes, as the camera sees it", () => {
    const g = new Game(yard());
    // Looking along -x: forward is -x.
    go(g, 1.5, { fly: true, y: 1, yaw: Math.PI / 2 });
    expect(g.p.x).toBeLessThan(-3);
    expect(Math.abs(g.p.z)).toBeLessThan(0.6);
  });

  it("kicks you back when you spray, hardest in the air", () => {
    const g = new Game(yard());
    go(g, 0.3);
    go(g, 0.8, { spray: true });
    const slid = g.p.z;
    expect(slid).toBeGreaterThan(0.1);
    const h = new Game(yard());
    go(h, 0.9, { fly: true });
    const from = h.p.z;
    go(h, 0.8, { spray: true });
    expect(h.p.z - from).toBeGreaterThan(slid);
  });

  it("runs short in the air and comes back on the ground", () => {
    const g = new Game(yard());
    go(g, 2.6, { fly: true });
    expect(g.pressure).toBeLessThan(0.35);
    go(g, 4);
    expect(g.pressure).toBe(1);
  });

  it("gets away from you if you let it whirl too long", () => {
    const g = new Game(yard());
    go(g, 0.2);
    expect(go(g, 2.6, { whirl: true })).toContain("thrash");
  });

  it("bends round corners, and pulls you up when it runs out", () => {
    const p = yard((b) => {
      b.box("brick", [-2, 0, 3], [8, 30, 4]);
    });
    p.hydrants[0].hose = 16;
    const g = new Game(p);
    go(g, 1.6, { x: 1, y: 0 });
    go(g, 1.2, { x: 0, y: -1 });
    go(g, 1.6, { x: -1, y: 0 });
    expect(g.hose.bends.length).toBeGreaterThan(1);
    expect(g.hose.out).toBeLessThan(17);
    const q = new Game(p);
    go(q, 6, { x: 1 });
    expect(flat(q.p, p.hydrants[0].at)).toBeLessThan(16.6);
  });

  it("joins the next hydrant when you touch it", () => {
    const g = new Game(yard((b) => b.hydrant(6, 0, 0, 40)));
    expect(go(g, 1.4, { x: 1 })).toContain("couple");
    expect(g.hydrant).toBe(1);
  });
});

describe("fire", () => {
  const stack = (b: Build) => {
    b.box("planks", [-1, 0, -7], [1, 1, -5], { fuel: "wood" });
    b.fire(0, 0.8, -5, 1.6);
  };
  const near = (g: Game) => g.fire.spots.filter((s) => s.p.z < 0);

  it("goes out under the jet", () => {
    const g = new Game(yard(stack));
    expect(near(g).some((s) => s.flame > 0)).toBe(true);
    go(g, 0.2);
    // The front of the stack, from in front of it.
    go(g, 1.6, { spray: true, pitch: -0.12, y: 0.4 });
    expect(
      near(g)
        .filter((s) => s.n.z > 0.5)
        .every((s) => s.flame === 0),
    ).toBe(true);
  });

  it("comes back from hot embers, but not from soaked ones", () => {
    const g = new Game(yard(stack));
    const spots = near(g).filter((s) => s.flame > 0);
    for (const s of near(g)) {
      s.flame = 0;
      s.heat = 0.8;
      s.wet = 0;
      s.burnt = spots.includes(s);
    }
    go(g, 12);
    expect(near(g).some((s) => s.flame > 0)).toBe(true);
    const h = new Game(yard(stack));
    for (const s of near(h)) {
      s.flame = 0;
      s.heat = 0.6;
      s.wet = 1;
    }
    go(h, 12);
    expect(near(h).some((s) => s.flame > 0)).toBe(false);
  });

  it("water only stirs burning oil; foam puts it out", () => {
    const oil = (b: Build) => {
      b.box("steel", [-1.5, 0, -7], [1.5, 0.05, -4.5], { fuel: "oil", burns: "Y" });
      b.fire(0, 0, -5.6, 3);
    };
    const g = new Game(yard(oil));
    go(g, 3, { spray: true, pitch: -0.2, y: 0.5 });
    expect(near(g).some((s) => s.flame > 0.5)).toBe(true);
    const h = new Game(yard(oil));
    h.foam = 40;
    go(h, 4, { spray: true, pitch: -0.2, y: 0.5 });
    expect(near(h).reduce((a, s) => a + s.flame, 0)).toBeLessThan(
      near(g).reduce((a, s) => a + s.flame, 0) * 0.5,
    );
  });

  it("spreads upwards faster than down", () => {
    const wall = (y0: number, y1: number) =>
      yard((b) => {
        b.box("planks", [-1, 0, -6], [1, 9, -5.6], { fuel: "wood", burns: "Z" });
        b.fire(0, (y0 + y1) / 2, -5.6, 0.9);
      });
    const g = new Game(wall(4, 5));
    go(g, 26);
    const lit = near(g).filter((s) => s.burnt);
    const up = Math.max(...lit.map((s) => s.p.y)) - 4.5;
    const down = 4.5 - Math.min(...lit.map((s) => s.p.y));
    expect(up).toBeGreaterThan(down);
  });

  it("burns your trousers if you stand in it, and nothing worse", () => {
    const g = new Game(yard(stack));
    g.p.z = -4.4;
    const seen: string[] = [];
    for (let i = 0; i < 40 && !seen.includes("yow"); i++) {
      g.p.x = 0;
      g.p.z = -4.4;
      g.p.y = 0;
      seen.push(...go(g, 0.1));
    }
    expect(seen).toContain("yow");
    expect(g.phase).toBe("play");
  });

  it("shells go up when their fuse runs out, unless they are wetted", () => {
    const shell = (b: Build) =>
      b.place.shells.push({ at: { x: 0, y: 1, z: -6 }, fuse: 2, power: 1, colour: "#ff0000" });
    const g = new Game(yard((b) => void shell(b)));
    g.fire.light(g.shells[0].spot, 1);
    expect(go(g, 3)).toContain("bang");
    const h = new Game(yard((b) => void shell(b)));
    h.fire.light(h.shells[0].spot, 0.6);
    expect(go(h, 3, { spray: true, pitch: -0.05 })).not.toContain("bang");
  });
});

describe("people", () => {
  const someone = (b: Build) =>
    b.place.folk.push({ kind: "granny", at: { x: 3, y: 0, z: 0 }, name: "Gran", calls: [] });

  it("are picked up by reaching them and handed over at the blanket", () => {
    const g = new Game(yard((b) => void someone(b)));
    expect(go(g, 0.9, { x: 1 })).toContain("grab");
    expect(g.held.length).toBe(1);
    const seen = go(g, 4.5, { y: -1 });
    expect(seen).toContain("safe");
    expect(g.waiting().length).toBe(0);
  });

  it("can be thrown, and the blanket runs to catch them", () => {
    const g = new Game(yard((b) => void someone(b)));
    go(g, 0.9, { x: 1 });
    go(g, 1.7, { y: -1 });
    expect(g.held.length).toBe(1);
    const seen = go(g, 0.1, { toss: true, yaw: Math.PI, pitch: 0.2 });
    expect(seen).toContain("toss");
    expect(go(g, 3, { yaw: Math.PI })).toContain("caught");
    expect(g.catches).toBe(1);
  });

  it("get themselves out, cross, when they've had enough: nobody is hurt", () => {
    const g = new Game(
      yard((b) => {
        someone(b);
        b.box("planks", [2, 0, 1], [4, 1, 2.4], { fuel: "wood" });
        b.fire(3, 1, 1.4, 2);
      }),
    );
    const f = g.folk[0];
    f.nerve = 0.05;
    // Keep well away.
    go(g, 1, { x: -1 });
    expect(go(g, 20)).toContain("cross");
    expect(f.out).toBe(true);
    expect(g.result().cross).toBe(1);
  });

  it("bounces you too", () => {
    const g = new Game(yard());
    g.p.x = g.crew.p.x;
    g.p.z = g.crew.p.z;
    g.p.y = 7;
    expect(go(g, 1.2)).toContain("bounce");
    expect(g.v.y > 0 || g.p.y > 2).toBe(true);
  });

  it("the pianist comes once the piano is out", () => {
    const g = new Game(theatre());
    const m = g.folk.find((f) => f.def.kind === "pianist")!;
    const piano = g.shoves[0];
    expect(m.content).toBe(false);
    piano.v.x = 6;
    for (let i = 0; i < 1200 && !piano.home; i++) {
      piano.v.x = 3;
      go(g, DT);
    }
    expect(piano.home).toBe(true);
    expect(m.content).toBe(true);
  });
});

describe("the place", () => {
  it("weak floors fall when they are flooded, and put out what is below", () => {
    const g = new Game(
      yard((b) => {
        b.box("planks", [-3, 4, -9], [3, 4.2, -4], { name: "loft" });
        b.place.weak.push({ solid: "loft", holds: 20 });
        b.box("planks", [-2, 0, -8], [2, 0.6, -6], { fuel: "wood" });
        b.fire(0, 0.6, -7, 2);
      }),
    );
    const w = g.weak[0];
    g.p.y = 4.3;
    g.p.z = -5;
    const seen = go(g, 1.2, { spray: true, pitch: -0.7 });
    expect(seen).toContain("groan");
    expect(w.fell).toBe(true);
    expect(g.fire.spots.filter((s) => s.p.z < 0 && s.flame > 0).length).toBe(0);
  });

  it("glass breaks when you fly through it", () => {
    const g = new Game(
      yard((b) => b.wall("brick", [-4, -4], [4, -4], 0, 5, [{ at: 4, wide: 2, low: 0, tall: 3 }])),
    );
    expect(go(g, 1.4, { y: 1 })).toContain("smash");
    expect(g.p.z).toBeLessThan(-4);
  });

  it("wheels turn under the jet", () => {
    const g = new Game(
      yard((b) =>
        b.place.wheels.push({
          at: { x: 0, y: 1.4, z: -5 },
          yaw: 0,
          hint: "",
          job: { do: "sprinkler", lo: { x: -2, y: 0, z: -9 }, hi: { x: 2, y: 2, z: -6 } },
        }),
      ),
    );
    expect(go(g, 2, { spray: true, pitch: 0.0 })).toContain("wheel");
  });

  it("fishes you out and puts you back in about a second", () => {
    const g = new Game(yard());
    g.p.x = 80;
    const seen = go(g, 1.2);
    expect(seen).toContain("fell");
    expect(seen).toContain("again");
    expect(flat(g.p, g.place.hydrants[0].at)).toBeLessThan(3);
  });

  it("is lost only when almost nothing is left", () => {
    const g = new Game(bakery());
    expect(g.fire.standing()).toBe(1);
    for (const s of g.fire.spots) s.left *= 0.02;
    expect(go(g, 0.3)).toContain("lost");
    expect(g.result().brass).toBe(0);
  });

  it("plays the same twice", () => {
    const run = () => {
      const g = new Game(bakery());
      go(g, 2, { fly: true, y: 1, yaw: -1.2 });
      go(g, 2, { spray: true, yaw: -0.4, x: 0.3 });
      return [g.p.x, g.p.y, g.p.z, len(g.v), g.fire.standing(), g.fire.burning];
    };
    expect(run()).toEqual(run());
  });
});
