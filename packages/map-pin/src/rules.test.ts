import { describe, expect, it } from "vitest";
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  botPin,
  CATEGORIES,
  cleanSettings,
  DEFAULT_SETTINGS,
  dailyNumber,
  dailyTargets,
  distanceKm,
  distanceToAreaKm,
  districtOf,
  fromBoard,
  haversineKm,
  inNepal,
  inPolygons,
  isCategory,
  type LonLat,
  MAX_POINTS,
  MapPinRace,
  NEPAL_MAP,
  nepalDateKey,
  PERFECT_KM,
  POINT_PLACES,
  pickTargets,
  pointsFor,
  REVEAL_MS,
  resultEmoji,
  scorePin,
  seededRandom,
  svgPath,
  TARGETS,
  targetById,
  toBoard,
} from "./index";

const kathmandu = targetById("district:kathmandu")!;
const everest = targetById("peak:everest")!;

describe("map data", () => {
  it("has 77 districts in 7 provinces", () => {
    expect(NEPAL_MAP.districts).toHaveLength(77);
    expect(new Set(NEPAL_MAP.districts.map((d) => d.province)).size).toBe(7);
    expect(NEPAL_MAP.provinces).toHaveLength(7);
  });

  it("puts each district's label point inside the district and inside Nepal", () => {
    for (const d of NEPAL_MAP.districts) {
      expect(inPolygons(d.label, d.polygons), d.name).toBe(true);
      expect(inNepal(d.label), d.name).toBe(true);
    }
  });

  it("knows well-known towns' districts", () => {
    const at = (p: LonLat) =>
      NEPAL_MAP.districts.filter((d) => inPolygons(p, d.polygons)).map((d) => d.id);
    expect(at([85.324, 27.7172])).toEqual(["kathmandu"]); // Kathmandu Durbar area
    expect(at([83.9856, 28.2096])).toEqual(["kaski"]); // Pokhara
    expect(at([87.2718, 26.4525])).toEqual(["morang"]); // Biratnagar
  });

  it("uses the official 2020 outline, with Lipulekh, Kalapani and Limpiyadhura in Darchula", () => {
    const darchula = NEPAL_MAP.districts.find((d) => d.id === "darchula")!;
    const northmost = Math.max(
      ...darchula.polygons.flatMap((p) => p[0].filter((_, i) => i % 2 === 1)),
    );
    // The older map stops near 30.25°N here; the 2020 map reaches about 30.47°N.
    expect(northmost).toBeGreaterThan(30.4);
    expect(inPolygons([81.023, 30.222], darchula.polygons)).toBe(true); // Lipulekh pass area
  });

  it("leaves places outside Nepal outside", () => {
    expect(inNepal([77.209, 28.6139])).toBe(false); // Delhi
    expect(inNepal([91.1172, 29.6469])).toBe(false); // Lhasa
  });
});

describe("places", () => {
  it("has unique ids and every category", () => {
    expect(new Set(TARGETS.map((t) => t.id)).size).toBe(TARGETS.length);
    for (const c of CATEGORIES)
      expect(
        TARGETS.some((t) => t.category === c.id),
        c.id,
      ).toBe(true);
  });

  it("puts every place in Nepal, in or on the edge of the district its source names", () => {
    for (const p of POINT_PLACES) {
      // Border peaks sit on the line, so allow a short way outside the outline.
      const fromNepal = distanceToAreaKm(p.at, NEPAL_MAP.outline);
      expect(fromNepal, p.name).toBeLessThan(1);
      if (!p.district) continue;
      const d = NEPAL_MAP.districts.find((x) => x.id === p.district);
      expect(d, `${p.name}: district ${p.district}`).toBeDefined();
      expect(distanceToAreaKm(p.at, d!.polygons), p.name).toBeLessThan(1);
    }
  });
});

describe("distance and scoring", () => {
  it("measures great-circle distance", () => {
    // Kathmandu to Pokhara is about 140 km as the crow flies.
    expect(haversineKm([85.324, 27.7172], [83.9856, 28.2096])).toBeGreaterThan(135);
    expect(haversineKm([85.324, 27.7172], [83.9856, 28.2096])).toBeLessThan(145);
  });

  it("counts any pin inside the district as a hit", () => {
    expect(distanceKm(kathmandu, [85.324, 27.7172])).toBe(0);
    expect(pointsFor(0, "district")).toBe(MAX_POINTS);
    const pokhara = distanceKm(kathmandu, [83.9856, 28.2096]);
    expect(pokhara).toBeGreaterThan(100);
    expect(pokhara).toBeLessThan(140);
  });

  it("gives full points near a point, then halves every 50 km", () => {
    expect(pointsFor(2, "peak")).toBe(1000);
    expect(pointsFor(53, "peak")).toBe(500);
    expect(pointsFor(103, "peak")).toBe(250);
    expect(pointsFor(50, "district")).toBe(500);
    expect(pointsFor(Number.NaN, "lake")).toBe(0);
    expect(distanceKm(everest, everest.at)).toBe(0);
  });
});

describe("board projection", () => {
  it("round-trips and fits Nepal on the board", () => {
    const [x, y] = toBoard([85.324, 27.7172]);
    const back = fromBoard(x, y);
    expect(back[0]).toBeCloseTo(85.324, 6);
    expect(back[1]).toBeCloseTo(27.7172, 6);
    for (const poly of NEPAL_MAP.outline)
      for (let i = 0; i < poly[0].length; i += 2) {
        const [bx, by] = toBoard([poly[0][i], poly[0][i + 1]]);
        expect(bx).toBeGreaterThan(0);
        expect(by).toBeGreaterThan(0);
        expect(bx).toBeLessThan(BOARD_WIDTH);
        expect(by).toBeLessThan(BOARD_HEIGHT);
      }
  });
});

describe("picking places", () => {
  it("is the same for the same seed and mixes the categories", () => {
    const a = pickTargets("x", 10, DEFAULT_SETTINGS.categories);
    expect(a.map((t) => t.id)).toEqual(
      pickTargets("x", 10, DEFAULT_SETTINGS.categories).map((t) => t.id),
    );
    expect(new Set(a.map((t) => t.id)).size).toBe(10);
    for (const c of CATEGORIES)
      expect(a.filter((t) => t.category === c.id).length).toBeGreaterThanOrEqual(2);
  });

  it("keeps to the chosen categories", () => {
    const a = pickTargets("y", 20, ["lake"]);
    expect(a.every((t) => t.category === "lake")).toBe(true);
    expect(a.length).toBe(15); // only 15 lakes: never repeats one
  });

  it("gives everyone the same daily by the Kathmandu date", () => {
    expect(nepalDateKey(new Date("2026-12-19T18:15:00Z"))).toBe("2026-12-20");
    expect(nepalDateKey(new Date("2026-12-19T18:14:00Z"))).toBe("2026-12-19");
    expect(dailyNumber("2026-12-19")).toBe(1);
    expect(dailyTargets("2026-12-20").map((t) => t.id)).toEqual(
      dailyTargets("2026-12-20").map((t) => t.id),
    );
    expect(dailyTargets("2026-12-20").map((t) => t.id)).not.toEqual(
      dailyTargets("2026-12-21").map((t) => t.id),
    );
  });

  it("cleans settings", () => {
    expect(cleanSettings({ count: 99, categories: ["nope"], seconds: "x", borders: "?" })).toEqual(
      DEFAULT_SETTINGS,
    );
    expect(
      cleanSettings({ count: 5, categories: ["peak", "lake"], seconds: 30, borders: "none" }),
    ).toEqual({
      count: 5,
      categories: ["peak", "lake"],
      seconds: 30,
      borders: "none",
    });
  });
});

describe("bots", () => {
  it("always pin on the map, usually near the answer", () => {
    const rand = seededRandom(1);
    let near = 0;
    for (let i = 0; i < 200; i++) {
      const t = TARGETS[i % TARGETS.length];
      const p = botPin(t, rand);
      expect(inNepal(p)).toBe(true);
      if (distanceKm(t, p) < 120) near++;
    }
    expect(near).toBeGreaterThan(150);
  });
});

describe("the race table", () => {
  function table() {
    const t = new MapPinRace();
    t.addPlayer("Asha", "human");
    t.addPlayer("Bot Pema", "bot");
    t.settings = { ...DEFAULT_SETTINGS, count: 5 };
    t.start("seed", 0);
    return t;
  }

  it("hides the place's location and others' pins while pinning", () => {
    const t = table();
    t.pin(1, [85.3, 27.7], 1000);
    const view = t.viewFor(0);
    expect(view.current).toEqual({
      name: t.targets[0].name,
      category: t.targets[0].category,
      endsAt: 15_000,
    });
    expect(JSON.stringify(view)).not.toContain(String(t.targets[0].at[0]));
    expect(view.yourPin).toBeNull();
    expect(view.players.find((p) => p.seat === 1)?.pinned).toBe(true);
  });

  it("takes one pin per place, in time and in Nepal", () => {
    const t = table();
    expect(t.pin(0, [77.2, 28.6], 1000)).toBe(false); // Delhi
    expect(t.pin(0, [85.3, 27.7], 99_000)).toBe(false); // too late
    expect(t.pin(0, [85.3, 27.7], 1000)).toBe(true);
    expect(t.pin(0, [84, 28], 1000)).toBe(false); // already pinned
    expect(t.allPinned()).toBe(false);
    expect(t.pin(1, [85.3, 27.7], 1000)).toBe(true);
    expect(t.allPinned()).toBe(true);
  });

  it("scores, reveals and finishes with the closest pins winning", () => {
    const t = table();
    for (let r = 0; r < 5; r++) {
      const target = t.current()!;
      t.pin(0, target.at, r * 10_000 + 1);
      t.pin(1, botPin(target, seededRandom(r), 200), r * 10_000 + 1);
      t.closeRound(r * 10_000 + 2);
      expect(t.stage).toBe("reveal");
      expect(t.revealUntil).toBe(r * 10_000 + 2 + REVEAL_MS);
      expect(t.viewFor(1).history[r].target.id).toBe(target.id);
      t.openNext(r * 10_000 + 3);
    }
    expect(t.stage).toBe("finished");
    expect(t.player(0)!.total).toBe(5000);
    expect(t.winners()).toEqual([0]);
  });

  it("gives no points for no pin and lets a disconnected player be skipped", () => {
    const t = table();
    t.player(0)!.connected = false;
    t.pin(1, [85.3, 27.7], 10);
    expect(t.allPinned()).toBe(true);
    t.closeRound(20);
    expect(t.history[0].results.find((r) => r.seat === 0)).toMatchObject({
      pin: null,
      km: null,
      points: 0,
    });
  });

  it("goes back to the lobby for another game", () => {
    const t = table();
    t.reset();
    expect(t.stage).toBe("lobby");
    expect(t.players.every((p) => p.total === 0)).toBe(true);
    expect(t.host()).toBe(0);
  });

  it("covers categories, resultEmoji, svgPath, polygon holes, scorePin rounding and dailyNumber steps", () => {
    expect(isCategory("district")).toBe(true);
    expect(isCategory("peak")).toBe(true);
    expect(isCategory("ocean")).toBe(false);
    expect(districtOf(kathmandu)?.id).toBe("kathmandu");
    expect(districtOf(everest)).toBeUndefined();

    expect(resultEmoji(900)).toBe("🟩");
    expect(resultEmoji(899)).toBe("🟨");
    expect(resultEmoji(500)).toBe("🟨");
    expect(resultEmoji(499)).toBe("🟧");
    expect(resultEmoji(100)).toBe("🟧");
    expect(resultEmoji(99)).toBe("⬜");

    expect(pointsFor(-1, "peak")).toBe(0);
    expect(pointsFor(PERFECT_KM, "peak")).toBe(MAX_POINTS);
    expect(pointsFor(PERFECT_KM + 0.5, "peak")).toBeLessThan(MAX_POINTS);

    expect(scorePin(everest, null)).toEqual({ pin: null, km: null, points: 0 });
    const scored = scorePin(everest, [85.324, 27.7172]);
    expect(scored.km).toBeCloseTo(Math.round(distanceKm(everest, [85.324, 27.7172]) * 10) / 10, 5);
    expect(scored.km).toBeGreaterThan(100);
    expect(dailyNumber("2026-12-21")).toBe(3);

    // Polygon with a hole: inside outer ring and outside hole is true, inside hole is false.
    const donut = [
      [
        [84, 27, 86, 27, 86, 29, 84, 29],
        [84.5, 27.5, 85.5, 27.5, 85.5, 28.5, 84.5, 28.5],
      ],
    ];
    expect(inPolygons([84.2, 27.2], donut)).toBe(true);
    expect(inPolygons([85, 28], donut)).toBe(false);
    const path = svgPath([[[84, 27, 85, 27, 85, 28]]]);
    expect(path.startsWith("M")).toBe(true);
    expect(path).toContain("L");
    expect(path.endsWith("Z")).toBe(true);
  });
});
