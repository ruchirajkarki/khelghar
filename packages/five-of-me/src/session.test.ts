import { describe, expect, it } from "vitest";
import { JUMP_KEY, LEFT, RIGHT } from "./constants";
import recorded from "./recorded.json";
import { unpackKeys } from "./recording";
import { ROOMS, roomById } from "./rooms";
import { DOING, Session } from "./session";

const FIRST = ROOMS[0];
const press = (s: Session, keys: number, steps: number) => {
  for (let i = 0; i < steps; i++) s.step(keys);
};

describe("a visit to a room", () => {
  it("plays every recorded solution to a win, the way the game does", () => {
    for (const def of ROOMS) {
      const s = new Session(def);
      const takes = (recorded as Record<string, { slot: number; keys: string }[]>)[def.id];
      for (const [i, take] of takes.entries()) {
        s.pick(take.slot);
        for (const k of unpackKeys(take.keys)) {
          // Time only starts with the first key, so wait with both arrows (which cancel out).
          s.step(s.phase === "ready" && !k ? LEFT | RIGHT : k);
        }
        if (i < takes.length - 1) s.rewind();
      }
      expect(s.phase, def.id).toBe("won");
      expect(s.copies, def.id).toBe(def.needs);
      expect(s.frames.length, def.id).toBe(s.world.t + 1);
    }
  });

  it("waits for you before the clock starts", () => {
    const s = new Session(FIRST);
    press(s, 0, 100);
    expect(s.phase).toBe("ready");
    expect(s.world.t).toBe(0);
    s.step(RIGHT);
    expect(s.phase).toBe("running");
  });

  it("a rewind keeps the run and hands over to the next of you", () => {
    const s = new Session(FIRST);
    press(s, LEFT, 40);
    expect(s.rewind()).toEqual({ kept: true });
    expect(s.slot).toBe(1);
    expect(s.copies).toBe(2);
    expect(s.world.t).toBe(0);
    expect(s.recordings[0]!.keys).toHaveLength(40);
  });

  it("a slip of the thumb isn't kept", () => {
    const s = new Session(FIRST);
    press(s, LEFT, 5);
    expect(s.rewind()).toEqual({ kept: false });
    expect(s.slot).toBe(0);
    expect(s.plans[0]).toBeNull();
  });

  it("time runs out by itself", () => {
    const s = new Session(FIRST);
    press(s, LEFT, s.ticks + 50);
    expect(s.phase).toBe("over");
    expect(s.world.t).toBe(s.ticks);
    expect(s.rewind().kept).toBe(true);
  });

  it("a fall is forgotten, and the old run survives a bad second try", () => {
    const s = new Session(roomById("over-the-gap")!);
    press(s, LEFT, 30);
    s.rewind();
    const old = s.recordings[0];
    s.pick(0);
    press(s, RIGHT, 300);
    expect(s.phase).toBe("over");
    expect(s.rewind().kept).toBe(false);
    expect(s.recordings[0]).toBe(old);
  });

  it("any one copy can be done again or wiped without touching the others", () => {
    const s = new Session(FIRST);
    for (let i = 0; i < 3; i++) {
      press(s, i % 2 ? RIGHT : LEFT, 30 + i);
      s.rewind();
    }
    const [a, , c] = s.recordings;
    s.pick(1);
    expect(s.copies).toBe(3);
    press(s, JUMP_KEY, 60);
    s.rewind();
    expect(s.recordings[0]).toBe(a);
    expect(s.recordings[2]).toBe(c);
    expect(s.recordings[1]!.keys).toHaveLength(60);
    expect(s.slot).toBe(3);
    s.wipe(0);
    expect(s.recordings[0]).toBeNull();
    expect(s.recordings[2]).toBe(c);
    expect(s.slot).toBe(0);
  });

  it("with all five set you watch, unless you pick one to do again", () => {
    const s = new Session(FIRST);
    for (let i = 0; i < 5; i++) {
      press(s, LEFT, 20);
      s.rewind();
    }
    expect(s.full).toBe(true);
    expect(s.slot).toBe(-1);
    expect(s.copies).toBe(5);
    press(s, RIGHT, 30);
    expect(s.world.t).toBe(30);
    expect(s.rewind().kept).toBe(false);
    expect(s.full).toBe(true);
  });

  it("notes what everyone is doing, for the strip", () => {
    const s = new Session(FIRST);
    press(s, LEFT, 42);
    press(s, 0, 60);
    const { doing } = s.plans[0]!;
    expect(doing).toHaveLength(102);
    expect(doing).toContain(DOING.walking);
    expect(doing.at(-1)).toBe(DOING.plate);
  });
});
