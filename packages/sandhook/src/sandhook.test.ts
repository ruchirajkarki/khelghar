import { describe, expect, it, vi } from "vitest";
import {
  apart,
  BEASTS,
  Beast,
  BOARDS,
  Board,
  boardOf,
  DT,
  dayNumber,
  frame,
  fresh,
  GLASS,
  type Hands,
  hasBoard,
  isProgress,
  Land,
  type Landing,
  marksFor,
  ORDER,
  openRides,
  Pilot,
  QUESTS,
  Ride,
  Rope,
  random,
  record,
  recordDaily,
  SINK,
  SKILLS,
  v3,
  WORLD,
} from "./index";

// Building a land takes a second or two on a busy machine.
vi.setConfig({ testTimeout: 60_000 });

const still: Hands = { steer: 0, hold: false, pull: 0 };
const quest = (id: string) => {
  const q = QUESTS.find((x) => x.id === id);
  if (!q) throw new Error(id);
  return q;
};

describe("the land", () => {
  const land = new Land({ style: "open", seed: 3 });

  it("meets itself where it repeats", () => {
    for (const [x, z] of [
      [3, 900],
      [2047, 12],
      [700, 2046.5],
    ]) {
      expect(land.height(x + WORLD, z)).toBeCloseTo(land.height(x, z), 5);
      expect(land.height(x, z - WORLD)).toBeCloseTo(land.height(x, z), 5);
    }
    expect(Math.abs(land.height(WORLD - 0.01, 500) - land.height(0.01, 500))).toBeLessThan(0.05);
    expect(apart(10, WORLD - 10)).toBe(20);
  });

  it("is the same land from the same seed", () => {
    const again = new Land({ style: "open", seed: 3 });
    expect(again.height(321, 654)).toBe(land.height(321, 654));
    const other = new Land({ style: "open", seed: 4 });
    expect(other.height(321, 654)).not.toBe(land.height(321, 654));
  });

  it("has dunes worth riding: steep enough to fly off, never a cliff", () => {
    let steep = 0;
    let low = 1e9;
    let high = -1e9;
    const n = v3();
    for (let i = 0; i < 4000; i++) {
      const x = (i * 137.5) % WORLD;
      const z = (i * 71.3) % WORLD;
      land.normal(n, x, z);
      steep = Math.max(steep, (Math.acos(n.y) * 180) / Math.PI);
      const h = land.height(x, z);
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
    expect(steep).toBeGreaterThan(18);
    expect(steep).toBeLessThan(50);
    expect(high - low).toBeGreaterThan(22);
  });

  it("puts glass, soft sand and cracks where the rides need them", () => {
    const glass = new Land(quest("kesh").land);
    expect(glass.ground.filter((g) => g === GLASS).length).toBeGreaterThan(4000);
    const soft = new Land(quest("sinks").land);
    expect(soft.under(1000, 500)).toBe(SINK);
    expect(soft.under(300, 500)).not.toBe(SINK);
    const cracked = new Land(quest("chasms").land);
    expect(cracked.height(1006, 1024)).toBeLessThan(cracked.height(960, 1024) - 30);
  });
});

describe("the board", () => {
  const flat = new Land({ style: "open", seed: 1 });
  flat.grid.fill(0);

  it("settles at a steady speed on the flat, and turns the way you lean", () => {
    const b = new Board();
    b.place(flat, 0, 0, 0, 0);
    for (let i = 0; i < 600; i++) b.step(flat, 0, false, DT);
    expect(b.speed).toBeGreaterThan(8);
    expect(b.speed).toBeLessThan(14);
    expect(Math.abs(b.pos.z)).toBeLessThan(0.01);
    for (let i = 0; i < 40; i++) b.step(flat, 1, false, DT);
    expect(b.yaw).toBeGreaterThan(0.4);
    expect(b.pos.z).toBeGreaterThan(0);
  });

  it("slides along its length and not across it", () => {
    const b = new Board();
    b.place(flat, 0, 0, 0, 0);
    b.vel.x = 14;
    b.vel.z = 14;
    for (let i = 0; i < 60; i++) b.step(flat, 0, false, DT);
    expect(Math.abs(b.vel.z)).toBeLessThan(1);
    expect(b.vel.x).toBeGreaterThan(9);
  });

  it("slides about on glass, less on the board made for it", () => {
    const glass = new Land({ style: "open", seed: 1 });
    glass.grid.fill(0);
    glass.ground.fill(GLASS);
    const slip = (land: Land, board: number) => {
      const b = new Board();
      b.spec = BOARDS[board];
      b.place(land, 0, 0, 0, 0);
      b.vel.x = 14;
      b.vel.z = 14;
      for (let i = 0; i < 12; i++) b.step(land, 0, false, DT);
      return Math.abs(b.vel.z);
    };
    expect(slip(glass, 0)).toBeGreaterThan(slip(flat, 0) + 1);
    expect(slip(glass, 3)).toBeLessThan(slip(glass, 0));
  });

  const drop = (b: Board) => {
    let landed: Landing | null = null;
    let top = 0;
    for (let i = 0; i < 200 && !landed; i++) {
      landed = b.step(flat, 0, false, DT);
      top = Math.max(top, b.pos.y);
    }
    return { landed: landed as Landing | null, top };
  };

  it("hops when it's let up, and lands", () => {
    const b = new Board();
    b.place(flat, 0, 0, 0, 14);
    b.hop(1);
    const { landed, top } = drop(b);
    expect(top).toBeGreaterThan(0.6);
    expect(landed?.clean).toBeGreaterThan(0.6);
  });

  it("falls when it comes down sideways", () => {
    const b = new Board();
    b.place(flat, 0, 0, 0, 20);
    b.hop(1);
    b.yaw = Math.PI / 2;
    expect(drop(b).landed?.clean).toBe(-1);
  });
});

describe("the rope", () => {
  const pull = (far: number, strong = 1) => {
    const rope = new Rope();
    rope.strong = strong;
    const b = new Board();
    rope.hold(20);
    let gone = 0;
    for (let i = 1; i <= 600 && !gone; i++) {
      if (rope.step(b, v3(far, 1.1, 0), v3(), DT)) gone = i * DT;
    }
    return { rope, gone };
  };

  it("is slack inside its length, and winds in", () => {
    const { rope, gone } = pull(12);
    expect(gone).toBe(0);
    expect(rope.tension).toBe(0);
    expect(rope.length).toBeCloseTo(12, 1);
  });

  it("holds an ordinary pull and snaps under too much, later if it's better rope", () => {
    expect(pull(21).gone).toBe(0);
    const plain = pull(25).gone;
    expect(plain).toBeGreaterThan(0.3);
    expect(pull(25, 1.25).gone).toBeGreaterThan(plain);
  });
});

describe("a beast", () => {
  const land = new Land({ style: "open", seed: 3 });

  it("lays its body along the way its head went", () => {
    const b = new Beast(BEASTS.moller, random(1));
    b.put(land, 500, 500, 0);
    for (let i = 0; i < 300; i++) {
      b.aim = i * 0.006;
      b.step(land, DT);
    }
    const at = v3();
    let last = b.spine(v3(), 0);
    for (let s = 0.5; s <= 27; s += 0.5) {
      b.spine(at, s);
      const d = Math.hypot(at.x - last.x, at.y - last.y, at.z - last.z);
      expect(d).toBeGreaterThan(0.2);
      expect(d).toBeLessThan(0.62);
      last = { ...at };
    }
  });

  it("has a back you can stand on: up at the middle, down at the edges", () => {
    const b = new Beast(BEASTS.kesh, random(1));
    b.put(land, 500, 500, 0.7);
    const f = frame();
    const mid = b.skin(v3(), f, 12, 0);
    const right = b.skin(v3(), f, 12, 1);
    const left = b.skin(v3(), f, 12, -1);
    expect(mid.y).toBeGreaterThan(right.y);
    expect(mid.y).toBeGreaterThan(left.y);
    const across = (right.x - left.x) * f.right.x + (right.z - left.z) * f.right.z;
    expect(across).toBeGreaterThan(3);
  });

  it("has iron only where someone can reach it", () => {
    for (const id of ORDER) {
      const { spikes, ridges, length } = BEASTS[id];
      expect(spikes.length).toBeGreaterThanOrEqual(3);
      for (const s of spikes) {
        expect(s.s).toBeLessThan(length * 0.7);
        const covered = ridges.some(
          (r) => s.s > r.from && s.s < r.to && s.a > r.left && s.a < r.right,
        );
        expect(covered).toBe(false);
      }
      // Every ridge leaves a way round.
      for (const r of ridges) expect(r.left > -0.75 || r.right < 0.75).toBe(true);
    }
  });
});

describe("a ride", () => {
  it("puts you on the move, with something to hook, within five seconds", () => {
    const r = new Ride(QUESTS[0]);
    let found = 0;
    for (let i = 0; i < 300 && !found; i++) {
      r.step(still);
      if (r.target) found = r.time;
    }
    expect(found).toBeGreaterThan(0);
    expect(r.board.speed).toBeGreaterThan(8);
  });

  it("throws a hook while you hold, and lets go when you do", () => {
    const r = new Ride(QUESTS[0]);
    while (!r.target && r.time < 6) r.step(still);
    for (let i = 0; i < 60; i++) r.step({ steer: 0, hold: true, pull: 0 });
    expect(r.hooked?.kind).toBe("beast");
    expect(r.rope.held).toBe(true);
    r.step(still);
    expect(r.hooked).toBeNull();
  });

  it("won't let you climb on until the beast has tired", () => {
    const r = new Ride(QUESTS[0], { seed: 2 });
    const p = new Pilot(SKILLS.average, 2);
    while (r.mode !== "vault" && r.time < 200) {
      r.step(p.play(r));
      if (r.canVault) expect(r.beasts[0].puff).toBeLessThanOrEqual(0.5);
    }
    expect(r.mode).toBe("vault");
  });

  it("throws you off if you don't hold on, and has you riding again in two seconds", () => {
    const r = new Ride(QUESTS[0], { seed: 2 });
    const p = new Pilot(SKILLS.average, 2);
    while (r.mode !== "back" && r.time < 200) r.step(p.play(r));
    // Stand about with your hands in your pockets, with a long way to walk.
    r.beasts[0].iron = [false, false, true];
    let thrown = 0;
    let back = 0;
    for (let i = 0; i < 1500 && !back; i++) {
      r.step(still);
      if (r.mode === "thrown" && !thrown) thrown = r.time;
      if (thrown && r.mode === "board") back = r.time;
    }
    expect(thrown).toBeGreaterThan(0);
    expect(back - thrown).toBeLessThan(2.2);
  });

  it("loses your grip if you haul while the hide is clenched", () => {
    const r = new Ride(QUESTS[0], { seed: 3 });
    const p = new Pilot(SKILLS.expert, 3);
    while (r.mode !== "heave" && r.time < 300) r.step(p.play(r));
    let slipped = false;
    for (let i = 0; i < 600 && r.mode === "heave"; i++) {
      r.events.length = 0;
      r.step({ steer: 0, hold: true, pull: 1 });
      slipped ||= r.events.some((e) => e.type === "slip");
    }
    expect(slipped).toBe(true);
  });

  it("leaves the beast free of iron, and swimming beside you", () => {
    const r = new Ride(quest("grindle"), { seed: 1 });
    const p = new Pilot(SKILLS.expert, 1);
    while (r.mode !== "done" && r.time < 500) r.step(p.play(r));
    expect(r.beasts[0].mood).toBe("free");
    expect(r.beasts[0].iron).toEqual([false, false, false]);
  });

  it("brings a friend up under you where a board can't go", () => {
    const r = new Ride(quest("sinks"));
    r.board.place(r.land, 740, 1024, 0, 20);
    for (let i = 0; i < 120 && r.friend < 0; i++) r.step(still);
    expect(r.friend).toBe(0);
    expect(r.beasts[0].shape.id).toBe("moller");
  });
});

describe("what's kept", () => {
  const tally = {
    time: 60,
    snaps: 0,
    falls: 1,
    style: 10,
    flags: 0,
    best: 0,
    iron: 3,
    topSpeed: 30,
    longest: 1,
  };

  it("opens rides one after another, and gives marks and boards", () => {
    const p = fresh();
    expect(openRides(p)).toBe(1);
    expect(record(p, QUESTS[0], tally, ["bowl"])).toMatchObject({
      first: true,
      marks: [true, true, true],
      relics: ["bowl"],
      ending: false,
    });
    expect(openRides(p)).toBe(2);
    expect(hasBoard(p, "keel")).toBe(false);
    const second = record(p, QUESTS[1], { ...tally, time: 999 }, ["comb"]);
    expect(second.boards.map((b) => b.id)).toEqual(["keel"]);
    expect(p.best.sinks.marks[0]).toBe(false);
    // A worse run later takes nothing away.
    record(p, QUESTS[0], { ...tally, time: 500, falls: 9 }, []);
    expect(p.best.moller).toMatchObject({ time: 60, marks: [true, true, true] });
    expect(marksFor(QUESTS[0], { ...tally, falls: 9 }, [])).toEqual([true, false, false]);
  });

  it("ends once", () => {
    const p = fresh();
    expect(record(p, QUESTS[9], tally, []).ending).toBe(true);
    expect(record(p, QUESTS[9], tally, []).ending).toBe(false);
  });

  it("counts days running, by the date in Kathmandu", () => {
    const p = fresh();
    expect(recordDaily(p, 5, 100)).toEqual({ faster: true, streak: 1 });
    expect(recordDaily(p, 5, 120)).toEqual({ faster: false, streak: 1 });
    expect(p.daily.time).toBe(100);
    expect(recordDaily(p, 6, 130).streak).toBe(2);
    expect(recordDaily(p, 9, 90).streak).toBe(1);
    expect(dayNumber(Date.UTC(2026, 11, 22, 18, 14))).toBe(0);
    expect(dayNumber(Date.UTC(2026, 11, 22, 18, 16))).toBe(1);
  });

  it("turns away saves that are broken or from somewhere else", () => {
    expect(isProgress(fresh())).toBe(true);
    const broken = [
      null,
      3,
      "x",
      {},
      { ...fresh(), v: 2 },
      { ...fresh(), relics: [1] },
      { ...fresh(), best: { moller: { time: "fast" } } },
      { ...fresh(), daily: null },
      { ...fresh(), scrap: Number.NaN },
    ];
    for (const x of broken) expect(isProgress(x)).toBe(false);
    expect(boardOf({ ...fresh(), board: "runner" }).id).toBe("plank");
  });

  it("names ten finds, each once", () => {
    const ids = QUESTS.flatMap((q) => q.relics.map((r) => r.id));
    expect(new Set(ids).size).toBe(10);
  });
});
