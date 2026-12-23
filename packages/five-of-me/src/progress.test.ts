import { describe, expect, it } from "vitest";
import { perform } from "./director";
import {
  addFinish,
  allMarks,
  MARKS_IN_ALL,
  marksOf,
  newProgress,
  openRooms,
  packDance,
  readProgress,
  unpackDance,
} from "./progress";
import { packKeys, packPath, unpackKeys, unpackPath } from "./recording";
import { ROOMS } from "./rooms";
import { SOLUTIONS } from "./solutions";
import { World } from "./world";

const [first, second, third] = ROOMS;

describe("recordings as text", () => {
  it("come back the same", () => {
    const { recordings } = perform(first, SOLUTIONS[first.id]);
    for (const r of recordings) {
      if (!r) continue;
      expect(unpackKeys(packKeys(r.keys))).toEqual(r.keys);
      expect(unpackPath(packPath(r.path))).toEqual(r.path);
    }
    expect(unpackKeys("")).toEqual([]);
    expect(unpackPath("")).toEqual([]);
  });

  it("a saved dance still ends at the exit, and is small", () => {
    for (const def of ROOMS) {
      const { recordings } = perform(def, SOLUTIONS[def.id]);
      const dance = JSON.parse(JSON.stringify(packDance(recordings)));
      expect(JSON.stringify(dance).length).toBeLessThan(20_000);
      const world = new World(def, unpackDance(dance)!, -1);
      while (world.wonBy < 0 && world.t < 2000) world.step();
      expect(world.wonBy, def.id).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("progress", () => {
  it("gives a minute each for finishing, for few copies and for a quick time", () => {
    expect(MARKS_IN_ALL).toBe(60);
    const slow = addFinish(newProgress(), first, { copies: 5, ticks: 800 });
    expect(marksOf(first, slow.rooms[first.id])).toEqual({ done: true, few: false, quick: false });
    const few = addFinish(slow, first, { copies: 2, ticks: 900 });
    expect(marksOf(first, few.rooms[first.id])).toEqual({ done: true, few: true, quick: false });
    const quick = addFinish(few, first, { copies: 4, ticks: first.par * 60 });
    expect(marksOf(first, quick.rooms[first.id])).toEqual({ done: true, few: true, quick: true });
    expect(allMarks(quick)).toBe(3);
    expect(marksOf(second, undefined)).toEqual({ done: false, few: false, quick: false });
  });

  it("always leaves two unfinished rooms open", () => {
    expect([...openRooms(newProgress())]).toEqual([first.id, second.id]);
    const p = addFinish(newProgress(), second, { copies: 2, ticks: 100 });
    expect([...openRooms(p)]).toEqual([first.id, second.id, third.id]);
    let all = newProgress();
    for (const def of ROOMS) all = addFinish(all, def, { copies: 1, ticks: 1 });
    expect(openRooms(all).size).toBe(ROOMS.length);
    expect(allMarks(all)).toBe(MARKS_IN_ALL);
  });

  it("survives a broken or foreign save", () => {
    const junk: unknown[] = [
      null,
      3,
      "x",
      [],
      {},
      { rooms: 4 },
      { rooms: [] },
      { v: 9, rooms: null },
    ];
    for (const j of junk) expect(readProgress(j)).toEqual(newProgress());
    const mixed = readProgress({
      rooms: {
        [first.id]: { copies: 2, ticks: 300, dance: "no" },
        [second.id]: { copies: 99, ticks: 300 },
        [third.id]: { copies: 2, ticks: 300.5 },
        nowhere: { copies: 2, ticks: 2 },
      },
    });
    expect(mixed.rooms).toEqual({ [first.id]: { copies: 2, ticks: 300 } });
    expect(unpackDance([["2x40", "1,0x3"], null, null, null, null])).toBeNull();
  });

  it("reads back what it saved", () => {
    const { recordings, world } = perform(first, SOLUTIONS[first.id]);
    const p = addFinish(newProgress(), first, {
      copies: 2,
      ticks: world.t,
      dance: packDance(recordings),
    });
    expect(readProgress(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
});
