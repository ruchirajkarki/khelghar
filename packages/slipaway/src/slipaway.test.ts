import { describe, expect, it, vi } from "vitest";
import { building } from "./building";
import { Camera, CLOSE } from "./camera";
import { errandNumber, errandScore, makeErrand, nepalDay, PAR } from "./errand";
import { Night } from "./night";
import { BODY, type Input, idle, Octo, STEP } from "./octo";
import { fresh, readNight, readProgress } from "./save";
import { type SolidDef, touch, World } from "./solids";
import { carry, dist, len, type V3, v3 } from "./vec";

// Whole rooms are simulated here; a busy machine needs longer than five seconds.
vi.setConfig({ testTimeout: 60_000 });

const box = (
  at: [number, number, number],
  half: [number, number, number],
  x: Partial<SolidDef> = {},
): SolidDef => ({ shape: "box", at, half, mat: 0, area: "hall", ...x });
/** An empty room, 8 x 3 x 8, with its floor at 0. */
const ROOM = [
  box([0, -0.1, 0], [4.2, 0.1, 4.2]),
  box([0, 3.1, 0], [4.2, 0.1, 4.2]),
  box([-4.1, 1.5, 0], [0.1, 1.6, 4.2]),
  box([4.1, 1.5, 0], [0.1, 1.6, 4.2]),
  box([0, 1.5, -4.1], [4.2, 1.6, 0.1]),
  box([0, 1.5, 4.1], [4.2, 1.6, 0.1]),
];

function octo(solids: SolidDef[], at: V3) {
  const o = new Octo(new World(solids), []);
  o.put(at);
  run(o, {}, 0.6);
  return o;
}
function run(o: Octo, inp: Partial<Input>, secs: number, each?: () => void) {
  for (let i = 0; i < secs / STEP; i++) {
    o.step({ ...idle(), ...inp });
    each?.();
  }
}

describe("surfaces", () => {
  it("measures the way out of a box, a post and a ball", () => {
    const w = new World([
      box([0, 0, 0], [1, 1, 1], { round: 0 }),
      { ...box([5, 0, 0], [0.5, 1, 0.5]), shape: "cyl" },
      { ...box([0, 0, 5], [1, 1, 1]), shape: "ball" },
    ]);
    const t = touch();
    w.probe(v3(1.5, 0, 0), t);
    expect(t.d).toBeCloseTo(0.5, 5);
    expect(t.n.x).toBeCloseTo(1, 5);
    w.probe(v3(5, 0, 0.8), t);
    expect(t.d).toBeCloseTo(0.3, 5);
    w.probe(v3(0, 1.4, 5), t);
    expect(t.d).toBeCloseTo(0.4, 2);
  });

  it("turns with a turned box", () => {
    const w = new World([box([0, 0, 0], [2, 0.1, 0.1], { rot: [0, Math.PI / 2, 0], round: 0 })]);
    expect(w.distance(v3(0, 0, 1.9))).toBeLessThan(0);
    expect(w.distance(v3(1.3, 0, 0))).toBeCloseTo(1.2, 3);
  });

  it("lets sight through glass but not through a wall", () => {
    const wall = (clear: boolean) => new World([box([0, 0, 0], [0.05, 2, 2], { clear })]);
    expect(wall(true).sees(v3(-2, 0, 0), v3(2, 0, 0))).toBe(true);
    expect(wall(false).sees(v3(-2, 0, 0), v3(2, 0, 0))).toBe(false);
  });

  it("carries a direction round a corner", () => {
    const d = carry(v3(0, 0, -1), v3(0, 1, 0), v3(0, 0, 1));
    expect(d.y).toBeCloseTo(1, 5);
  });
});

describe("the octopus", () => {
  it("lands, holds on, and rides just above the floor", () => {
    const o = octo(ROOM, v3(0, 1, 0));
    expect(o.mode).toBe("grip");
    expect(o.pos.y).toBeCloseTo(BODY.ride, 1);
  });

  it("answers the stick within a tenth of a second", () => {
    const o = octo(ROOM, v3(0, 0.3, 0));
    run(o, { my: 1 }, 0.1);
    expect(o.pace).toBeGreaterThan(BODY.crawl * 0.6);
    expect(o.vel.z).toBeLessThan(0);
    run(o, {}, 0.3);
    expect(o.pace).toBeLessThan(0.1);
  });

  it("goes up a wall, over the ceiling and never through anything, on one held stick", () => {
    const o = octo(ROOM, v3(0, 0.3, 0));
    let highest = 0;
    let closest = 9;
    run(o, { my: 1 }, 3.6, () => {
      highest = Math.max(highest, o.pos.y);
      closest = Math.min(closest, o.world.distance(o.pos));
    });
    expect(highest).toBeGreaterThan(2.7);
    expect(o.n.y).toBeLessThan(-0.9);
    // Still going the same way round, so now back over where it started.
    expect(o.vel.z).toBeGreaterThan(1);
    expect(closest).toBeGreaterThan(BODY.beak - 0.006);
  });

  it("drops off a ceiling and grips where it lands", () => {
    const o = octo(ROOM, v3(0, 0.3, 0));
    for (let i = 0; i < 300 && o.n.y > -0.95; i++) run(o, { my: 1 }, STEP);
    expect(o.n.y).toBeLessThan(-0.9);
    run(o, { jump: true }, STEP);
    run(o, {}, 1.4);
    expect(o.mode).toBe("grip");
    expect(o.pos.y).toBeLessThan(0.3);
  });

  it("hangs from the ceiling by an arm while jump is held, and flies on when let go", () => {
    const o = octo(ROOM, v3(0, 0.3, 2.5));
    run(o, { my: 1 }, 0.4);
    run(o, { my: 1, jump: true }, 0.7);
    expect(o.mode).toBe("swing");
    expect(o.anchor.y).toBeGreaterThan(2.8);
    run(o, { my: 1 }, STEP);
    expect(o.mode).toBe("air");
    expect(len(o.vel)).toBeGreaterThan(1);
  });

  it("pours through a gap twice as wide as its beak, but not one that's too tight", () => {
    const through = (gap: number) => {
      const o = octo([...ROOM, box([0, 1.5 + gap, -1], [4, 1.5, 0.1])], v3(0, 0.3, 0.6));
      let most = 0;
      run(o, { my: 1 }, 1.6, () => {
        most = Math.max(most, o.squeeze);
      });
      return { z: o.pos.z, squeeze: most };
    };
    const wide = through(0.13);
    expect(wide.z).toBeLessThan(-1.3);
    expect(wide.squeeze).toBeGreaterThan(0.3);
    expect(through(0.07).z).toBeGreaterThan(-1);
  });

  it("feels for a gap it isn't quite lined up with", () => {
    const lintel = box([0, 1.63, -1], [0.6, 1.5, 0.1]);
    const o = octo(
      [
        ...ROOM,
        lintel,
        box([-2.3, 1.5, -1], [1.7, 1.5, 0.1]),
        box([2.3, 1.5, -1], [1.7, 1.5, 0.1]),
      ],
      v3(0.72, 0.3, 0.4),
    );
    run(o, { my: 1, mx: -0.2 }, 2);
    expect(o.pos.z).toBeLessThan(-1.2);
  });

  it("matches what it holds once it keeps still, sooner when hiding, and shows when it moves", () => {
    const o = octo([box([0, -0.1, 0], [4, 0.1, 4], { mat: 7 })], v3(0, 0.3, 0));
    run(o, { my: 1 }, 0.3);
    expect(o.match).toBeLessThan(0.1);
    run(o, {}, BODY.settle + 0.4);
    expect(o.match).toBe(1);
    expect(o.mat).toBe(7);
    run(o, { my: 1 }, 0.35);
    expect(o.match).toBeLessThan(0.1);
    let t = 0;
    while (o.match < 1 && t < 3) {
      o.step({ ...idle(), hide: true });
      t += STEP;
    }
    expect(t).toBeLessThan(BODY.settle);
  });

  it("dries out in air and soaks in water", () => {
    const o = new Octo(new World(ROOM), [
      { id: "p", area: "hall", lo: v3(1, 0, 1), hi: v3(3, 0.5, 3), home: true },
    ]);
    o.put(v3(-2, 0.3, -2));
    run(o, {}, 20);
    expect(o.wet).toBeCloseTo(1 - 20 / BODY.dry, 1);
    o.put(v3(2, 0.3, 2));
    run(o, {}, BODY.soak);
    expect(o.wet).toBe(1);
  });

  it("jets when under water and leaps out of the top", () => {
    const o = new Octo(new World(ROOM), [
      { id: "p", area: "hall", lo: v3(-4, 0, -4), hi: v3(4, 1.6, 4), home: true },
    ]);
    o.put(v3(0, 0.8, 0));
    run(o, {}, 0.7);
    o.step({ ...idle(), jump: true });
    expect(o.vel.y).toBeGreaterThan(4);
    let top = 0;
    run(o, {}, 0.6, () => {
      top = Math.max(top, o.pos.y);
    });
    expect(top).toBeGreaterThan(1.8);
  });
});

describe("the camera", () => {
  it("stays the right way up, out of the walls, and never turns fast by itself", () => {
    const n = new Night();
    n.arms.plain = true;
    const c = new Camera(n.world);
    n.body.put(v3(8, 0.3, 10.4));
    n.area = "hall";
    let fastest = 0;
    let inside = 0;
    let hidden = 0;
    let steps = 0;
    for (let i = 0; i < 60 * 40; i++) {
      const was = c.yaw;
      const s = Math.floor(i / 150);
      n.step({
        ...idle(),
        mx: Math.sin(s * 2.1),
        my: Math.cos(s * 1.3),
        yaw: c.yaw,
        pitch: c.pitch,
      });
      c.update(n.body, { dx: 0, dy: 0, cutaway: false, calm: false }, STEP);
      fastest = Math.max(fastest, Math.abs(c.yaw - was) / STEP);
      steps++;
      // Backed into a corner it may stand behind the wall, but never far off.
      if (n.world.distance(c.pos, false) < 0.02 && c.far > CLOSE + 0.1) inside++;
      // Whatever it backed through is cut away, and she never is.
      expect(c.far - c.cut).toBeGreaterThan(0.29);
      const back = v3(c.pos.x - c.focus.x, c.pos.y - c.focus.y, c.pos.z - c.focus.z);
      const l = Math.hypot(back.x, back.y, back.z);
      const seen = n.world.ray(
        c.focus,
        v3(back.x / l, back.y / l, back.z / l),
        c.far - c.cut,
        false,
        0.03,
      );
      if (seen < c.far - c.cut - 0.2) hidden++;
    }
    expect(fastest).toBeLessThan(1.4);
    expect(inside / steps).toBeLessThan(0.03);
    expect(hidden / steps).toBeLessThan(0.03);
  });
});

describe("the night", () => {
  it("has everything it needs inside the building", () => {
    const b = building();
    expect(b.coins).toHaveLength(24);
    expect(new Set(b.fixtures.map((f) => f.id)).size).toBe(b.fixtures.length);
    const w = new World(b.solids);
    for (const f of b.fixtures) expect(Math.abs(w.distance(f.at)), f.id).toBeLessThan(0.36);
    for (const c of b.coins) expect(w.distance(c.at), JSON.stringify(c.at)).toBeGreaterThan(-0.02);
  });

  it("lets the arms work two things while the body holds a third way", () => {
    const n = new Night();
    n.arms.plain = true;
    n.body.put(v3(22.7, 1.5, 4));
    for (let i = 0; i < 40; i++) n.step(idle());
    n.step(idle(), "strap-a");
    n.step(idle(), "strap-b");
    expect([...n.fixtures.values()].filter((f) => f.arm >= 0)).toHaveLength(2);
    for (let i = 0; i < 60 * 3; i++) n.step(idle());
    expect(n.friends.has("lobster")).toBe(true);
  });

  it("stops the fan only while an arm holds its switch", () => {
    const n = new Night();
    n.arms.plain = true;
    n.body.put(v3(21, 1.75, 0.2));
    for (let i = 0; i < 20; i++) n.step(idle());
    n.step(idle(), "hood-switch");
    for (let i = 0; i < 60; i++) n.step(idle());
    expect(n.fans[0].speed).toBeLessThan(0.1);
    n.step(idle(), "hood-switch");
    for (let i = 0; i < 70; i++) n.step(idle());
    expect(n.fans[0].speed).toBeGreaterThan(0.9);
  });

  it("doesn't see an octopus that has become the floor, and does see one that scuttles", () => {
    const look = (inp: Partial<Input>) => {
      const n = new Night();
      n.arms.plain = true;
      const g = n.people[0];
      n.body.put(v3(g.pos.x, 0.2, g.pos.z + 3.2));
      for (let i = 0; i < 90; i++) n.body.step({ ...idle(), hide: true });
      n.body.pace = 0;
      let seen = 0;
      g.yaw = Math.PI;
      for (let i = 0; i < 60; i++) {
        n.body.step({ ...idle(), ...inp });
        seen = Math.max(seen, g.notice(n.body, 0.5));
      }
      return seen;
    };
    expect(look({ hide: true })).toBe(0);
    expect(look({ mx: 1 })).toBeGreaterThan(0.2);
  });

  it("carries you back to water, and changes something, when you're caught", () => {
    const n = new Night();
    n.arms.plain = true;
    n.body.put(v3(9, 0.3, 11));
    const g = n.people[0];
    g.mood = "chase";
    g.doubt = 1;
    g.pos.x = 8.6;
    g.pos.z = 11;
    g.lastSeen = v3(9, 0.3, 11);
    let note = "";
    for (let i = 0; i < 60 * 4 && !note; i++) {
      g.doubt = 1;
      n.step(idle());
      for (const e of n.events) if (e.kind === "caught") note = e.note;
    }
    expect(note).not.toBe("");
    expect(n.changes.size).toBe(1);
    // Back in within two seconds.
    for (let i = 0; i < 60 * 2; i++) n.step(idle());
    expect(n.bucket).toBeLessThanOrEqual(0);
    expect(n.body.depth).toBeGreaterThan(0);
    expect(n.body.wet).toBe(1);
  });

  it("wakes the guard for a dropped pan, not for a creeping arm", () => {
    const n = new Night();
    n.arms.plain = true;
    n.body.put(v3(25, 0.3, 13));
    for (let i = 0; i < 30; i++) n.step(idle());
    const g = n.people.find((p) => p.mood === "asleep");
    expect(g).toBeDefined();
    for (let i = 0; i < 60 * 5; i++) n.step({ ...idle(), my: 1, hide: true });
    expect(g?.mood).toBe("asleep");
    n.noise(v3(26, 0.5, 12), 1);
    n.noise(v3(26, 0.5, 12), 1);
    expect(g?.mood).not.toBe("asleep");
  });
});

describe("saves", () => {
  it("comes back to the same water with the same things done", () => {
    const n = new Night();
    n.friends.add("seahorses");
    n.coins.add(3);
    n.home = "sink";
    n.time = 100;
    const s = readNight(JSON.parse(JSON.stringify(n.save())));
    expect(s).not.toBeNull();
    const m = new Night({ saved: s ?? undefined });
    expect(m.area).toBe("kitchen");
    expect(m.body.depth).toBeGreaterThan(0);
    expect(m.friends.has("seahorses")).toBe(true);
    expect(m.coins.has(3)).toBe(true);
  });

  it("shrugs off rubbish", () => {
    for (const x of [
      null,
      3,
      "x",
      [],
      { v: 9 },
      { v: 1, night: { v: 1, at: "nowhere" }, best: "?", friends: "all", errands: { x: 1 } },
    ])
      expect(readProgress(x)).toMatchObject({ v: 1, night: null });
    const p = readProgress({
      ...fresh(),
      night: {
        v: 1,
        at: "sink",
        done: ["lock", "nonsense"],
        coins: [1, 99, "x"],
        time: Number.NaN,
      },
    });
    expect(p.night?.done).toEqual(["lock"]);
    expect(p.night?.coins).toEqual([1]);
    expect(p.night?.time).toBe(0);
  });
});

describe("the nightly errand", () => {
  it("counts days in Kathmandu", () => {
    expect(nepalDay(Date.UTC(2026, 11, 23, 18, 20))).toBe("2026-12-24");
    expect(errandNumber("2026-12-23")).toBe(1);
  });

  it("is the same for everyone and different every night", () => {
    expect(makeErrand(5)).toEqual(makeErrand(5));
    expect(
      new Set(Array.from({ length: 30 }, (_, i) => JSON.stringify(makeErrand(i).finds))).size,
    ).toBeGreaterThan(28);
    for (let i = 0; i < 200; i++) {
      const e = makeErrand(i);
      expect(e.finds).toHaveLength(5);
      for (const [a, b] of e.finds.flatMap((f, j) =>
        e.finds.slice(j + 1).map((g) => [f, g] as const),
      ))
        expect(dist(a.at, b.at)).toBeGreaterThan(0.5);
    }
  });

  it("scores by the clock, and a ride in the bucket costs a shell", () => {
    expect(errandScore(PAR.gold - 1, 0, 0).stars).toBe(3);
    expect(errandScore(PAR.gold - 1, 1, 2).stars).toBe(2);
    expect(errandScore(PAR.silver + 9, 3, 2).stars).toBe(1);
  });
});
