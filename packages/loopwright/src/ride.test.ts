import { describe, expect, it } from "vitest";
import {
  Course,
  courseOf,
  DS,
  dailyCourse,
  dailyPlace,
  dayNumber,
  decode,
  distance,
  encode,
  isSave,
  KINDS,
  newSave,
  opened,
  PLACES,
  type Place,
  play,
  Replay,
  Ride,
  record,
  recordDaily,
  SKILLS,
  streak,
  TUNING,
} from "./index";

const still = { x: 0, y: 0, twist: false };

/** An empty field, to try one thing at a time. */
const field = (more: Partial<Place> = {}): Course =>
  new Course({
    id: "seaside",
    name: "field",
    legs: [{ len: 900, turn: 0 }],
    half: 40,
    roof: 80,
    ground: () => 0,
    water: null,
    props: [],
    holes: [],
    gates: [],
    hoops: [],
    gaps: [],
    stops: [],
    station: { s: 850, l: 0, y: 10 },
    aboard: [0],
    start: { y: 30, l: 0, speed: 24 },
    ...more,
  });

describe("laying rails", () => {
  it("keeps rails ahead of the wheels, further at speed", () => {
    const r = new Ride(field());
    for (let i = 0; i < 240; i++) r.step(still);
    expect(r.lead).toBeGreaterThan(TUNING.leadMin);
    expect(r.lead).toBeLessThan(TUNING.leadMax);
  });

  it("goes up, down, left and right with the thumb", () => {
    const end = (x: number, y: number) => {
      const r = new Ride(field());
      for (let i = 0; i < 40; i++) r.step({ x, y, twist: false });
      return r.head;
    };
    expect(end(0, 1).y).toBeGreaterThan(32);
    expect(end(0, -1).y).toBeLessThan(28);
    expect(end(1, 0).l).toBeGreaterThan(2);
    expect(end(-1, 0).l).toBeLessThan(-2);
  });

  it("answers the thumb within a tenth of a second", () => {
    const a = new Ride(field());
    const b = new Ride(field());
    for (let i = 0; i < 60; i++) {
      a.step(still);
      b.step(still);
    }
    for (let i = 0; i < 6; i++) {
      a.step(still);
      b.step({ x: 1, y: 0, twist: false });
    }
    expect(Math.abs(b.head.cx)).toBeGreaterThan(0.03);
  });

  it("holding up all the way round is a loop, and it misses its own feet", () => {
    const r = new Ride(field());
    let upside = false;
    let done = 0;
    const near: number[] = [];
    for (let i = 0; i < 900 && !r.counts.loop; i++) {
      if (r.head.wy < -0.5) upside = true;
      if (upside && r.head.wy > 0.9 && r.head.fy > -0.3) done = 1;
      r.step({ x: 0, y: done ? 0 : 1, twist: false });
      r.events = [];
    }
    expect(r.counts.loop).toBe(1);
    for (let i = 40; i < r.track.n; i++)
      for (let j = i + 60; j < r.track.n; j += 2)
        near.push(
          Math.hypot(
            r.track.x[i] - r.track.x[j],
            r.track.y[i] - r.track.y[j],
            r.track.z[i] - r.track.z[j],
          ),
        );
    expect(Math.min(...near)).toBeGreaterThan(1.6);
  });

  it("the corkscrew button rolls the rails right over once and leaves them level", () => {
    const r = new Ride(field());
    for (let i = 0; i < 30; i++) r.step(still);
    r.step({ x: 0.5, y: 0, twist: true });
    let under = 1;
    for (let i = 0; i < 400; i++) {
      r.step(still);
      under = Math.min(under, r.track.uy[r.track.n - 1]);
    }
    expect(under).toBeLessThan(-0.9);
    expect(r.counts.twist).toBe(1);
    expect(r.head.uy).toBeGreaterThan(0.95);
  });

  it("swoops out before the ground, however hard it is dived", () => {
    const r = new Ride(field({ start: { y: 45, l: 0, speed: 25 } }));
    let low = 99;
    for (let i = 0; i < 600; i++) {
      r.step({ x: 0, y: -1, twist: false });
      low = Math.min(low, r.head.y);
    }
    expect(low).toBeGreaterThan(0.2);
    expect(low).toBeLessThan(3.5);
    expect(r.fails).toBe(0);
  });

  it("stays in the corridor when the thumb is held over", () => {
    const r = new Ride(field());
    for (let i = 0; i < 1200; i++) {
      r.step({ x: 1, y: 0, twist: false });
      expect(Math.abs(r.head.l)).toBeLessThan(62);
    }
  });

  it("tears rails back at a wall, which eats into the lead", () => {
    const r = new Ride(field({ props: [{ kind: "hotel", s: 110, l: 0, scale: 2 }] }));
    let least = 99;
    for (let i = 0; i < 900 && !r.fails; i++) {
      r.step(still);
      least = Math.min(least, r.lead);
    }
    expect(r.snags).toBeGreaterThan(0);
    expect(r.fails).toBe(1);
    expect(r.why).toBe("end");
    for (let i = 0; i < 119; i++) r.step(still);
    expect(r.phase).toBe("ride");
  });
});

it("someone who keeps falling at the same ring is set straight through it", () => {
  // A wall right after a ring, entered badly every time by a thumb held hard over.
  const course = field({
    gates: [{ s: 200, l: 0, y: 28, speed: 25 }],
    props: [{ kind: "rockgate", s: 300, l: 0 }],
    holes: [{ s: 300, l: 0, y: 12 }],
  });
  const r = new Ride(course);
  for (let i = 0; i < 60 * 150 && r.phase !== "done"; i++)
    r.step({ x: r.fails < 9 ? 1 : 0, y: 0, twist: false });
  expect(r.fails).toBeGreaterThan(4);
  const t = r.track;
  for (let i = 1; i < t.n; i++)
    expect(Math.hypot(t.x[i] - t.x[i - 1], t.y[i] - t.y[i - 1], t.z[i] - t.z[i - 1])).toBeLessThan(
      0.8,
    );
  expect(r.phase).toBe("done");
});

describe("riding", () => {
  it("height buys speed and climbing costs it", () => {
    const r = new Ride(field({ start: { y: 45, l: 0, speed: 15 } }));
    const e0 = r.v * r.v + 2 * 9.81 * 45;
    for (let i = 0; i < 240; i++) r.step({ x: 0, y: -0.6, twist: false });
    const y = r.track.y[Math.floor(r.d / DS)];
    const e1 = r.v * r.v + 2 * 9.81 * y;
    expect(r.v).toBeGreaterThan(20);
    expect(e1).toBeLessThan(e0 + 60);
    expect(e1).toBeGreaterThan(e0 * 0.8);
  });

  it("a hill that is too high runs the drive out and rolls back", () => {
    const r = new Ride(field({ start: { y: 4, l: 0, speed: 12 }, roof: 400 }));
    for (let i = 0; i < 4000 && !r.fails; i++)
      r.step({ x: 0, y: r.head.fy < 0.8 ? 1 : 0, twist: false });
    expect(r.why).toBe("rollback");
    const v = r.v;
    r.step(still);
    expect(r.v).toBeLessThanOrEqual(v);
  });

  it("a held dive or climb never asks more of the seats than a real ride would", () => {
    const r = new Ride(field());
    for (let i = 0; i < 1000 && r.phase === "ride"; i++) {
      r.step({ x: Math.sin(i / 40), y: Math.sin(i / 27), twist: false });
      expect(r.g).toBeLessThan(8.5);
      expect(r.g).toBeGreaterThan(-4.5);
    }
  });

  it("plays the same way every time", { timeout: 60_000 }, () => {
    const go = () => play(new Ride(courseOf(PLACES[0])), SKILLS.average, 5);
    expect(go().score).toBe(go().score);
  });
});

describe("every place", () => {
  for (const place of PLACES) {
    const course = courseOf(place);
    it(`${place.name}: things stand where the player has time to see them`, () => {
      for (const g of place.gates) {
        const w = course.world(g.s, g.l);
        // Room after each ring, since that is where you start again.
        for (let k = 6; k <= 45; k += 3) {
          const p = course.world(g.s + k, g.l);
          expect(course.clear(p.x, g.y + 1, p.z, g.s + k), `gate ${g.s}+${k}`).toBeGreaterThan(2.5);
        }
        expect(g.y).toBeGreaterThan(course.base(g.s, g.l) + 8);
        expect(w.h).toBeTypeOf("number");
      }
      for (const h of [...place.holes, ...place.hoops, ...place.stops]) {
        const p = course.world(h.s, h.l);
        expect(course.clear(p.x, h.y + 0.9, p.z, h.s), `hole ${h.s}`).toBeGreaterThan(2);
        expect(h.y).toBeGreaterThan(course.base(h.s, h.l) + 1);
      }
      for (const p of place.props) expect(KINDS[p.kind], p.kind).toBeDefined();
    });

    it(`${place.name}: an expert, an average player and a clumsy one all get home`, {
      timeout: 240_000,
    }, () => {
      for (const [skill, seeds] of [
        ["expert", 2],
        ["average", 3],
        ["clumsy", 3],
      ] as const)
        for (let seed = 1; seed <= seeds; seed++) {
          const r = play(new Ride(course), SKILLS[skill], seed, 700);
          expect(r.phase, `${skill} ${seed}`).toBe("done");
          if (skill === "expert") expect(r.fails).toBeLessThan(8);
        }
    });
  }

  it("the last station meets the first rails of the old track", () => {
    expect(PLACES[6].station.y).toBe(PLACES[0].start.y);
  });
});

describe("the daily ride", () => {
  it("counts days by the clock in Nepal", () => {
    expect(dayNumber(Date.parse("2026-12-22T18:14:59Z"))).toBe(1);
    expect(dayNumber(Date.parse("2026-12-23T18:14:59Z"))).toBe(1);
    expect(dayNumber(Date.parse("2026-12-23T18:15:00Z"))).toBe(2);
  });

  it("is the same for everyone and changes each day", () => {
    const plain = (d: number) => JSON.stringify(dailyPlace(d));
    expect(plain(9)).toBe(plain(9));
    expect(plain(9)).not.toBe(plain(10));
  });

  it("can be finished, forty days running", { timeout: 600_000 }, () => {
    for (let day = 1; day <= 40; day++) {
      const r = play(new Ride(dailyCourse(day)), SKILLS.average, day, 700);
      expect(r.phase, `day ${day}`).toBe("done");
    }
  });
});

describe("the finished coaster", () => {
  const course = courseOf(PLACES[2]);
  const ride = play(new Ride(course), SKILLS.expert, 2);
  const info = { place: 2, day: 0, cars: ride.cars, who: ride.riders.map((r) => r.who) };
  const code = encode(info, course, ride.track);

  it("fits in a short code and comes back the same shape", { timeout: 60_000 }, () => {
    expect(code.length).toBeLessThan(600);
    const back = decode(code, () => course);
    expect(back?.info).toEqual({ ...info, who: [...info.who].sort() });
    const t = back?.track;
    if (!t) throw new Error("no track");
    let worst = 0;
    for (let i = 0; i < t.n; i += 5) {
      let best = 99;
      const from = Math.max(0, i - 60);
      for (let j = from; j < Math.min(ride.track.n, i + 60); j++)
        best = Math.min(
          best,
          Math.hypot(t.x[i] - ride.track.x[j], t.y[i] - ride.track.y[j], t.z[i] - ride.track.z[j]),
        );
      worst = Math.max(worst, best);
    }
    expect(worst).toBeLessThan(0.7);
  });

  it("can be ridden again to the end, from the rails or from the code", { timeout: 60_000 }, () => {
    for (const track of [ride.track, decode(code, () => course)?.track]) {
      if (!track) throw new Error("no track");
      const r = new Replay(course, track, ride.cars);
      while (!r.done && r.time < 400) r.step();
      expect(r.done).toBe(true);
      expect(r.time).toBeGreaterThan(40);
    }
  });

  it("refuses nonsense", () => {
    for (const bad of [
      "",
      "hello there!",
      "AAAAAAAAAAAAAAAAAAAA",
      "_".repeat(300),
      code.slice(5),
      "é".repeat(40),
    ]) {
      const out = decode(bad, (i) => (PLACES[i.place] ? courseOf(PLACES[i.place]) : null));
      if (out) expect(out.track.n).toBeGreaterThan(50);
    }
  });
});

describe("the save", () => {
  it("opens places one at a time and keeps the best of each", () => {
    let s = newSave();
    expect(opened(s)).toBe(1);
    s = record(s, 0, { score: 100, stars: 2, code: "a" });
    s = record(s, 0, { score: 90, stars: 3, code: "b" });
    expect(s.best[0]).toEqual({ score: 100, stars: 3, code: "a" });
    expect(opened(s)).toBe(2);
    expect(s.home).toBe(false);
    expect(isSave(JSON.parse(JSON.stringify(s)))).toBe(true);
  });
  it("counts days in a row", () => {
    let s = newSave();
    for (const d of [4, 5, 6]) s = recordDaily(s, d, 10);
    expect(streak(s, 6)).toBe(3);
    expect(streak(s, 7)).toBe(3);
    expect(streak(s, 8)).toBe(0);
  });
  it("refuses broken saves", () => {
    for (const bad of [
      null,
      3,
      {},
      { version: 1 },
      { ...newSave(), best: [] },
      { ...newSave(), daily: { 1: "x" } },
      { ...newSave(), best: [3, 3, 3, 3, 3, 3, 3] },
    ])
      expect(isSave(bad)).toBe(false);
  });
});

it("distances to every kind of shape are zero on its surface", () => {
  expect(distance({ t: "box", c: [0, 0, 0], h: [1, 2, 3], yaw: Math.PI / 2 }, 4, 0, 0)).toBeCloseTo(
    1,
  );
  expect(distance({ t: "post", c: [0, 0, 0], r: 2, h: 1 }, 3, 0, 0)).toBeCloseTo(1);
  expect(distance({ t: "beam", a: [0, 0, 0], b: [4, 0, 0], r: 1 }, 2, 3, 0)).toBeCloseTo(2);
  expect(distance({ t: "ball", c: [0, 0, 0], r: 1 }, 0, 0, 3)).toBeCloseTo(2);
  expect(distance({ t: "disc", c: [0, 0, 0], r: 5, h: 1 }, 0, 0, 3)).toBeCloseTo(2);
  expect(distance({ t: "hoop", c: [0, 0, 0], R: 5, r: 1 }, 0, 0, 0)).toBeCloseTo(4);
});
