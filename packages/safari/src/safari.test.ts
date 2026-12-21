import { describe, expect, it } from "vitest";
import {
  botShots,
  CameraRoll,
  clampShot,
  cleanName,
  cleanRules,
  compareAlbums,
  dailyNumber,
  dailyTrail,
  describePhoto,
  FRAME_H,
  FRAME_W,
  judgeShot,
  makeTrail,
  NAME_MAX,
  nepalDateKey,
  type Photo,
  placeAt,
  pointsFor,
  SHUTTER_MS,
  type Sighting,
  SPECIES,
  scoreAlbum,
  type Trail,
  VIEW_H,
  VIEW_W,
  visibleAt,
} from "./index";

/** A shot right on the animal at its best moment. */
function perfect(s: Sighting) {
  const at = placeAt(s, s.peakAt)!;
  return { t: s.peakAt, x: at.x, y: at.y };
}

describe("species", () => {
  it("every animal has a pose, a fact and a size", () => {
    expect(new Set(SPECIES.map((s) => s.id)).size).toBe(SPECIES.length);
    for (const s of SPECIES) {
      expect(s.pose.length).toBeGreaterThan(3);
      expect(s.fact.length).toBeGreaterThan(10);
      expect(s.w).toBeLessThan(FRAME_W);
      expect(s.h).toBeLessThan(FRAME_H);
    }
  });
});

describe("trail", () => {
  it("is the same for the same seed and differs for another", () => {
    expect(makeTrail("abc", 90_000)).toEqual(makeTrail("abc", 90_000));
    expect(makeTrail("abc", 90_000)).not.toEqual(makeTrail("abd", 90_000));
  });

  it("always has a rhino, sometimes a tiger, and never more than one tiger", () => {
    let tigers = 0;
    for (let i = 0; i < 200; i++) {
      const t = makeTrail(`seed-${i}`, 90_000);
      expect(t.sightings.some((s) => s.species === "rhino")).toBe(true);
      const n = t.sightings.filter((s) => s.species === "tiger").length;
      expect(n).toBeLessThanOrEqual(1);
      tigers += n;
    }
    expect(tigers).toBeGreaterThan(40);
    expect(tigers).toBeLessThan(130);
  });

  it("has enough animals and keeps the best moment on screen", () => {
    const t = makeTrail("x", 90_000);
    expect(t.sightings.length).toBeGreaterThan(20);
    for (const s of t.sightings) {
      expect(s.peakAt).toBeGreaterThanOrEqual(s.showAt);
      expect(s.peakAt).toBeLessThanOrEqual(s.hideAt);
      expect(s.t0).toBeLessThan(t.lengthMs);
      const at = placeAt(s, s.peakAt);
      expect(at).not.toBeNull();
      expect(at!.x).toBeGreaterThan(0);
      expect(at!.x).toBeLessThan(1000);
    }
  });

  it("only shows an animal while it's on screen", () => {
    const s = makeTrail("y", 60_000).sightings[0];
    expect(placeAt(s, s.t0 - 1)).toBeNull();
    expect(placeAt(s, s.t1 + 1)).toBeNull();
    expect(visibleAt(makeTrail("y", 60_000), s.peakAt).some((v) => v.sighting.id === s.id)).toBe(
      true,
    );
  });
});

describe("photos", () => {
  const trail = makeTrail("photo-test", 90_000);
  const rhino = trail.sightings.find((s) => s.species === "rhino")!;

  it("a centred shot at the best moment scores full points", () => {
    const p = judgeShot(trail, perfect(rhino));
    expect(p.species).toBe("rhino");
    expect(p.score).toBeGreaterThanOrEqual(pointsFor("rhino") * 0.95);
    expect(p.stars).toBe(3);
    expect(p.greatMoment).toBe(true);
  });

  it("off-centre or badly timed shots score less", () => {
    const good = judgeShot(trail, perfect(rhino)).score;
    const at = placeAt(rhino, rhino.peakAt)!;
    const offCentre = judgeShot(trail, { t: rhino.peakAt, x: at.x + 90, y: at.y + 40 });
    expect(offCentre.score).toBeLessThan(good);
    const lateT = Math.min(rhino.hideAt - 10, rhino.peakAt + 2000);
    const lateAt = placeAt(rhino, lateT)!;
    const late = judgeShot(trail, { t: lateT, x: lateAt.x, y: lateAt.y });
    if (late.species === "rhino") expect(late.score).toBeLessThan(good);
  });

  it("a photo of empty jungle scores nothing", () => {
    // Far top-left corner, at the very start: nothing has arrived yet.
    const p = judgeShot(trail, { t: 0, x: 0, y: 0 });
    expect(p.species).toBeNull();
    expect(p.score).toBe(0);
  });

  it("album counts the best photo of each animal once", () => {
    const mk = (species: Photo["species"], score: number): Photo => ({
      t: 0,
      x: 0,
      y: 0,
      sighting: 0,
      species,
      score,
      stars: 1,
      framing: 1,
      timing: 1,
      greatMoment: false,
    });
    const a = scoreAlbum([mk("chital", 50), mk("chital", 90), mk("rhino", 200), mk(null, 0)]);
    expect(a.total).toBe(290);
    expect(a.species).toBe(2);
    expect(a.best[0].species).toBe("rhino");
  });

  it("the roll has limited film and a shutter", () => {
    const roll = new CameraRoll(trail, 2);
    expect(roll.take({ t: 1000, x: 500, y: 300 })).not.toBeNull();
    expect(roll.take({ t: 1000 + SHUTTER_MS - 1, x: 500, y: 300 })).toBeNull();
    expect(roll.take({ t: 3000, x: 500, y: 300 })).not.toBeNull();
    expect(roll.refuse({ t: 5000, x: 500, y: 300 })).toBe("Out of film.");
  });
});

describe("bots", () => {
  it("stay within film, take legal shots and better bots score more", () => {
    let weak = 0;
    let strong = 0;
    for (let i = 0; i < 30; i++) {
      const trail: Trail = makeTrail(`b${i}`, 90_000);
      for (const [skill, add] of [
        [0.2, (n: number) => (weak += n)],
        [0.95, (n: number) => (strong += n)],
      ] as const) {
        const shots = botShots(trail, 12, skill, `s${i}`);
        expect(shots.length).toBeLessThanOrEqual(12);
        const roll = new CameraRoll(trail, 12);
        for (const s of shots) roll.take(s);
        expect(roll.photos.length).toBe(shots.length);
        add(roll.album().total);
      }
    }
    expect(strong).toBeGreaterThan(weak);
  });
});

describe("rules and daily", () => {
  it("falls back to defaults for junk", () => {
    expect(cleanRules({ length: 7, film: "x", trail: "nope" })).toEqual({
      length: 90,
      film: 12,
      trail: "fresh",
    });
    expect(cleanRules({ length: 120, film: 16, trail: "daily" })).toEqual({
      length: 120,
      film: 16,
      trail: "daily",
    });
  });

  it("uses the Kathmandu date", () => {
    // 18:20 UTC is already the next day in Nepal (UTC+5:45).
    expect(nepalDateKey(new Date("2026-12-19T18:20:00Z"))).toBe("2026-12-20");
    expect(nepalDateKey(new Date("2026-12-19T18:10:00Z"))).toBe("2026-12-19");
    expect(dailyNumber("2026-12-19")).toBe(1);
    expect(dailyNumber("2026-12-25")).toBe(7);
    expect(dailyTrail("2026-12-20")).toEqual(dailyTrail("2026-12-20"));
    expect(dailyTrail("2026-12-20").lengthMs).toBe(90_000);
  });

  it("cleans names, clamps shots, compares albums, describes photos and checks camera refusals", () => {
    expect(cleanName("  Sagar   Lama  ")).toBe("Sagar Lama");
    expect(cleanName("S".repeat(30))).toHaveLength(NAME_MAX);
    expect(cleanName(null)).toBe("");

    expect(clampShot({ t: 12.4, x: -50, y: -20 })).toEqual({
      t: 12,
      x: Math.round(FRAME_W / 2),
      y: Math.round(FRAME_H / 2),
    });
    expect(clampShot({ t: 12.6, x: 9999, y: 9999 })).toEqual({
      t: 13,
      x: Math.round(VIEW_W - FRAME_W / 2),
      y: Math.round(VIEW_H - FRAME_H / 2),
    });

    const trail = makeTrail("edge-test", 90_000);
    const rhino = trail.sightings.find((s) => s.species === "rhino")!;
    const pPerfect = judgeShot(trail, perfect(rhino));
    expect(describePhoto(pPerfect)).toContain("Great moment:");
    expect(describePhoto({ ...pPerfect, greatMoment: false })).toBe("One-horned rhino");
    expect(describePhoto(judgeShot(trail, { t: 0, x: 0, y: 0 }))).toBe("Just grass and trees");

    const a1 = { total: 400, species: 2, best: [] };
    const a2 = { total: 300, species: 4, best: [] };
    const a3 = { total: 400, species: 3, best: [] };
    expect(compareAlbums(a1, a2)).toBeLessThan(0);
    expect(compareAlbums(a3, a1)).toBeLessThan(0);
    expect(compareAlbums(a1, a1)).toBe(0);

    const roll = new CameraRoll(trail, 3);
    expect(roll.refuse({ t: Number.NaN, x: 100, y: 100 })).toBe("That photo didn't make sense.");
    expect(roll.refuse({ t: 100, x: Number.NaN, y: 100 })).toBe("That photo didn't make sense.");
    expect(roll.refuse({ t: 100, x: 100, y: Number.NaN })).toBe("That photo didn't make sense.");
    expect(roll.refuse({ t: -1, x: 100, y: 100 })).toBe("The ride isn't on.");
    expect(roll.refuse({ t: trail.lengthMs + 1, x: 100, y: 100 })).toBe("The ride isn't on.");
    expect(roll.take({ t: 0, x: 100, y: 100 })).not.toBeNull();
    expect(roll.refuse({ t: SHUTTER_MS - 1, x: 100, y: 100 })).toBe(
      "The shutter is still winding.",
    );
    expect(roll.take({ t: SHUTTER_MS, x: 100, y: 100 })).not.toBeNull();
    expect(roll.take({ t: trail.lengthMs, x: 100, y: 100 })).not.toBeNull();
  });
});
