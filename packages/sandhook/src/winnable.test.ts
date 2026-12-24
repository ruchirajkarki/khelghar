/**
 * Proof that every ride can be won, with a player's own controls. Three pretend
 * riders play: a late and shaky beginner, an average one, and an expert.
 */
import { describe, expect, it } from "vitest";
import {
  BEASTS,
  BOARDS,
  dailyQuest,
  ORDER,
  type Played,
  playThrough,
  QUESTS,
  Ride,
  SKILLS,
} from "./index";

const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
type Runs = Record<keyof typeof SKILLS, Played[]>;

describe("the story", () => {
  const all: Record<string, Runs> = {};

  for (const quest of QUESTS) {
    it(`${quest.title} can be won by anyone`, () => {
      const got: Runs = { beginner: [], average: [], expert: [] };
      for (const name of ["beginner", "average", "expert"] as const) {
        for (let seed = 1; seed <= 3; seed++) {
          got[name].push(playThrough(new Ride(quest, { seed }), SKILLS[name], seed, 600));
        }
      }
      all[quest.id] = got;
      for (const runs of Object.values(got)) for (const r of runs) expect(r.won).toBe(true);
      // Getting better at it shows.
      const trouble = (runs: Played[]) => mean(runs.map((r) => r.falls + r.snaps));
      expect(trouble(got.expert)).toBeLessThanOrEqual(trouble(got.beginner));
      const time = (runs: Played[]) => mean(runs.map((r) => r.time));
      expect(time(got.expert)).toBeLessThan(time(got.beginner) * 1.02);
      // The Swift mark is there to be had.
      expect(Math.min(...got.expert.map((r) => r.time))).toBeLessThanOrEqual(quest.par);
    }, 240_000);
  }

  it("swinging wide passes the beast at close to twice its speed", () => {
    for (const id of ["moller", "kesh", "tarrow"] as const) {
      expect(Math.max(...all[id].expert.map((r) => r.top))).toBeGreaterThan(
        BEASTS[id].cruise * 1.8,
      );
    }
  });

  it("fills a good part of half an hour", () => {
    const minutes = QUESTS.reduce((s, q) => s + mean(all[q.id].average.map((r) => r.time)), 0) / 60;
    expect(minutes).toBeGreaterThan(17);
    expect(minutes).toBeLessThan(35);
  });
});

describe("the daily ride", () => {
  it("can be won every day for two months, by an average rider", () => {
    const seen = new Set<string>();
    for (let day = 1; day <= 60; day++) {
      const quest = dailyQuest(day);
      seen.add(quest.beast ?? "");
      const played = playThrough(new Ride(quest), SKILLS.average, day, 600);
      expect(played, `day ${day}`).toMatchObject({ won: true });
    }
    expect([...seen].sort()).toEqual([...ORDER].sort());
  }, 400_000);

  it("is the same for everyone on the same day", () => {
    expect(dailyQuest(12)).toEqual(dailyQuest(12));
    expect(dailyQuest(12)).not.toEqual(dailyQuest(13));
  });
});

it("can be won on every board, and with the gentler beasts", () => {
  const quest = QUESTS[2];
  for (const board of BOARDS) {
    expect(playThrough(new Ride(quest, { board }), SKILLS.average, 4, 600).won).toBe(true);
  }
  expect(playThrough(new Ride(quest, { gentle: true }), SKILLS.beginner, 4, 600).won).toBe(true);
}, 120_000);
