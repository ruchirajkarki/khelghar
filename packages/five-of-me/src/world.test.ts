import { describe, expect, it } from "vitest";
import { BODY_H, CRUMBLE_DELAY, GRAB_KEY, JUMP_KEY, LEFT, RIGHT, SLOTS, TILE } from "./constants";
import { perform, replay, type Script, Take } from "./director";
import type { Recording } from "./recording";
import { type PartDef, parseRoom, type RoomDef } from "./room";
import { ROOMS } from "./rooms";
import { SOLUTIONS } from "./solutions";
import { type EventKind, throwSpeed, World } from "./world";

const room = (map: string[], parts: Record<string, PartDef> = {}): RoomDef => ({
  id: map.join("/"),
  name: "Test",
  map,
  parts,
  seconds: 20,
  needs: 1,
  par: 20,
});
const none = (): (Recording | null)[] => new Array(SLOTS).fill(null);
const alone = (def: RoomDef) => new Take(new World(def, none(), 0), 0);
const EXIT: PartDef = { kind: "exit", when: [] };

const HALL = room(["############", "#..........#", "#..........#", "#.S........#", "############"]);

describe("replays", () => {
  it("land on exactly the same spot every time", () => {
    for (const def of ROOMS) {
      const { takes, world } = perform(def, SOLUTIONS[def.id]);
      const a = replay(def, takes);
      const b = replay(def, takes);
      expect(a.t).toBe(world.t);
      expect(a.wonBy).toBe(world.wonBy);
      expect(JSON.stringify(b.actors)).toBe(JSON.stringify(a.actors));
      expect(JSON.stringify(b.cogs)).toBe(JSON.stringify(a.cogs));
    }
  });

  it("keep every position a whole number", () => {
    for (const def of ROOMS) {
      const { world } = perform(def, SOLUTIONS[def.id]);
      for (const b of [...world.actors, ...world.cogs, ...world.solids]) {
        expect(Number.isInteger(b.x) && Number.isInteger(b.y)).toBe(true);
      }
    }
  });

  it("a copy left alone does what you did, to the unit", () => {
    const { recordings, takes } = perform(HALL, [[0, (me) => me.to(6).hop(8).to(3).hop()]]);
    const w = new World(HALL, recordings, -1);
    for (let t = 0; t < takes[0].keys.length; t++) {
      w.step();
      const a = w.actor(0)!;
      expect([a.x, a.y]).toEqual(recordings[0]!.path.slice(2 * t, 2 * t + 2));
    }
  });

  it("a finished copy stands where its run ended", () => {
    const { recordings } = perform(HALL, [[0, (me) => me.to(6)]]);
    const w = new World(HALL, recordings, -1);
    for (let t = 0; t < 600; t++) w.step();
    expect(Math.abs(w.actor(0)!.x - recordings[0]!.path.at(-2)!)).toBeLessThan(80);
    expect(w.actor(0)!.lost).toBe(false);
  });
});

describe("walking and jumping", () => {
  it("clears a step of one tile, never two", () => {
    const step = (h: number) =>
      room([
        "##########",
        "#........#",
        "#........#",
        "#........#",
        h > 1 ? "#....#####" : "#........#",
        "#.S..#####",
        "##########",
      ]);
    expect(alone(step(1)).to(4.5).climb(6, 2).y).toBe(2);
    expect(alone(step(2)).to(4.5).climb(6, 3).y).toBe(1);
  });

  it("stands on another's head, and reaches two tiles up from there", () => {
    const { world } = perform(HALL, [
      [0, (me) => me.to(5).wait(100)],
      [1, (me) => me.to(4).climb(5, 1.9)],
    ]);
    expect(world.actor(1)!.y).toBe(TILE + BODY_H);
    expect(world.actor(1)!.base).toEqual({ on: "actor", i: 0 });
  });

  it("a caretaker with someone on top can't jump, but can carry them along", () => {
    const { world } = perform(HALL, [
      [0, (me) => me.to(5).wait(100).press(JUMP_KEY, 20).press(0, 20).push(1, 60)],
      [1, (me) => me.to(4).climb(5, 1.9).wait(220)],
    ]);
    const [under, over] = [world.actor(0)!, world.actor(1)!];
    expect(under.x).toBeGreaterThan(8 * TILE);
    expect(over.y).toBe(under.y + BODY_H);
    expect(Math.abs(over.x - under.x)).toBeLessThan(700);
  });

  it("a jump off someone who is still in the air doesn't count", () => {
    // Two hops at once from the start, one inside the other: nobody gets a second push.
    const w = new World(
      HALL,
      [{ keys: [JUMP_KEY, 0], path: [0, 0, 0, 0] }, null, null, null, null],
      1,
    );
    let top = 0;
    for (let t = 0; t < 80; t++) {
      w.step(t % 9 < 5 ? JUMP_KEY : 0);
      top = Math.max(top, w.actor(1)!.y);
    }
    expect(top).toBeLessThan(TILE + BODY_H + 1500);
  });

  it("copies are solid once they have come apart, and pass through before that", () => {
    const { recordings } = perform(HALL, [[0, (me) => me.to(5).wait(10)]]);
    const w = new World(HALL, recordings, 1);
    for (let t = 0; t < 20; t++) w.step(RIGHT);
    expect(Math.abs(w.actor(0)!.x - w.actor(1)!.x)).toBeLessThan(20);
    for (let t = 0; t < 40; t++) w.step(0);
    for (let t = 0; t < 200; t++) w.step(RIGHT);
    expect(w.actor(1)!.x + 700).toBeLessThanOrEqual(w.actor(0)!.x);
  });

  it("a blocked copy goes wrong, and says so", () => {
    const { recordings } = perform(HALL, [[0, (me) => me.wait(60).to(10)]]);
    const w = new World(HALL, recordings, 1);
    const kinds = new Set<EventKind>();
    for (let t = 0; t < 30; t++) w.step(RIGHT);
    for (let t = 0; t < 300; t++) {
      w.step(0);
      for (const e of w.events) kinds.add(e.kind);
    }
    expect(w.actor(0)!.lost).toBe(true);
    expect(kinds.has("lost")).toBe(true);
    expect(kinds.has("bump")).toBe(true);
  });

  it("falling into the works ends that run", () => {
    const def = room(["########", "#......#", "#S.....#", "###..###"]);
    const me = alone(def).push(1, 200);
    expect(me.me.out).toBe(true);
    expect(me.keys.length).toBeLessThan(200);
  });
});

describe("cogs", () => {
  const def = room(
    ["##############", "#............#", "#............#", "#.S.c........#", "##############"],
    {
      c: { kind: "cog" },
    },
  );

  it("are picked up, carried, set down and thrown", () => {
    const me = alone(def).to(4.2).grab();
    expect(me.me.held).toBe(0);
    me.to(6);
    expect(Math.abs(me.world.cogs[0].x + 256 - me.x * TILE)).toBeLessThan(3);
    me.setDown().wait(30);
    expect(me.me.held).toBe(-1);
    expect(Math.abs(me.world.cogs[0].x / TILE + 0.25 - me.x)).toBeLessThan(0.1);
    me.grab().face(1).throw(45).wait(90);
    expect(me.world.cogs[0].x / TILE).toBeGreaterThan(me.x + 5);
  });

  it("the longer you hold, the further it goes", () => {
    let last = throwSpeed(1);
    for (let c = 10; c <= 45; c++) {
      const next = throwSpeed(c);
      expect(next.vx).toBeGreaterThanOrEqual(last.vx);
      last = next;
    }
    expect(throwSpeed(200)).toEqual(throwSpeed(45));
  });

  it("can be caught by a later you, straight out of the air", () => {
    const events: EventKind[] = [];
    perform(def, [
      [0, (me) => me.to(4.2).grab().wait(120).throw(30).wait(60)],
      [
        1,
        (me) => {
          me.hop(4).hop(6).to(8.2);
          me.until((w) => {
            events.push(...w.events.map((e) => e.kind));
            return me.me.held >= 0;
          }, GRAB_KEY);
          expect(me.me.held).toBe(0);
        },
      ],
    ]);
    expect(events).toContain("catch");
  });

  it("weigh as much as one of you on a plate", () => {
    const plate = room(["########", "#......#", "#Sc.p..#", "########"], {
      c: { kind: "cog" },
      p: { kind: "plate", signal: "p" },
    });
    const me = alone(plate).to(2.4).grab().to(4.5).setDown().to(1.5).wait(20);
    expect(me.world.on.has("p")).toBe(true);
  });

  it("go through bars that stop you", () => {
    const bars = room(["##########", "#...|....#", "#...|....#", "#Sc.|....#", "##########"], {
      c: { kind: "cog" },
    });
    const me = alone(bars).to(2.2).grab().throw(40).push(1, 100);
    expect(me.x).toBeLessThan(4);
    expect(me.world.cogs[0].x).toBeGreaterThan(5 * TILE);
  });

  it("can't be carried up a step or over a three-tile gap", () => {
    const gap = room(
      ["############", "#..........#", "#..........#", "#Sc........#", "####...#####"],
      {
        c: { kind: "cog" },
      },
    );
    const free = alone(gap).to(4.2).hop(7.8);
    expect(free.me.out).toBe(false);
    expect(free.y).toBe(1);
    const laden = alone(gap).to(2.4).grab().to(4.2).hop(7.8);
    expect(laden.me.out).toBe(true);
    expect(laden.world.cogs[0].out).toBe(true);
  });
});

describe("the machinery", () => {
  it("a plate holds its gate open only while something is on it", () => {
    const def = room(["##########", "#.....G..#", "#S.p..G.E#", "##########"], {
      p: { kind: "plate", signal: "p" },
      G: { kind: "gate", when: ["p"] },
      E: EXIT,
    });
    const me = alone(def).to(3.5).wait(30);
    expect(me.world.solids[0].h).toBe(0);
    me.to(1.5).wait(30);
    expect(me.world.solids[0].h).toBe(2 * TILE);
  });

  it("a heavy plate wants two", () => {
    const def = room(["##########", "#........#", "#S.pp....#", "##########"], {
      p: { kind: "plate", signal: "p", need: 2 },
    });
    const one: Script = [0, (me) => me.to(3.5).wait(60)];
    expect(perform(def, [one]).world.on.has("p")).toBe(false);
    const two = perform(def, [one, [1, (me) => me.wait(20).hop(4.6).wait(20)]]);
    expect(two.world.on.has("p")).toBe(true);
  });

  it("someone on your shoulders weighs on the plate too", () => {
    const def = room(["##########", "#........#", "#........#", "#S.p.....#", "##########"], {
      p: { kind: "plate", signal: "p", need: 2 },
    });
    const { world } = perform(def, [
      [0, (me) => me.to(3.5).wait(60)],
      [1, (me) => me.wait(20).to(2.5).climb(3.5, 1.9).wait(20)],
    ]);
    expect(world.on.has("p")).toBe(true);
  });

  it("a lever ticks back to rest", () => {
    const def = room(["##########", "#........#", "#Sl......#", "##########"], {
      l: { kind: "lever", signal: "l", ticks: 50 },
    });
    const me = alone(def).to(2.4).grab();
    expect(me.world.on.has("l")).toBe(true);
    me.wait(40);
    expect(me.world.on.has("l")).toBe(true);
    me.wait(20);
    expect(me.world.on.has("l")).toBe(false);
  });

  it("a rocker turns over at every new footfall", () => {
    const def = room(["##########", "#........#", "#S.f.....#", "##########"], {
      f: { kind: "flip", signal: "f" },
    });
    const me = alone(def);
    const seen: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      me.to(3.5).wait(20);
      seen.push(me.world.on.has("f"));
      me.to(1.5);
    }
    expect(seen).toEqual([true, false, true]);
  });

  it("a cracked slab holds one crossing", () => {
    const def = room(["##########", "#........#", "#S.......#", "####s#####"], {
      s: { kind: "slab" },
    });
    const me = alone(def).to(6.5).wait(CRUMBLE_DELAY);
    expect(me.me.out).toBe(false);
    expect(me.world.solids[0].gone).toBe(true);
    expect(me.push(-1, 200).me.out).toBe(true);
  });

  const scales = room(
    [
      "############",
      "#..........#",
      "#..........#",
      "#..........#",
      "#....S.....#",
      "##LL####RR##",
      "##..####..##",
      "##..####..##",
      "############",
    ],
    { L: { kind: "pan", pair: "p", drop: 2 }, R: { kind: "pan", pair: "p", drop: 2 } },
  );

  it("the heavier pan sinks and the other climbs by as much", () => {
    const { world } = perform(scales, [[0, (me) => me.to(2.9).wait(200)]]);
    const [l, r] = world.solids;
    expect(l.y - l.homeY).toBe(-2 * TILE);
    expect(r.y - r.homeY).toBe(2 * TILE);
  });

  it("equal loads bring the pans level, and hopping doesn't pump them", () => {
    const { world } = perform(scales, [
      [0, (me) => me.to(4.6).wait(10).to(3).wait(600)],
      [
        1,
        (me) => {
          me.to(8.6).wait(200);
          const high = () => me.world.solids[1].y;
          const rest = high();
          for (let i = 0; i < 6; i++) me.hop();
          expect(Math.abs(high() - rest)).toBeLessThan(30);
        },
      ],
    ]);
    const [l, r] = world.solids;
    expect(Math.abs(l.y - l.homeY)).toBeLessThan(30);
    expect(l.y - l.homeY + (r.y - r.homeY)).toBe(0);
  });

  it("a lift waits rather than crush whoever is under it or squeeze whoever is on it", () => {
    const def = room(
      ["########", "#......#", "#......#", "#......#", "#pS.LL.#", "####..##", "########"],
      {
        p: { kind: "plate", signal: "p" },
        L: { kind: "lift", to: [0, 2], when: ["p"], speed: 40 },
      },
    );
    const { world } = perform(def, [
      [0, (me) => me.to(1.4).wait(90).to(2.6)],
      // Walks under it and stays there.
      [1, (me) => me.wait(70).to(4.8).wait(200)],
    ]);
    const under = world.actor(1)!;
    expect(under.out).toBe(false);
    expect(world.solids[0].y).toBeGreaterThanOrEqual(under.y + BODY_H);
  });

  it("only an open exit lets you out", () => {
    const def = room(["########", "#......#", "#pS...E#", "########"], {
      p: { kind: "plate", signal: "p" },
      E: { kind: "exit", when: ["p"] },
    });
    expect(alone(def).to(6.5).wait(10).world.wonBy).toBe(-1);
    const { world } = perform(def, [
      [0, (me) => me.to(1.5).wait(200)],
      [1, (me) => me.push(1, 200)],
    ]);
    expect(world.wonBy).toBe(1);
  });
});

it("a drawing that makes no sense is refused", () => {
  expect(() => parseRoom(room(["####", "#..#", "####"]))).toThrow("no start");
  expect(() => parseRoom(room(["####", "#Sz#", "####"]))).toThrow('nothing called "z"');
  expect(() => parseRoom(room(["####", "#S#", "####"]))).toThrow("wide");
  expect(() => parseRoom(room(["####", "#S.#", "####"], { E: EXIT }))).toThrow("not on the map");
});

it("walking left and right at once goes nowhere", () => {
  const me = alone(HALL);
  const x = me.me.x;
  me.press(LEFT | RIGHT, 30);
  expect(me.me.x).toBe(x);
});
