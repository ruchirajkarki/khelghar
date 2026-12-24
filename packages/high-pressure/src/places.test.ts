import { describe, expect, it } from "vitest";
import { makeNight, nightKey, nightNumber, nightPlace, nightSeed } from "./daily";
import { NIGHTS } from "./daily-seeds";
import { Game } from "./game";
import { LOOSE_MODELS, MODELS } from "./models";
import { Nav } from "./nav";
import { HANDS, type Hands, playOut, type Scheme } from "./pilot";
import type { Place } from "./place";
import { ORDER, placeById } from "./places";
import { TOWN, townMap } from "./places/town-map";
import { dist, vec } from "./vec";

/** Models that are not furniture: drawn by the page under these names. */
const DRAWN =
  /^(frame|stairs|gable):|^(front:window|front:door|bow|bogie|loco|brazier|lens|cupola|hydrant)$/;

function sound(p: Place) {
  const g = new Game(p);
  for (const d of p.props)
    expect(d.model in MODELS || DRAWN.test(d.model), `${p.id}: ${d.model}`).toBe(true);
  for (const d of p.loose) expect(LOOSE_MODELS as readonly string[], p.id).toContain(d.model);
  // Everyone has room to stand, and a floor.
  const start = vec(p.start.at.x, p.start.at.y + 0.6, p.start.at.z);
  expect(g.solids.blocked(start, 0.25), `${p.id}: start`).toBe(false);
  for (const f of p.folk) {
    const at = vec(f.at.x, f.at.y + 0.6, f.at.z);
    expect(g.solids.blocked(at, 0.2), `${p.id}: ${f.name} is stuck in something`).toBe(false);
    expect(g.solids.floor(at, 1.6), `${p.id}: ${f.name} has no floor`).toBeGreaterThan(f.at.y - 1);
  }
  for (const w of p.waves)
    for (const f of w.fires) {
      let n = 0;
      g.fire.around(f.at, f.r, () => n++);
      expect(n, `${p.id}: nothing to burn at ${JSON.stringify(f.at)}`).toBeGreaterThan(0);
    }
  if (!p.scene) expect(g.fire.burning, `${p.id}: no fire`).toBeGreaterThan(3);
  return g;
}

/** Best of a few tries by the same hands: a person would have another go as well. */
function won(make: () => Place, hands: Hands, tries: number, most = 480) {
  const goes = [];
  for (let seed = 1; seed <= tries; seed++) {
    const g = new Game(make());
    playOut(g, hands, most, "grips", seed);
    goes.push(g.result());
    if (g.phase === "won") return g;
  }
  throw new Error(`${make().id}: ${hands.name} never finished: ${JSON.stringify(goes)}`);
}

describe("every call", () => {
  it.each(ORDER)("%s is put together soundly", (id) => {
    sound(placeById(id));
  });

  it.each(ORDER)(
    "%s can be won with fair hands on the real controls",
    { timeout: 240_000 },
    (id) => {
      const g = won(() => placeById(id), HANDS.fair, 5);
      expect(g.waiting().length).toBe(0);
      expect(g.result().brass).toBeGreaterThan(0);
    },
  );

  it("hides one tortoise in each, and none of them is needed", () => {
    for (const id of ORDER) {
      const shy = placeById(id).folk.filter((f) => f.secret);
      expect(shy.map((f) => f.kind)).toEqual(["tortoise"]);
    }
  });

  it("the tortoise can be reached", () => {
    for (const id of ORDER) {
      const g = new Game(placeById(id));
      const t = g.folk.find((f) => f.def.secret)!;
      const way = new Nav(g).seek(g.p, (_, p) => dist(p, t.p) < 1.6, { goal: t.p, most: 400_000 });
      expect(way, id).not.toBeNull();
    }
  }, 60_000);

  it("clumsy hands finish the first one too", { timeout: 240_000 }, () => {
    won(() => placeById("bakery"), HANDS.clumsy, 3);
  });
});

describe("the controls", () => {
  it("two grips beat one jet that only goes where you look", { timeout: 240_000 }, () => {
    const time = (scheme: Scheme) => {
      const g = new Game(placeById("bakery"));
      playOut(g, HANDS.fair, 240, scheme, 2);
      return g.waiting().length;
    };
    expect(time("grips")).toBeLessThan(time("onejet"));
  });
});

describe("nights", () => {
  it("change by the Kathmandu date and are the same for everyone", () => {
    // 18:14 and 18:16 UTC are either side of midnight in Kathmandu.
    expect(nightKey(Date.UTC(2026, 11, 24, 18, 14))).toBe("2026-12-24");
    expect(nightKey(Date.UTC(2026, 11, 24, 18, 16))).toBe("2026-12-25");
    expect(nightNumber("2026-12-24")).toBe(1);
    expect(nightNumber("2027-01-01")).toBe(9);
    expect(JSON.stringify(nightPlace("2027-02-03"))).toBe(JSON.stringify(nightPlace("2027-02-03")));
    expect(nightSeed("2026-12-24")).not.toBe(nightSeed("2026-12-25"));
  });

  it("every checked seed is put together soundly", { timeout: 240_000 }, () => {
    expect(new Set(NIGHTS).size).toBe(NIGHTS.length);
    for (const seed of NIGHTS) sound(makeNight(seed));
  });

  it("a sample can be won again", { timeout: 300_000 }, () => {
    for (let i = 0; i < NIGHTS.length; i += Math.ceil(NIGHTS.length / 6))
      won(() => makeNight(NIGHTS[i]), HANDS.fair, 2);
  });
});

describe("the town", () => {
  it("has somewhere for every call, and never burns down", () => {
    for (const id of ORDER) expect(TOWN[id]).toBeDefined();
    const g = sound(townMap(["bakery", "toys"], ["ship"]));
    for (let i = 0; i < 1200; i++) {
      g.step({ x: 0, y: 0, yaw: 0, pitch: 0, fly: false, spray: false, whirl: false, toss: false });
      g.events.length = 0;
    }
    expect(g.phase).toBe("play");
    expect(g.fire.standing()).toBeGreaterThan(0.99);
  });
});
