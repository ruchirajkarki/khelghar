import { describe, expect, it, vi } from "vitest";
import {
  Battle,
  type BattleDef,
  Body,
  basin,
  CAMPAIGN,
  choices,
  dayNumber,
  fresh,
  HAND,
  isVoyage,
  muster,
  nepalDate,
  owned,
  PLACES,
  type PlaceId,
  reached,
  record,
  recordDay,
  SHELF,
  SPECS,
  STEP,
  score,
  shelfBattle,
  slotFor,
  streak,
  Water,
} from "./index";

vi.setConfig({ testTimeout: 120_000 });

const blank = (over: Partial<BattleDef> = {}): BattleDef => ({
  id: "test",
  place: "bath",
  name: "",
  brief: "",
  goal: { type: "last", seconds: 1e6 },
  berths: [{ x: 0, z: 9 }],
  waves: [],
  par: 1,
  trick: "still",
  seed: 1,
  ...over,
});

/** One stroke of the hand, start to finish, through the real controls. */
function stroke(b: Battle, x: number, z: number, dx: number, dz: number, long = 6) {
  b.touch(x, z);
  const n = Math.ceil((long / HAND.fast) * 60);
  for (let i = 1; i <= n; i++) {
    b.move(x + (dx * long * i) / n, z + (dz * long * i) / n);
    b.step();
  }
  b.lift();
}
const run = (b: Battle, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) b.step();
};
const highest = (w: Water, from: number, to: number) => {
  let top = -9;
  for (let k = 1; k < w.nz - 1; k++) {
    if (w.z(k) < from || w.z(k) > to) continue;
    for (let i = 1; i < w.nx - 1; i++) {
      const c = k * w.nx + i;
      if (!w.wall[c]) top = Math.max(top, w.h[c] + w.bed[c]);
    }
  }
  return top;
};

describe("water", () => {
  it("lies still when nobody touches it", () => {
    for (const id of Object.keys(PLACES) as PlaceId[]) {
      const w = new Water(basin(id, []));
      for (let i = 0; i < 120; i++) w.step(STEP);
      expect(w.roughness(), id).toBeLessThan(1e-4);
    }
  });

  it("keeps its volume through big waves", () => {
    const w = new Water(basin("bath", [{ kind: "sponge", x: 0, z: 2, rx: 3, rz: 1.3, top: -0.1 }]));
    const before = w.volume();
    for (let i = 0; i < 600; i++) {
      if (i < 40) w.push(0, 8 - i * 0.15, 0, -10, 2.2, 0.2);
      if (i > 200 && i < 220) w.press(2, -5, 3, 3);
      w.step(STEP);
    }
    expect(Math.abs(w.volume() - before) / before).toBeLessThan(0.002);
  });

  it("sends a wave down the bath and gets it back off the far wall", () => {
    const b = new Battle(blank(), []);
    stroke(b, 0, 10, 0, -1);
    expect(highest(b.water, -1, 6)).toBeGreaterThan(0.6);
    // It crosses, then the far wall throws it back.
    run(b, 2.6);
    expect(highest(b.water, -16, -9)).toBeGreaterThan(0.45);
    run(b, 3.4);
    expect(highest(b.water, 0, 12)).toBeGreaterThan(0.2);
  });

  it("never blows up, however hard it's stirred", () => {
    for (const id of Object.keys(PLACES) as PlaceId[]) {
      const b = new Battle(blank({ place: id }), []);
      for (let i = 0; i < 420; i++) {
        const a = i * 0.11;
        if (i % 60 === 0) b.touch(4 * Math.cos(a), 4 * Math.sin(a) + 1);
        b.move(5 * Math.cos(a * 3), 5 * Math.sin(a * 2) + 1);
        b.hand.strength = 1;
        if (i % 60 === 50) b.lift();
        b.step();
      }
      expect(
        b.water.h.every((h) => Number.isFinite(h) && h >= 0),
        id,
      ).toBe(true);
      expect(highest(b.water, -99, 99), id).toBeLessThan(6);
    }
  });

  it("empties when the plug is out, and loses nothing on the way", () => {
    const b = new Battle(blank({ forces: { drain: { x: 0, z: -9, from: 0, rate: 60 } } }), ["tug"]);
    const before = b.water.volume();
    run(b, 40);
    expect(b.water.volume()).toBeLessThan(before * 0.6);
    expect((b.water.volume() + b.water.drained) / before).toBeCloseTo(1, 2);
  });
});

describe("hulls", () => {
  it("float where they should, upright, in still water", () => {
    for (const [kind, spec] of Object.entries(SPECS)) {
      const w = new Water(basin("bath", []));
      const b = new Body(spec.hull, 0, 0, 0.4);
      for (let i = 0; i < 360; i++) {
        w.step(STEP);
        b.step(STEP, w);
      }
      expect(b.upright, kind).toBeGreaterThan(0.99);
      expect(Math.abs(b.y - (spec.hull.heft - spec.hull.draft)), kind).toBeLessThan(0.3);
      expect(b.flood, kind).toBe(0);
    }
  });

  it("sit lower as they fill, and go down when full", () => {
    const w = new Water(basin("bath", []));
    const b = new Body(SPECS.tug.hull, 0, 0, 0);
    const settle = () => {
      for (let i = 0; i < 200; i++) b.step(STEP, w);
      return b.y;
    };
    const dry = settle();
    b.flood = 0.6;
    expect(settle()).toBeLessThan(dry - 0.1);
    b.flood = 1;
    b.sunk = true;
    expect(settle()).toBeLessThan(-1.5);
  });

  it("come upright again after being turned over", () => {
    const w = new Water(basin("bath", []));
    const b = new Body(SPECS.tug.hull, 0, 0, 0);
    b.wz = 7;
    let low = 1;
    for (let i = 0; i < 500; i++) {
      b.step(STEP, w);
      low = Math.min(low, b.upright);
    }
    expect(low).toBeLessThan(0.7);
    expect(b.upright).toBeGreaterThan(0.95);
  });
});

describe("the hand", () => {
  const raft = blank({ waves: [{ at: 0, ships: [{ kind: "raft", x: 0, z: 0, face: 0.25 }] }] });

  it("moves a ship with the wave it makes", () => {
    const b = new Battle(raft, []);
    const s = b.ships[0];
    stroke(b, 0, 8, 0, -1);
    run(b, 2);
    expect(s.body.z).toBeLessThan(-1);
  });

  it("tires, and rests", () => {
    const b = new Battle(blank(), []);
    for (let i = 0; i < 4; i++) stroke(b, 0, 8, 0, -1);
    expect(b.hand.strength).toBeLessThan(0.3);
    run(b, 3);
    expect(b.hand.strength).toBe(1);
  });

  it("raises a swell when pressed and let go", () => {
    const b = new Battle(blank(), []);
    b.touch(0, 0);
    for (let i = 0; i < 50; i++) b.step();
    expect(b.hand.deep).toBeGreaterThan(1);
    b.lift();
    let top = 0;
    for (let i = 0; i < 40; i++) {
      b.step();
      top = Math.max(top, highest(b.water, -2, 2));
    }
    expect(top).toBeGreaterThan(0.5);
  });

  it("can't push the enemy's guns off your ships without tipping them: a rolled galleon misses", () => {
    const def = blank({
      berths: [{ x: 0, z: 6, face: 0.25 }],
      waves: [{ at: 0, ships: [{ kind: "galleon", x: 0, z: -1, face: 0.25 }] }],
      trick: "sky-shot",
    });
    const b = new Battle(def, ["destroyer"]);
    const g = b.ships[1];
    // Light every fuse, then lay her over as they burn.
    for (let i = 0; i < 6; i++) g.fuse[i] = 0.5;
    for (let i = 0; i < 24; i++) b.step();
    const lean = Math.sin(0.72);
    g.body.qx = lean * g.body.r[2] * 0;
    g.body.wz = 0;
    let tipped = false;
    for (let i = 0; i < 40; i++) {
      g.body.twist(g.body.r[2] * 0.25, 0, g.body.r[8] * 0.25);
      b.step();
      tipped ||= g.body.upright < 0.8;
    }
    expect(tipped).toBe(true);
    run(b, 1.5);
    expect(b.ships[0].body.flood).toBeLessThan(0.15);
  });
});

describe("the voyage", () => {
  it("has fifteen battles with their own names, over six waters", () => {
    expect(new Set(CAMPAIGN.map((c) => c.def.id)).size).toBe(15);
    expect(new Set(CAMPAIGN.map((c) => c.def.place)).size).toBe(6);
  });

  it("puts nobody in a wall or on top of anyone", () => {
    const all = [
      ...CAMPAIGN.map((c) => c.def),
      ...Array.from({ length: SHELF }, (_, i) => shelfBattle(i).def),
    ];
    for (const def of all) {
      const w = new Water(basin(def.place, def.mounds ?? []));
      const starts = [...def.berths, ...(def.lent ?? []), ...(def.things ?? [])];
      for (const s of starts)
        expect(w.roomAt(s.x, s.z), `${def.id} ${s.x},${s.z}`).toBeGreaterThan(0.5);
      for (const wave of def.waves)
        for (const s of wave.ships)
          expect(w.roomAt(s.x, s.z), `${def.id} ${s.kind}`).toBeGreaterThan(0.5);
      for (const [i, a] of starts.entries())
        for (const c of starts.slice(i + 1))
          expect(Math.hypot(a.x - c.x, a.z - c.z), def.id).toBeGreaterThan(1.2);
    }
  });

  it("opens battles and wins toys in order", () => {
    let v = fresh();
    expect(reached(v)).toBe(0);
    expect(owned(v)).toEqual(["tug"]);
    for (const [i, c] of CAMPAIGN.entries()) {
      expect(reached(v)).toBe(i);
      const f = muster(v, i);
      expect(f.length).toBe(Math.min(c.slots, choices(v, i).length));
      const b = new Battle(c.def, f);
      b.state = "won";
      v = record(v, b);
    }
    expect(owned(v)).toHaveLength(5);
    expect(v.ended).toBe(true);
    expect(isVoyage(JSON.parse(JSON.stringify(v)))).toBe(true);
  });

  it("refuses broken saves", () => {
    for (const x of [
      null,
      3,
      "x",
      [],
      {},
      { v: 1 },
      { ...fresh(), fleet: ["battleship"] },
      { ...fresh(), best: { nowhere: {} } },
      { ...fresh(), days: { today: 5 } },
      { ...fresh(), v: 2 },
    ])
      expect(isVoyage(x)).toBe(false);
    expect(isVoyage(fresh())).toBe(true);
  });

  it("counts days in a row", () => {
    let v = fresh();
    for (const d of ["2026-12-23", "2026-12-24", "2026-12-25"]) v = recordDay(v, d, 500);
    expect(streak(v, "2026-12-25")).toBe(3);
    expect(streak(v, "2026-12-26")).toBe(3);
    expect(streak(v, "2026-12-27")).toBe(0);
    expect(recordDay(v, "2026-12-25", 100).days["2026-12-25"]).toBe(500);
  });
});

describe("the day's battle", () => {
  it("changes at midnight in Kathmandu", () => {
    expect(nepalDate(Date.parse("2026-12-23T18:14:00Z"))).toBe("2026-12-23");
    expect(nepalDate(Date.parse("2026-12-23T18:16:00Z"))).toBe("2026-12-24");
    expect(dayNumber("2026-12-23")).toBe(1);
  });

  it("goes through the whole shelf before repeating", () => {
    for (const round of [0, 1])
      expect(
        new Set(Array.from({ length: SHELF }, (_, i) => slotFor(round * SHELF + i + 1))).size,
      ).toBe(SHELF);
  });

  it("is the same battle for everyone", () => {
    expect(shelfBattle(7)).toEqual(shelfBattle(7));
  });

  it("pays for speed and for ships brought home", () => {
    const o = { won: true, time: 60, ships: 3, lost: 0, wet: 0, trick: false };
    expect(score({ ...o, time: 40 })).toBeGreaterThan(score(o));
    expect(score({ ...o, lost: 1 })).toBeLessThan(score(o));
    expect(score({ ...o, won: false })).toBe(0);
  });
});

it("plays the same way twice", () => {
  const play = () => {
    const b = new Battle(CAMPAIGN[2].def, ["tug", "destroyer"]);
    b.water.foamy = false;
    for (let i = 0; i < 3; i++) {
      stroke(b, 2 - i, 9, 0, -1);
      run(b, 1.5);
    }
    return b.ships.map((s) => [s.body.x, s.body.z, s.body.flood]);
  };
  expect(play()).toEqual(play());
});
