import { describe, expect, it } from "vitest";
import { type Bird, fly, hatch, type Input, REST, WINGS } from "./bird";
import { cloudOf, FULLEST, feels, girth, type Kind } from "./cloud";
import { dailyPlan, dayNumber, nepalDay } from "./daily";
import { FLIGHTS, type FlightPlan, before as valleyBefore } from "./flights";
import { toRope } from "./foes";
import { Game, type News, STEP } from "./game";
import { BELL_COUNT, dailyDone, finished, fresh, packGreen, readSave, unpackGreen } from "./save";
import { valley } from "./test-valley";
import { LAKES, LENGTH, lakeAt, WIDTH } from "./valley";
import { openPlan, worldFor } from "./world";

const open: FlightPlan = {
  ...FLIGHTS[0],
  id: "test",
  clouds: [],
  goals: [],
  start: { x: 1000, z: 1150, yaw: Math.PI, up: 90 },
  dry: [],
};
const plan = (p: Partial<FlightPlan>): FlightPlan => ({ ...open, ...p });
function hold(g: Game, input: Partial<Input>, seconds: number): News[] {
  const all: News[] = [];
  for (let t = 0; t < seconds; t += STEP) {
    g.step({ ...REST, ...input });
    all.push(...g.news);
  }
  return all;
}
const alone = (b: Bird, input: Partial<Input>, seconds: number) => {
  for (let t = 0; t < seconds; t += STEP)
    fly(b, { ...REST, ...input }, STEP, valley, () => -500, 0, 0);
};
const greenCell = (x: number, z: number) => Math.floor(z / 16) * 128 + Math.floor(x / 16);

describe("the valley", () => {
  it("has a river that runs down it", () => {
    let last = 1e9;
    for (const [x, z] of [
      [1010, 620],
      [1060, 1050],
      [960, 1860],
      [1040, 2450],
      [1000, 3180],
      [1000, 3990],
    ]) {
      const y = Math.min(...[-24, -16, -8, 0, 8, 16, 24].map((d) => valley.ground(x + d, z)));
      expect(y).toBeLessThan(last + 3);
      last = y;
    }
  });

  it("has lakes with a bed under the water and land round it", () => {
    for (const l of LAKES) {
      expect(lakeAt(valley, l.x, l.z)?.name).toBe(l.name);
      expect(valley.ground(l.x, l.z)).toBeLessThan(l.level - 4);
      expect(lakeAt(valley, l.x + l.rx * 1.6, l.z)).toBeNull();
    }
  });

  it("falls away to nothing outside", () => {
    expect(valley.ground(-50, 100)).toBeLessThan(-60);
    expect(valley.ground(1000, LENGTH + 90)).toBeLessThan(-60);
  });
});

describe("flying", () => {
  it("answers the thumb at once", () => {
    const b = hatch(1000, 900, 2000, 0, 25);
    alone(b, { x: 1 }, 0.2);
    expect(b.bank).toBeGreaterThan(0.15);
    alone(b, { x: 1 }, 0.8);
    expect(b.yaw).toBeGreaterThan(0.8);
  });

  it("dives for speed, more with wings folded, and carries it into the pull-up", () => {
    const a = hatch(1000, 900, 2000, 0, 25);
    const f = hatch(1000, 900, 2000, 0, 25);
    alone(a, { y: -1 }, 3);
    alone(f, { y: -1, beat: true }, 3);
    expect(a.speed).toBeGreaterThan(42);
    expect(f.speed).toBeGreaterThan(a.speed + 6);
    expect(f.tuck).toBeGreaterThan(0.8);
    const low = f.y;
    alone(f, { y: 1 }, 2);
    expect(f.y).toBeGreaterThan(low);
    expect(f.speed).toBeGreaterThan(WINGS.cruise);
  });

  it("levels out and settles to a glide when let go", () => {
    const b = hatch(1000, 900, 2000, 0, 60);
    b.pitch = -0.8;
    alone(b, {}, 14);
    expect(Math.abs(b.pitch)).toBeLessThan(0.05);
    expect(Math.abs(b.speed - WINGS.cruise)).toBeLessThan(2);
  });

  it("can't be flown into the ground or out of the world", () => {
    for (let i = 0; i < 14; i++) {
      const start = { x: 300 + i * 105, z: 250 + i * 260, yaw: i, up: 120 };
      const g = new Game(valley, plan({ start }));
      for (let t = 0; t < 40; t += STEP) {
        const s = Math.sin(t * 0.7 + i);
        g.step({ x: s, y: -0.9 + 0.3 * Math.cos(t), beat: s > 0, clap: false });
        const b = g.bird;
        const fine =
          Number.isFinite(b.x + b.y + b.z + b.speed) &&
          b.y >= Math.max(valley.ground(b.x, b.z) + WINGS.belly, -40) - 3 &&
          b.x > -160 &&
          b.x < WIDTH + 160 &&
          b.z > -160 &&
          b.z < LENGTH + 340;
        if (!fine) throw new Error(`run ${i} at ${t.toFixed(1)}: ${b.x} ${b.y} ${b.z}`);
      }
    }
  }, 60_000);

  it("skims a lake without sinking", () => {
    const start = { x: 900, z: 1560, yaw: Math.PI, up: 6 };
    const g = new Game(valley, plan({ start }));
    const news = hold(g, { y: -0.6 }, 2);
    expect(news.some((n) => n.type === "touch" && n.how === "skim")).toBe(true);
    expect(g.bird.y).toBeGreaterThan(362);
  });
});

describe("clouds", () => {
  const one = (kind: Kind, water: number, dz = 60) =>
    new Game(
      valley,
      plan({
        clouds: [{ kind, x: 1000, z: 1150 + dz, water, up: 60, leads: true }],
        start: { x: 1000, z: 1150, yaw: Math.PI, up: 62 },
      }),
    );

  it("run the way she flies, and keep trotting after she has gone", () => {
    const g = one("fleece", 3.5);
    const c = g.clouds[0];
    const z0 = c.z;
    hold(g, {}, 2);
    expect(c.z - z0).toBeGreaterThan(10);
    Object.assign(g.bird, { x: 300, z: 3000 });
    const z1 = c.z;
    hold(g, {}, 1.5);
    expect(c.z - z1).toBeGreaterThan(6);
  });

  it("mind her less from high above, and are lifted from below", () => {
    const b = hatch(1000, 500, 1000, 0);
    const at = (y: number) => feels(cloudOf(1, "fleece", { x: 1000, y, z: 980 }, 3), b);
    expect(at(455)).toBeLessThan(at(545));
    const g = one("fleece", 3.5, 24);
    g.clouds[0].y += 16;
    const y0 = g.clouds[0].y;
    hold(g, {}, 0.9);
    expect(g.clouds[0].y).toBeGreaterThan(y0 + 3);
  });

  it("small ones are quicker than old grey ones", () => {
    const far = (k: Kind, w: number) => {
      const g = one(k, w, 45);
      hold(g, {}, 1.6);
      return g.clouds[0].z;
    };
    expect(far("lamb", 1.5)).toBeGreaterThan(far("grey", 10) + 5);
  });

  it("pour when she flies through, and the rain greens the ground", () => {
    const g = one("grey", 9, 26);
    const news = hold(g, { beat: true }, 3);
    expect(news.some((n) => n.type === "pour")).toBe(true);
    expect(g.clouds[0].water).toBeLessThan(8.6);
    expect(Math.max(...g.green)).toBeGreaterThan(0.02);
  });

  it("merge when pressed, and split when she claps inside", () => {
    const two = [0, 4].map((x) => ({ kind: "fleece" as const, x: 1000 + x, z: 1210, water: 4 }));
    const g = new Game(valley, plan({ clouds: two }));
    g.bird.x = 400;
    for (let i = 0; i < 300 && g.clouds.length > 1; i++) {
      for (const [k, c] of g.clouds.entries())
        Object.assign(c, { fear: 1, x: 1000 + k * 4, z: 1210 });
      g.step(REST);
    }
    expect(g.clouds).toHaveLength(1);
    const [c] = g.clouds;
    expect(c.water).toBeGreaterThan(7.4);
    expect(c.kind).toBe("grey");
    Object.assign(g.bird, { x: c.x, y: c.y, z: c.z });
    g.step({ ...REST, clap: true });
    expect(g.clouds).toHaveLength(2);
    expect(g.water).toBeLessThanOrEqual(FULLEST);
  });

  it("are combed for rain on a hillside", () => {
    const g = new Game(
      valley,
      plan({ clouds: [{ kind: "grey", x: 1000, z: 1210, water: 9, up: 3 }] }),
    );
    g.bird.x = 300;
    const news = hold(g, {}, 0.8);
    expect(news.some((n) => n.type === "snag")).toBe(true);
    expect(g.clouds[0].water).toBeLessThan(9);
  });

  it("drink at a lake, and turn to snow in the cold", () => {
    const g = new Game(
      valley,
      plan({ clouds: [{ kind: "fleece", x: 900, z: 1630, water: 1, up: 14 }] }),
    );
    hold(g, {}, 8);
    expect(g.clouds[0].water).toBeGreaterThan(2);
    const s = new Game(
      valley,
      plan({ frost: 300, clouds: [{ kind: "fleece", x: 1000, z: 1210, water: 3 }] }),
    );
    s.bird.x = 300;
    hold(s, {}, 4);
    expect(s.clouds[0].cold).toBeGreaterThan(0.9);
    expect(girth(9)).toBeGreaterThan(girth(3));
  });
});

describe("thunder, thieves and the hungry wind", () => {
  it("a few frights over a mast light it", () => {
    const g = new Game(
      valley,
      plan({
        goals: [{ kind: "strike", ask: "" }],
        rods: [{ x: 1000, z: 1240 }],
        clouds: [{ kind: "thunder", x: 1000, z: 1230, water: 6, up: 60 }],
      }),
    );
    const c = g.clouds[0];
    for (let i = 0; i < 6 && !g.rods[0].lit; i++) {
      Object.assign(g.bird, { x: c.x, y: c.y, z: c.z - 45, dazed: 0, yaw: Math.PI });
      hold(g, { clap: true }, STEP);
      Object.assign(g.bird, { x: 300 });
      hold(g, {}, 1.3);
    }
    expect(g.rods[0].lit).toBe(true);
    expect(g.over).toBe("won");
  });

  it("a stormy cloud bites whoever flies into it", () => {
    const g = new Game(
      valley,
      plan({ clouds: [{ kind: "thunder", x: 1000, z: 1210, water: 6, up: 60 }] }),
    );
    g.clouds[0].charge = 0.6;
    Object.assign(g.bird, { x: 1000, y: g.clouds[0].y, z: 1206 });
    const news = hold(g, {}, 0.1);
    expect(news.some((n) => n.type === "bolt" && n.hit === "bird")).toBe(true);
    expect(g.bird.dazed).toBeGreaterThan(0.5);
  });

  it("a towed cloud is freed by flying through the rope", () => {
    const g = new Game(
      valley,
      plan({
        clouds: [{ kind: "fleece", x: 1000, z: 1300, water: 3.5, up: 50 }],
        ships: [{ x: 1040, z: 1330, nerve: 2 }],
      }),
    );
    g.ships[0].lair = { x: 1700, z: 1330 };
    let net = false;
    for (let t = 0; t < 40 && !net; t += STEP) {
      Object.assign(g.bird, { x: 400, z: 1100 });
      g.step(REST);
      net = g.news.some((n) => n.type === "ship" && n.what === "net");
    }
    expect(net).toBe(true);
    Object.assign(g.bird, { x: 400, z: 1100 });
    hold(g, {}, 1);
    const r = g.ships[0];
    const c = g.clouds[0];
    expect(c.held).toBe(r.id);
    Object.assign(g.bird, {
      x: (r.x + c.x) / 2,
      y: (r.y + c.y) / 2,
      z: (r.z + c.z) / 2,
      speed: 25,
    });
    const news = hold(g, {}, STEP * 2);
    expect(news.some((n) => n.type === "ship" && n.what === "cut")).toBe(true);
    expect(c.held).toBe(0);
  });

  it("measures how near she passes to the rope", () => {
    const a = { x: 0, y: 0, z: 0 };
    const b = { x: 0, y: 0, z: 10 };
    expect(toRope({ x: 0, y: 3, z: 5 }, a, b)).toBeCloseTo(3);
    expect(toRope({ x: 0, y: 0, z: 14 }, a, b)).toBeCloseTo(4);
  });

  it("the wind weakens in the rain until it is gone", () => {
    const g = new Game(
      valley,
      plan({
        goals: [{ kind: "hunger", ask: "" }],
        hunger: { x: 985, z: 3560 },
        dry: ["pan"],
        clouds: [{ kind: "grey", x: 985, z: 3560, water: 14, up: 50 }],
        start: { x: 985, z: 3300, yaw: Math.PI, up: 60 },
      }),
    );
    const h = g.hunger;
    if (!h) throw new Error("no wind");
    h.mood = "chase";
    const c = g.clouds[0];
    for (let i = 0; i < 2400 && !g.over; i++) {
      Object.assign(c, { x: h.x, z: h.z, pour: 2, swallowed: 0, water: 14 });
      h.belly.length = 0;
      if ((h.mood as string) === "swallow") h.mood = "chase";
      g.step(REST);
    }
    expect(g.over).toBe("won");
  });

  it("the pines burn down if nobody comes", () => {
    const fire = FLIGHTS.find((f) => f.id === "fire") as FlightPlan;
    const g = new Game(valley, fire);
    for (let t = 0; t < 400 && !g.over; t += STEP) {
      g.clouds.length = 0;
      g.step({ ...REST, x: 0.5 });
    }
    expect(g.over).toBe("lost");
    expect(g.time).toBeGreaterThan(60);
  });
});

describe("a flight", () => {
  it("never runs out of clouds", () => {
    const g = new Game(valley, FLIGHTS[1]);
    g.clouds.length = 0;
    hold(g, {}, 1);
    expect(g.clouds.length).toBeGreaterThan(0);
  });

  it("wakes its places, and the river follows", () => {
    const g = new Game(valley, FLIGHTS[0]);
    g.goal = 1;
    g.got = 99;
    hold(g, {}, 14);
    expect(g.over).toBe("won");
    expect(g.river).toBe(735);
    expect(g.green[greenCell(1005, 430)]).toBeGreaterThan(0.9);
  });

  it("tells the story from the top of the valley to the edge", () => {
    expect(new Set(FLIGHTS.map((f) => f.id)).size).toBe(9);
    expect(valleyBefore(9).river).toBe(LENGTH);
    expect(valleyBefore(0).wakes).toHaveLength(0);
  });

  it("hangs every bell in open air", () => {
    const g = new Game(valley, openPlan(3));
    expect(g.hung).toHaveLength(BELL_COUNT);
    for (const b of g.hung) expect(b.y).toBeGreaterThan(valley.ground(b.x, b.z) + 5);
    const b = g.hung[4];
    Object.assign(g.bird, { x: b.x, y: b.y, z: b.z });
    expect(hold(g, {}, STEP).some((n) => n.type === "bell")).toBe(true);
  });
});

describe("the day's sky", () => {
  it("is the same for everyone, new each day, by Kathmandu's clock", () => {
    expect(dailyPlan("2027-01-05")).toEqual(dailyPlan("2027-01-05"));
    expect(dailyPlan("2027-01-05")).not.toEqual(dailyPlan("2027-01-06"));
    expect(nepalDay(Date.UTC(2026, 11, 24, 18, 14))).toBe("2026-12-24");
    expect(nepalDay(Date.UTC(2026, 11, 24, 18, 15))).toBe("2026-12-25");
    expect(dayNumber("2026-12-23")).toBe(1);
  });
});

describe("the save", () => {
  it("survives being broken", () => {
    const bad = '{"done":"many","marks":[1],"bells":[99,-1,2,2,"a"],"daily":{"day":5}}';
    for (const t of [null, "", "{", "[]", "3", '"x"', "null", bad])
      expect(() => readSave(t)).not.toThrow();
    const s = readSave(
      '{"done":99,"bells":[99,2,2],"ended":true,"marks":{"fire":{"time":-4,"whole":1},"nope":{}}}',
    );
    expect(s.done).toBe(9);
    expect(s.bells).toEqual([2]);
    expect(s.marks).toEqual({ fire: { time: 1, whole: false, swift: false } });
  });

  it("comes back as it was", () => {
    let s = finished(fresh(), "first-light", 80, true, false);
    s = finished(s, "first-light", 95, false, true);
    expect(s.marks["first-light"]).toEqual({ time: 80, whole: true, swift: true });
    s = dailyDone(dailyDone(s, "2026-12-30", 90), "2026-12-31", 70);
    expect(s.daily?.streak).toBe(2);
    expect(dailyDone(s, "2027-01-03", 50).daily?.streak).toBe(1);
    expect(readSave(JSON.stringify(s))).toEqual(s);
  });

  it("keeps the green she painted", () => {
    const g = new Float32Array(128 * 256);
    for (let k = 0; k < g.length; k++) g[k] = (Math.floor(k / 256) % 7) / 7;
    const text = packGreen(g);
    expect(packGreen(unpackGreen(text))).toBe(text);
    expect(text.length).toBeLessThan(6000);
    expect(unpackGreen("rubbish").every((v) => v === 0)).toBe(true);
  });

  it("a flight flown again finds its own place dry", () => {
    const green = packGreen(new Float32Array(128 * 256).fill(1));
    const s = { ...fresh(), done: 9, green };
    const k = greenCell(1005, 430);
    expect(worldFor(FLIGHTS[0], s).green[k]).toBe(0);
    expect(worldFor(openPlan(1), s).green[k]).toBe(1);
  }, 60_000);
});
