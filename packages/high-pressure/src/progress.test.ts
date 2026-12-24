import { describe, expect, it } from "vitest";
import type { Result } from "./game";
import { ORDER } from "./places";
import { fresh, open, read, record, streak } from "./progress";

const done = (o: Partial<Result> = {}): Result => ({
  time: 100,
  kept: 0.7,
  cross: 0,
  catches: 0,
  tortoise: false,
  brass: 2,
  ...o,
});

describe("the save", () => {
  it("survives anything", () => {
    for (const junk of [
      null,
      3,
      "x",
      [],
      { places: 4 },
      { places: { bakery: null } },
      { settings: { look: "fast", level: "ultra" } },
      { places: { bakery: { time: Number.NaN } } },
    ])
      expect(read(junk)).toEqual(fresh());
    expect(
      read(JSON.parse(JSON.stringify(record(fresh(), "bakery", done())))).places.bakery,
    ).toEqual({ brass: 2, time: 100, kept: 0.7, tortoise: false });
  });

  it("drops places and nights that don't exist, and tames numbers", () => {
    const p = read({
      places: { castle: done(), bakery: done({ brass: 99, kept: 5 }) },
      nights: { tomorrow: done(), "2026-12-24": done() },
    });
    expect(Object.keys(p.places)).toEqual(["bakery"]);
    expect(p.places.bakery.brass).toBe(3);
    expect(p.places.bakery.kept).toBe(1);
    expect(Object.keys(p.nights)).toEqual(["2026-12-24"]);
  });

  it("keeps the best of each go, and ignores a lost one", () => {
    let p = record(fresh(), "bakery", done({ time: 90, brass: 1 }));
    p = record(p, "bakery", done({ time: 140, brass: 3, tortoise: true }));
    expect(p.places.bakery).toEqual({ brass: 3, time: 90, kept: 0.7, tortoise: true });
    expect(record(p, "toys", done({ brass: 0 }))).toBe(p);
  });

  it("opens one call at a time", () => {
    let p = fresh();
    expect(open(p)).toEqual(["bakery"]);
    p = record(p, "bakery", done());
    expect(open(p)).toEqual(["bakery", "toys"]);
    for (const id of ORDER) p = record(p, id, done());
    expect(open(p)).toEqual(ORDER);
  });

  it("counts nights in a row", () => {
    let p = fresh();
    for (const d of ["2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01"])
      p = record(p, d, done(), true);
    expect(streak(p, "2027-01-01")).toBe(4);
    expect(streak(p, "2027-01-02")).toBe(4);
    expect(streak(p, "2027-01-03")).toBe(0);
  });
});
