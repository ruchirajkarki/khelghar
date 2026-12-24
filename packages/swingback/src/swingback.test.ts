import { describe, expect, it } from "vitest";
import {
  Builder,
  courseOf,
  DT,
  daily,
  dailyNumber,
  finishDaily,
  finishPlace,
  Game,
  ghostAt,
  type Input,
  LEAVES,
  leavesFor,
  nepalDateKey,
  newProgress,
  openPlaces,
  PLACES,
  packGhost,
  readProgress,
  TUNING,
  unpackGhost,
  vec,
  weight,
} from "./index";

const IDS = PLACES.map((p) => p.id);
const line = (gaps: number[], make?: (b: Builder) => void) => {
  const b = new Builder("test");
  make?.(b);
  b.branch(0);
  for (const g of gaps) b.branch(g, { bare: true });
  return b.done();
};
const go = (g: Game, seconds: number, input: Partial<Input> = {}) => {
  const i = { hold: false, x: 0, y: 0, ...input };
  for (let t = 0; t < seconds; t += DT) g.step(i);
};

describe("hanging and swinging", () => {
  it("hangs on by itself until a finger comes down", () => {
    const g = new Game(line([9]));
    go(g, 5);
    expect(g.mode).toBe("hang");
    expect(Math.hypot(g.v.x, g.v.z)).toBeLessThan(0.5);
  });

  it("pumps up to a full swing within a couple of seconds", () => {
    const g = new Game(line([9]));
    let top = 0;
    for (let t = 0; t < 2.5; t += DT) {
      g.step({ hold: true, x: 0, y: 0 });
      top = Math.max(top, Math.hypot(g.v.x, g.v.y, g.v.z));
    }
    expect(top).toBeGreaterThan(8);
    expect(g.mode).toBe("hang");
  });

  it("keeps the arm its own length while swinging", () => {
    const g = new Game(line([9]));
    go(g, 1, { hold: true });
    for (let t = 0; t < 4; t += DT) {
      g.step({ hold: true, x: 0, y: 0 });
      const d = Math.hypot(g.p.x - g.grip.x, g.p.y - g.grip.y, g.p.z - g.grip.z);
      expect(d).toBeLessThan(TUNING.arm + 0.35);
    }
  });

  it("lets go when the finger does, and catches the next bough when it comes back", () => {
    const g = new Game(line([8.5, 8.5]));
    go(g, 0.9, { hold: true });
    while (g.v.x * g.fwd.x + g.v.z * g.fwd.z < 6 || g.v.y < 1) g.step({ hold: true, x: 0, y: 0 });
    g.step({ hold: false, x: 0, y: 0 });
    expect(g.mode).toBe("air");
    go(g, 0.1);
    for (let i = 0; i < 400 && g.mode === "air"; i++) g.step({ hold: true, x: 0, y: 0 });
    expect(g.mode).toBe("hang");
    expect(g.hold?.s).toBeCloseTo(8.5, 1);
  });

  it("does not catch anything with no finger down", () => {
    const g = new Game(line([8.5]));
    go(g, 1.2, { hold: true });
    for (let i = 0; i < 1200 && g.mode !== "down"; i++) {
      g.step({ hold: false, x: 0, y: 0 });
      expect(g.mode === "hang" && g.hold?.s === 8.5).toBe(false);
    }
    expect(g.falls).toBe(1);
  });
});

describe("falling", () => {
  it("throws you back to your last hold within two seconds", () => {
    const g = new Game(line([40]));
    go(g, 1, { hold: true });
    let t = 0;
    while (g.mode !== "down") g.step({ hold: false, x: 0, y: 0 });
    while ((g.mode as string) !== "hang") {
      g.step({ hold: false, x: 0, y: 0 });
      t += DT;
    }
    expect(t).toBeLessThan(2);
    expect(g.lastHold?.s).toBe(0);
    expect(g.chain).toBe(0);
  });

  it("never leaves anyone stuck: after many falls it throws you past the gap", () => {
    // Forty is out of anyone's reach.
    const g = new Game(line([40, 9]));
    for (let i = 0; i < 120 * 120 && g.lastHold?.s === 0; i++) {
      const beat = (g.time * 1.1) % 1;
      g.step({ hold: beat < 0.6, x: 0, y: 0 });
    }
    expect(g.lastHold?.s).toBe(40);
  });
});

describe("the giant", () => {
  it("weighs you down at a footfall and all but lifts you after it", () => {
    expect(weight(0.15, 1)).toBeGreaterThan(1.3);
    expect(weight(0.9, 1)).toBeLessThan(0.45);
    expect(weight(2.5, 1)).toBeCloseTo(1, 2);
  });

  it("throws a leap about twice as far when it's timed to the step", () => {
    const reach = (wait: number) => {
      const c = line([90], (b) => b.gait(3.4, 1));
      const g = new Game(c);
      // The same swing each time: only where in the stride it falls differs.
      g.step({ hold: true, x: 0, y: 0 });
      g.sinceStep = wait;
      g.v.x = g.fwd.x * 9;
      g.v.z = g.fwd.z * 9;
      go(g, 0.12, { hold: true });
      while (g.mode !== "down") g.step({ hold: false, x: 0, y: 0 });
      return g.s;
    };
    expect(reach(0.3) / reach(1.7)).toBeGreaterThan(1.6);
  });

  it("tips down to the side when it leans", () => {
    const g = new Game(line([9], (b) => b.lean(0.3, 60)));
    go(g, 1);
    expect(g.g.x * g.right.x + g.g.z * g.right.z).toBeGreaterThan(2);
  });
});

describe("holds and helps", () => {
  it("dead wood breaks, and grows back", () => {
    const b = new Builder("t");
    b.branch(0).dead(8).branch(8);
    const c = b.done();
    const g = new Game(c);
    const dead = c.holds[1];
    g.hold = dead;
    g.held = 0;
    go(g, 1.7, { hold: true });
    expect(g.gone(dead)).toBe(true);
    go(g, 6);
    expect(g.gone(dead)).toBe(false);
  });

  it("a leaf slows a fall", () => {
    const drop = (leaves: number) => {
      const g = new Game(line([60]));
      g.leaves = leaves;
      go(g, 1.3, { hold: true });
      g.step({ hold: false, x: 0, y: 0 });
      let t = 0;
      while (g.mode === "air") {
        g.step({ hold: true, x: 0, y: 0 });
        t += DT;
      }
      return t;
    };
    expect(drop(1)).toBeGreaterThan(drop(0) + 1);
  });

  it("a clean unbroken line is worth more than the same catches with a fall", () => {
    const g = new Game(line([9]));
    g.chain = 10;
    g.points("x", 10);
    const long = g.score;
    g.chain = 0;
    g.points("x", 10);
    expect(g.score - long).toBeLessThan(long);
  });
});

describe("courses", () => {
  it("are six, in order along the giant, each with three sun figs and places to rest", () => {
    expect(IDS).toEqual(["tail", "ribs", "flank", "spine", "ears", "crown"]);
    for (const p of PLACES) {
      const c = courseOf(p.id);
      expect(c.suns).toBe(3);
      expect(c.rests.length).toBeGreaterThan(2);
      expect(c.calls.length).toBeGreaterThan(1);
      expect(c.end).toBeGreaterThan(650);
      for (const h of c.holds)
        for (const v of [h.a, h.b]) expect(Number.isFinite(v.x + v.y + v.z)).toBe(true);
    }
  });

  it("start with jumps that can hardly be missed", () => {
    const c = courseOf("tail");
    for (let i = 1; i < 5; i++) {
      expect(c.holds[i].s - c.holds[i - 1].s).toBeLessThanOrEqual(9.5);
    }
  });

  it("begin again from any rest", () => {
    for (const p of PLACES) {
      const c = courseOf(p.id);
      c.rests.forEach((s, i) => {
        const g = new Game(c, { rest: i });
        expect(g.mode).toBe("hang");
        expect(g.s).toBeGreaterThanOrEqual(s - 2);
        expect(g.s).toBeLessThan(s + 45);
      });
    }
  });
});

describe("the daily crossing", () => {
  it("turns over at midnight in Kathmandu", () => {
    expect(nepalDateKey(new Date("2026-12-24T18:14:00Z"))).toBe("2026-12-24");
    expect(nepalDateKey(new Date("2026-12-24T18:15:00Z"))).toBe("2026-12-25");
    expect(dailyNumber("2026-12-24")).toBe(1);
    expect(dailyNumber("2027-01-01")).toBe(9);
  });
  it("is the same for everyone and different tomorrow", () => {
    const a = daily("2027-03-01");
    const b = daily("2027-03-01");
    expect(a.course.holds).toEqual(b.course.holds);
    expect(daily("2027-03-02").course.holds).not.toEqual(a.course.holds);
  });
});

describe("what's kept", () => {
  const best = { score: 5000, seconds: 120, falls: 2, suns: [1] };
  it("opens the next place when one is crossed, and keeps the best of each run", () => {
    let p = newProgress();
    expect(openPlaces(p, IDS)).toEqual(["tail"]);
    p = finishPlace(p, "tail", best);
    expect(openPlaces(p, IDS)).toEqual(["tail", "ribs"]);
    p = finishPlace(p, "tail", { score: 4000, seconds: 100, falls: 5, suns: [0] });
    expect(p.places.tail).toEqual({ score: 5000, seconds: 100, falls: 2, suns: [0, 1] });
  });
  it("reads rubbish as a new journey, and keeps what makes sense", () => {
    for (const x of [
      null,
      3,
      "x",
      [],
      { places: 4 },
      { places: { tail: null } },
      { resting: { place: "moon", rest: 1 } },
    ])
      expect(readProgress(x, IDS)).toEqual(newProgress());
    const p = readProgress(
      {
        places: {
          tail: { score: "9", seconds: 1 },
          ribs: { score: 80.4, seconds: Number.NaN, falls: -3, suns: [2, 2, 9, "a"] },
        },
        quality: "huge",
      },
      IDS,
    );
    expect(p.places).toEqual({ ribs: { score: 80, seconds: 0, falls: 0, suns: [2] } });
    expect(p.quality).toBe("auto");
    const full = finishDaily(finishPlace(newProgress(), "tail", best), "2027-01-01", 900);
    expect(readProgress(JSON.parse(JSON.stringify(full)), IDS)).toEqual(full);
  });
  it("counts days in a row", () => {
    let p = finishDaily(newProgress(), "2027-01-01", 900);
    p = finishDaily(p, "2027-01-01", 700);
    expect(p.daily).toEqual({ key: "2027-01-01", score: 900, streak: 1, days: 1 });
    p = finishDaily(p, "2027-01-02", 100);
    expect(p.daily?.streak).toBe(2);
    p = finishDaily(p, "2027-01-09", 100);
    expect(p.daily).toMatchObject({ streak: 1, days: 3 });
  });
  it("gives a leaf for getting there and more for a good line", () => {
    expect(leavesFor("tail", 0)).toBe(0);
    expect(leavesFor("tail", 10)).toBe(1);
    expect(leavesFor("tail", LEAVES.tail[0])).toBe(2);
    expect(leavesFor("tail", LEAVES.tail[1])).toBe(3);
  });
  it("packs a ghost small and unpacks it where it was", () => {
    const pts = Array.from({ length: 300 }, (_, i) =>
      vec(i * 0.9, Math.sin(i / 5) * 4 - 20, -i * 1.3),
    );
    const text = packGhost(pts);
    expect(text.length).toBeLessThan(2500);
    const g = unpackGhost(text)!;
    const o = vec();
    expect(ghostAt(g, 10.05, o)).toBe(true);
    expect(o.x).toBeCloseTo(100.5 * 0.9, 0);
    expect(o.y).toBeCloseTo((pts[100].y + pts[101].y) / 2, 0);
    expect(ghostAt(g, 60, o)).toBe(false);
    expect(unpackGhost("not a ghost!")).toBeNull();
  });
});
