import { describe, expect, it, vi } from "vitest";
import {
  DT,
  daily,
  dailyDone,
  dims,
  Fight,
  type FightSpec,
  FOES,
  type Input,
  JUNK,
  KEEPSAKES,
  LIGHTS,
  LOST,
  type Loose,
  makePart,
  nepalDay,
  newSave,
  next,
  type Part,
  PIECE_IDS,
  PIECES,
  type PieceId,
  PLACES,
  type PoseInput,
  Posture,
  pick,
  placeFor,
  RUN,
  readSave,
  rng,
  SLOTS,
  score,
  stars,
  stepLoose,
  still,
  TWISTS,
  tooBig,
  tumble,
  v3,
  won,
} from "./index";

// Whole fights are played out here: seconds on a quiet machine, much longer on a busy one.
vi.setConfig({ testTimeout: 300_000 });

const wear = (ids: PieceId[]) => {
  const parts: Part[] = [];
  for (const id of ids) {
    const at = placeFor(parts, "biped", id);
    if (at && !at.out) parts.push(makePart(id, at.slot));
  }
  return parts;
};
const fight = (more: Partial<FightSpec> = {}) =>
  new Fight({ foe: "rattle", place: "heap", seed: 5, ...more });
/** Hold the same buttons for a while. */
const hold = (g: Fight, secs: number, i: Partial<Input> = {}, each?: (g: Fight) => void) => {
  const input = { ...still(), ...i };
  for (let t = 0; t < secs * 60; t++) {
    g.step(input);
    each?.(g);
  }
};
const quiet = (g: Fight) => {
  g.foe.brain!.wait = 1e9;
  g.foe.p.x = 0;
  g.foe.p.z = -8;
};

describe("junk", () => {
  it("is around sixty things, all of which are good for something", () => {
    expect(JUNK.length).toBeGreaterThanOrEqual(58);
    for (const id of JUNK) {
      expect(placeFor([], "biped", id), id).not.toBeNull();
      expect(Math.min(...PIECES[id].size), id).toBeGreaterThan(0.04);
    }
  });

  it("settles flat on the ground whatever way it lands", () => {
    const r = rng(3);
    for (const id of JUNK) {
      const l: Loose = {
        uid: 1,
        id,
        hp: 1,
        wear: 0,
        heat: 0,
        p: v3(0, 4, 0),
        q: { x: 0.3, y: 0.2, z: 0.5, w: 0.79 },
        v: v3(3, 2, -2),
        w: v3(),
        still: 0,
        pulled: -1,
        thrown: null,
        shy: 0,
        age: 0,
      };
      tumble(l, r, 12);
      for (let i = 0; i < 60 * 9 && l.still <= 0.35; i++) stepLoose(l, PLACES.heap, DT, []);
      expect(l.still, id).toBeGreaterThan(0.35);
      expect(l.p.y, id).toBeLessThan(Math.max(...PIECES[id].size) / 2 + 0.05);
      expect(l.p.y, id).toBeGreaterThan(Math.min(...PIECES[id].size) / 2 - 0.12);
    }
  });
});

describe("a body", () => {
  it("gets something to stand on and something to hit with from the first few pieces", () => {
    const parts = wear(["pipe", "hydrant", "hook", "washer"]);
    expect(parts.map((p) => p.slot).sort()).toEqual(["armR", "chest", "legL", "legR"]);
  });

  it("wears wheels as wheels, doors as shields and tellies as heads", () => {
    const at = (id: PieceId) => placeFor(wear(["pipe", "pipe", "hook"]), "biped", id)?.slot;
    expect(at("door")).toBe("armL");
    expect(at("telly")).toBe("head");
    expect(at("engine")).toBe("chest");
  });

  it("swaps a worn part for a better one, and never drops a good one for a worse", () => {
    const parts = wear(["plank", "pipe", "pipe", "plank"]);
    for (const p of parts) if (p.slot === "armR") p.hp = 1;
    const full = SLOTS.biped.map((slot) => makePart("hydrant", slot));
    expect(placeFor(full, "biped", "plank")).toBeNull();
    for (const p of full)
      if (p.slot === "armR") Object.assign(p, makePart("pan", "armR"), { hp: 3 });
    expect(placeFor(full, "biped", "anchor")?.out?.slot).toBe("armR");
  });

  it("is quick when light and slow when heavy, and an engine carries weight", () => {
    const speed = (ids: PieceId[]) => dims(wear(ids), "biped").speed;
    expect(speed(["pipe", "pipe", "pan"])).toBeGreaterThan(
      speed(["girder", "hydrant", "anchor", "vending"]),
    );
    expect(speed(["girder", "hydrant", "anchor", "engine"])).toBeGreaterThan(
      speed(["girder", "hydrant", "anchor", "bath"]),
    );
    expect(dims(wear(["pipe", "pipe", "bus"]), "biped").height).toBeGreaterThan(6);
  });

  it("always stands and walks like a creature", () => {
    const r = rng(11);
    for (let n = 0; n < 60; n++) {
      const parts = wear(Array.from({ length: 2 + Math.floor(r() * 12) }, () => pick(r, JUNK)));
      if (!parts.length) continue;
      const d = dims(parts, "biped");
      const f: PoseInput = {
        plan: "biped",
        parts,
        d,
        p: v3(),
        v: v3(),
        yaw: 0,
        look: v3(2, 1, 9),
        act: null,
        down: 0,
        stunned: false,
        grounded: true,
      };
      const pose = new Posture();
      pose.reset(f);
      let steps = 0;
      const a = r() * 6.28;
      for (let i = 0; i < 240; i++) {
        const v = i < 180 ? d.speed : 0;
        f.v = v3(Math.sin(a) * v, 0, Math.cos(a) * v);
        f.p.x += f.v.x * DT;
        f.p.z += f.v.z * DT;
        pose.update(f, DT);
        steps += pose.steps.length;
      }
      // It took steps, its heart is off the ground, and nothing has come adrift or sunk.
      if (d.traits.wheel === 0) expect(steps).toBeGreaterThan(3);
      expect(pose.heart.y).toBeGreaterThan(0.4);
      for (const p of parts) {
        expect(Number.isFinite(p.p.x + p.q.w)).toBe(true);
        expect(p.p.y).toBeGreaterThan(-0.05);
        expect(Math.hypot(p.p.x - f.p.x, p.p.z - f.p.z)).toBeLessThan(d.radius + 3.4);
      }
      const chest = parts.find((p) => p.slot === "chest");
      const leg = parts.find((p) => p.slot === "legR");
      if (chest && leg) expect(chest.p.y).toBeGreaterThan(leg.p.y);
    }
  });
});

describe("the magnet", () => {
  it("builds a body in a couple of seconds from what's in front of you", () => {
    const g = fight();
    quiet(g);
    hold(g, 2, { magnet: true });
    expect(g.you.parts.length).toBeGreaterThanOrEqual(4);
    expect(g.events.filter((e) => e.type === "clamp").length).toBeGreaterThanOrEqual(4);
  });

  it("pushes away with a tap, and breaks a blow that's about to land", () => {
    const g = fight({ body: ["pipe", "pipe", "hook", "washer"] });
    g.foe.brain!.wait = 0;
    g.foe.p.x = g.you.p.x;
    g.foe.p.z = g.you.p.z - 1.9;
    for (let i = 0; i < 300 && !(g.foe.act?.phase === "wind" && g.foe.act.k > 0.7); i++)
      g.step(still());
    expect(g.foe.act?.phase).toBe("wind");
    g.step({ ...still(), magnet: true });
    g.step(still());
    expect(g.events.some((e) => e.type === "parry")).toBe(true);
    expect(g.foe.stun).toBeGreaterThan(0.8);
  });

  it("rips off a piece that's hanging loose", () => {
    const g = fight({ body: ["pipe", "pipe", "hook", "washer"] });
    quiet(g);
    g.loose.length = 0;
    g.foe.p.x = g.you.p.x;
    g.foe.p.z = g.you.p.z - 2.6;
    g.foe.parts.find((p) => p.slot === "armR")!.hp = 2;
    const n = g.foe.parts.length;
    hold(g, 1.4, { magnet: true });
    expect(g.foe.parts.length).toBeLessThan(n);
  });

  it("coaxes out the lost thing at the edge of every place", () => {
    for (const b of RUN) {
      const at = LOST[b.place];
      const p = PLACES[b.place];
      const g = fight({ foe: b.foe, place: b.place, lost: at });
      const reach = p.round
        ? Math.hypot(at.x, at.z) - p.hx
        : Math.max(Math.abs(at.x) - p.hx, Math.abs(at.z) - p.hz);
      expect(reach, b.place).toBeLessThan(2.5);
      g.you.heart = g.you.heartMax = 1e6;
      hold(g, 3, { magnet: true }, () => {
        g.you.p.x = at.x * 0.8;
        g.you.p.z = at.z * 0.8;
      });
      expect(g.keepsake?.found, b.place).toBe(true);
    }
  });
});

describe("fighting", () => {
  it("throws the arm, and brings it back", () => {
    const g = fight({ body: ["pipe", "pipe", "hook"] });
    quiet(g);
    g.loose.length = 0;
    g.foe.p.z = g.you.p.z - 5;
    const uid = g.you.parts.find((p) => p.slot === "armR")!.uid;
    hold(g, 1, { swing: true });
    hold(g, 0.6);
    expect(g.events.some((e) => e.type === "throw")).toBe(true);
    expect(g.you.parts.some((p) => p.uid === uid)).toBe(false);
    expect(
      g.events.some(
        (e) => e.who === 1 && (e.type === "hit" || e.type === "block") && e.other === "hook",
      ),
    ).toBe(true);
    for (let i = 0; i < 6 && !g.you.parts.some((p) => p.uid === uid); i++)
      hold(g, 1, { magnet: true });
    expect(g.you.parts.some((p) => p.uid === uid)).toBe(true);
  });

  it("takes your body before it takes your heart, then lets you come back", () => {
    const g = fight({ body: ["pipe", "pipe", "hook", "washer"] });
    quiet(g);
    g.you.heart = 1;
    g.you.safe = 0;
    g.strike(g.you, 200, { x: g.you.p.x, z: g.you.p.z - 1 }, g.foe);
    expect(g.over).toBeNull();
    expect(g.you.parts.length).toBe(0);
    expect(g.you.heart).toBeGreaterThan(20);
    hold(g, 1);
    const low = g.you.heart;
    hold(g, 2, { magnet: true });
    expect(g.events.some((e) => e.type === "surge")).toBe(true);
    expect(g.you.heart).toBeGreaterThan(low);
    expect(g.you.parts.length).toBeGreaterThan(3);
    // With nothing on, the next one is the end.
    for (const p of [...g.you.parts]) g.tear(g.you, p, 0, 0, 1);
    g.you.safe = 0;
    g.strike(g.you, 999, { x: g.you.p.x, z: g.you.p.z - 1 }, g.foe);
    g.you.safe = 0;
    g.strike(g.you, 999, { x: g.you.p.x, z: g.you.p.z - 1 }, g.foe);
    g.you.safe = 0;
    g.strike(g.you, 999, { x: g.you.p.x, z: g.you.p.z - 1 }, g.foe);
    expect(g.over).toBe("lost");
  });

  it("dashes through blows", () => {
    const g = fight({ body: ["pipe", "pipe", "hook"] });
    quiet(g);
    g.step({ ...still(), dash: true, x: 1 });
    expect(g.strike(g.you, 50, g.foe.p, g.foe)).toBe(false);
  });

  it("crushes whatever stands under the press, foes included", () => {
    const g = fight({ foe: "bullbar", place: "crusher", body: ["pipe", "pipe", "hook"] });
    g.foe.brain!.wait = 1e9;
    const heart = g.foe.heart;
    const n = g.foe.parts.length;
    hold(g, 2.4, {}, () => {
      g.foe.p.x = 0;
      g.foe.p.z = -7.4;
      g.you.p.z = 9;
    });
    expect(g.events.some((e) => e.type === "press")).toBe(true);
    expect(g.foe.heart).toBeLessThan(heart);
    expect(g.foe.parts.length).toBeLessThan(n);
  });

  it("goes the same way every time from the same seed and the same hands", () => {
    const run = () => {
      const g = fight({ seed: 99, body: ["hook"] });
      const r = rng(4);
      for (let i = 0; i < 1500; i++)
        g.step({
          x: r() * 2 - 1,
          z: r() * 2 - 1,
          swing: r() < 0.1,
          magnet: i % 90 < 40,
          dash: r() < 0.02,
        });
      return [g.you.heart, g.foe.heart, g.you.p.x, g.foe.p.z, g.loose.length];
    };
    expect(run()).toEqual(run());
  });

  it("warns before every blow", { timeout: 60_000 }, () => {
    for (const b of RUN) {
      const g = fight({ foe: b.foe, place: b.place, body: ["pipe", "pipe", "hook", "washer"] });
      g.you.heart = g.you.heartMax = 1e6;
      let was: unknown = null;
      for (let i = 0; i < 60 * 22; i++) {
        g.step(still());
        const a = g.foe.act;
        if (a && a !== was && a.move.dmg > 0)
          expect(a.move.wind, `${b.foe} ${a.move.id}`).toBeGreaterThanOrEqual(0.28);
        was = a;
      }
    }
  });
});

describe("the run and the save", () => {
  it("opens one fight at a time and keeps the best of each", () => {
    let s = newSave();
    expect(next(s)).toBe(0);
    s = won(s, "rattle", 2, 50);
    s = won(s, "rattle", 1, 70);
    expect(s.beaten.rattle).toEqual({ stars: 2, time: 50 });
    expect(next(s)).toBe(1);
    for (const b of RUN) s = won(s, b.foe, 1, 60);
    expect(s.ended).toBe(true);
    expect(next(s)).toBe(RUN.length - 1);
  });

  it("gives stars for being quick and for never falling apart", () => {
    const g = fight();
    g.time = 30;
    expect(stars(g, 60)).toBe(3);
    g.stats.comebacks = 1;
    expect(stars(g, 60)).toBe(2);
    g.time = 90;
    expect(stars(g, 60)).toBe(1);
    expect(score(g)).toBeGreaterThan(1000);
  });

  it("reads any save without falling over", () => {
    for (const bad of [
      null,
      3,
      "x",
      [],
      {},
      { beaten: 4, found: "no", light: {}, kept: "bus", daily: [] },
      {
        beaten: { king: { stars: "3" }, rattle: { stars: 99, time: Number.NaN } },
        kept: "constructor",
        light: "gold",
        daily: { day: "yesterday", score: -4 },
      },
    ]) {
      const s = readSave(bad);
      expect(s.light).toBe("amber");
      expect(s.kept).toBeNull();
      expect(s.found).toEqual([]);
      expect(s.daily.score).toBe(0);
    }
    const good = {
      ...won(newSave(), "rattle", 3, 41),
      kept: "door" as const,
      found: ["top" as const],
      light: "rose" as const,
    };
    expect(readSave(JSON.parse(JSON.stringify(good)))).toEqual(good);
  });

  it("has one light for each lost thing", () => {
    expect(new Set(Object.values(LOST).map((l) => l.id)).size).toBe(KEEPSAKES.length);
    expect(new Set(Object.values(LOST).map((l) => l.light)).size).toBe(
      Object.keys(LIGHTS).length - 1,
    );
    expect(PIECE_IDS.filter(tooBig)).toContain("bus");
  });

  it("changes the day's three at midnight in Kathmandu", () => {
    expect(nepalDay(Date.parse("2026-12-23T18:14:00Z"))).toBe("2026-12-23");
    expect(nepalDay(Date.parse("2026-12-23T18:16:00Z"))).toBe("2026-12-24");
    const a = daily("2026-12-23");
    expect(a.number).toBe(1);
    expect(daily("2026-12-23")).toEqual(a);
    const twists = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const d = daily(
        new Date(Date.parse("2026-12-23T00:00:00Z") + i * 86400000).toISOString().slice(0, 10),
      );
      twists.add(d.twist.id);
      expect(new Set(d.bouts.map((b) => b.foe)).size).toBe(3);
      expect(d.bouts.some((b) => b.foe === "king")).toBe(false);
    }
    expect(twists.size).toBe(TWISTS.length);
    let s = dailyDone(newSave(), a, 500);
    s = dailyDone(s, a, 300);
    expect(s.daily).toMatchObject({ score: 500, streak: 1, best: 500 });
    s = dailyDone(s, daily("2026-12-24"), 400);
    expect(s.daily).toMatchObject({ score: 400, streak: 2, best: 500 });
  });

  it("names everyone", () => {
    for (const b of RUN) expect(FOES[b.foe].name.length).toBeGreaterThan(2);
  });
});
