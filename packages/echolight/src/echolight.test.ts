import { describe, expect, it } from "vitest";
import {
  CAVES,
  type Cave,
  type CavePlan,
  clearance,
  DT,
  type Event,
  FAR,
  fly,
  Game,
  makeCave,
  nepalDate,
  nightCave,
  nightNumber,
  Pilot,
  SOUND_SPEED,
  spread,
  TUNING,
  travelled,
} from "./index";

const still = { x: 0, y: 0 };
const cave = (map: string[], more: Partial<CavePlan> = {}): Cave =>
  makeCave({ id: "test", name: "Test", par: 1, rock: "chalk", map, ...more });

/** A long hall, 3 tiles high, with whatever is asked for along it. */
const hall = (middle: string, top = "", low = "") => {
  const w = middle.length;
  const row = (s: string) => `#${s.padEnd(w, ".")}#`;
  return cave(["#".repeat(w + 2), row(top), row(middle), row(low), "#".repeat(w + 2)]);
};

function run(game: Game, seconds: number, input = still, stop?: (e: Event) => boolean) {
  const all: Event[] = [];
  for (let t = 0; t < seconds; t += DT) {
    const events = game.step(input);
    all.push(...events);
    if (stop && events.some(stop)) break;
  }
  return all;
}
const kinds = (events: Event[]) =>
  events.flatMap((e) => (e.type === "sound" ? [e.sound.kind] : []));

/** Fly a cave with the pilot, noting everything that hunted it. */
function prove(c: Cave) {
  const game = new Game(c);
  const pilot = new Pilot(game);
  const roused: string[] = [];
  let closest = Infinity;
  for (let n = 0; n < 200 / DT && game.status === "flying"; n++) {
    const go = pilot.next();
    if (!go) break;
    if (go.chirp) game.voice("chirp");
    for (const e of game.step(go)) {
      if (e.type === "stirred" || e.type === "windUp") roused.push(e.hunter.kind);
    }
    for (const h of game.hunters) {
      closest = Math.min(closest, Math.hypot(h.x - game.bat.x, h.y - game.bat.y));
    }
  }
  return { game, roused, closest };
}

describe("every cave", () => {
  it("has its own name, and they get harder", () => {
    expect(new Set(CAVES.map((c) => c.id)).size).toBe(CAVES.length);
    expect(makeCave(CAVES[0]).hunters).toHaveLength(0);
    expect(makeCave(CAVES[9]).hunters.length).toBeGreaterThanOrEqual(4);
  });

  it.each(CAVES.map((c) => [c.name, c] as const))("%s can be finished, quietly", (_, plan) => {
    const c = makeCave(plan);
    for (const row of plan.map) {
      expect(row).toHaveLength(plan.map[0].length);
      // Water needs a bank on both sides.
      expect(row).not.toMatch(/[~E][^#~E]|[^#~E][~E]/);
    }
    expect(c.pups.length).toBeGreaterThan(0);
    for (const p of [...c.pups, ...c.moths, ...c.perches, c.start, c.exit]) {
      expect(clearance(c, p.x, p.y)).toBeGreaterThan(0.35);
    }
    const { game, roused, closest } = prove(c);
    expect(game.status).toBe("home");
    // Past everything that hunts there, without waking any of it.
    expect(roused).toEqual([]);
    expect(game.result().marks).toEqual({ fed: true, unseen: true, soft: true });
    expect(game.heard).toBe(0);
    expect(game.result().pups).toBe(c.pups.length);
    if (c.hunters.length) expect(closest).toBeLessThan(9);
  });

  it("plays the same way twice", () => {
    const c = makeCave(CAVES[4]);
    expect(fly(c).result()).toEqual(fly(c).result());
    expect(fly(c).bat).toEqual(fly(c).bat);
  });
});

describe("the night cave", () => {
  it("can be finished quietly on any date", () => {
    for (let i = 0; i < 24; i++) {
      const date = nepalDate(Date.UTC(2026, 11, 22 + i * 3, 6));
      const c = nightCave(date);
      const { game, roused } = prove(c);
      expect([date, game.status, roused]).toEqual([date, "home", []]);
      expect(game.result().marks.fed).toBe(true);
      expect(c.hunters.length).toBeGreaterThan(1);
      expect(c.pups).toHaveLength(3);
      for (const row of c.map) expect(row).not.toMatch(/[~E][^#~E]|[^#~E][~E]/);
    }
  }, 120_000);

  it("is the same for everyone, and new the next night", () => {
    expect(nightCave("2027-01-05").map).toEqual(nightCave("2027-01-05").map);
    expect(nightCave("2027-01-05").map).not.toEqual(nightCave("2027-01-06").map);
  });

  it("changes at midnight in Kathmandu", () => {
    expect(nepalDate(Date.UTC(2026, 11, 22, 18, 14))).toBe("2026-12-22");
    expect(nepalDate(Date.UTC(2026, 11, 22, 18, 15))).toBe("2026-12-23");
    expect(nightNumber("2026-12-22")).toBe(1);
    expect(nightNumber("2027-01-01")).toBe(11);
  });
});

describe("sound", () => {
  it("spreads evenly in the open", () => {
    const c = cave(["#".repeat(18), ...Array(14).fill(`#${".".repeat(16)}#`), "#".repeat(18)]);
    const s = spread(c, { x: 20, y: 18 }, 12);
    for (let a = 0; a < 16; a++) {
      const x = 20 + Math.cos(a / 2.5) * 9;
      const y = 18 + Math.sin(a / 2.5) * 9;
      expect(Math.abs(travelled(s, x, y) - 9)).toBeLessThan(0.3);
    }
    expect(travelled(s, 34, 18)).toBe(FAR);
  });

  it("goes round rock, not through it", () => {
    const c = cave(["#########", "#.......#", "#.#####.#", "#.......#", "#########"]);
    const s = spread(c, { x: 11, y: 9 }, 30);
    const below = travelled(s, 11, 5);
    expect(below).toBeGreaterThan(10);
    expect(below).toBeLessThan(30);
    expect(travelled(spread(c, { x: 11, y: 9 }, 8), 11, 5)).toBe(FAR);
  });

  it("is swallowed by moss", () => {
    const bare = spread(hall("............"), { x: 6, y: 7 }, 17);
    const soft = spread(hall("...mmm......", "...mmm......", "...mmm......"), { x: 6, y: 7 }, 17);
    expect(travelled(bare, 20, 7)).toBeLessThan(15);
    expect(travelled(soft, 20, 7)).toBe(FAR);
  });
});

describe("flying", () => {
  it("glides to a stop, and bumps into rock without harm", () => {
    const g = new Game(hall("M........P"));
    run(g, 0.5, { x: 1, y: 0 });
    expect(g.bat.vx).toBeGreaterThan(5);
    run(g, 3);
    expect(Math.abs(g.bat.vx)).toBeLessThan(0.1);
    const events = run(g, 1.5, { x: 0, y: -1 });
    expect(kinds(events)).toContain("bump");
    expect(clearance(g.cave, g.bat.x, g.bat.y)).toBeGreaterThan(0.3);
    expect(g.status).toBe("flying");
  });

  it("never leaves the open, whatever the thumb does", () => {
    const g = new Game(makeCave(CAVES[8]));
    for (let i = 0; i < 9000; i++) {
      const a = Math.sin(i * 0.013) * 5 + i * 0.002;
      g.step({ x: Math.cos(a) * 3, y: Math.sin(a) * 3 });
      expect(clearance(g.cave, g.bat.x, g.bat.y)).toBeGreaterThan(0.2);
    }
  });

  it("skims water instead of sinking", () => {
    const g = new Game(hall("M......P", "", "~~~~~~~~"));
    const events = run(g, 1.5, { x: 0.2, y: -1 });
    expect(kinds(events)).toContain("splash");
    expect(g.bat.y).toBeGreaterThan(g.cave.pools[0].y);
  });
});

describe("your voice", () => {
  it("costs breath only when it's loud, and moths give it back", () => {
    const g = new Game(hall("M.........o...P"));
    for (let i = 0; i < 3; i++) {
      expect(g.voice("call")).toBe(true);
      run(g, 0.6);
    }
    expect(g.breaths).toBe(0);
    g.voice("call");
    expect(kinds(run(g, 0.1))).not.toContain("call");
    expect(g.calls).toBe(3);
    expect(g.chirps).toBe(1);
    g.breaths = 1;
    run(g, 5, { x: 1, y: 0 }, (e) => e.type === "eat");
    expect(g.breaths).toBeGreaterThanOrEqual(2);
    run(g, 9);
    expect(g.breaths).toBe(3);
  });

  it("can't be held down as one long scream", () => {
    const g = new Game(hall("M....P"));
    expect(g.voice("chirp")).toBe(true);
    expect(g.voice("chirp")).toBe(false);
  });

  it("brings moths to you, and pups answer", () => {
    const g = new Game(hall("M..o...P.."));
    const { x } = g.moths[0];
    g.voice("call");
    const events = run(g, 1.6);
    expect(g.moths[0].x).toBeLessThan(x - 1);
    expect(kinds(events)).toContain("pup");
  });

  it("makes crystals ring, one after another", () => {
    const g = new Game(hall("M...........P", "..c...c......"));
    g.voice("chirp");
    const rings = run(g, 2).filter((e) => e.type === "sound" && e.sound.kind === "crystal");
    expect(rings).toHaveLength(2);
  });
});

describe("pups", () => {
  it("must all be found before you can go home", () => {
    const g = new Game(hall("M......P"));
    run(g, 7);
    run(g, 0.5, { x: 1, y: 0 });
    run(g, 6, { x: 1, y: 0.3 }, (e) => e.type === "pupFound");
    expect(g.riding).toHaveLength(1);
    const events = run(g, 6, { x: -1, y: 0 }, (e) => e.type === "home");
    expect(events.some((e) => e.type === "home")).toBe(true);
  });

  it("peep when they're frightened, and hush when they hear you", () => {
    const quiet = new Game(hall("MP........"));
    const loud = new Game(hall("MP........"));
    for (const g of [quiet, loud]) {
      g.pups[0].state = "riding";
      g.status = "flying";
    }
    const peeps = (g: Game, chirp: boolean) => {
      let n = 0;
      for (let i = 0; i < 18; i++) {
        if (chirp && i % 5 === 0) g.voice("chirp");
        g.bat.x = 16;
        n += kinds(run(g, 1)).filter((k) => k === "pup").length;
      }
      return n;
    };
    expect(peeps(quiet, false)).toBeGreaterThan(1);
    expect(peeps(loud, true)).toBe(0);
  });
});

describe("what hunts", () => {
  const until = (type: Event["type"]) => (e: Event) => e.type === type;

  it("hears you exactly when your light touches it", () => {
    const g = new Game(hall("M......L..........P"));
    g.voice("call");
    const [h] = g.hunters;
    const far = travelled(g.sounds[0].spread, h.x, h.y);
    expect(kinds(run(g, far / SOUND_SPEED - 0.1))).toEqual(["call"]);
    expect(h.mood).toBe("asleep");
    run(g, 0.2);
    expect(h.mood).toBe("stirred");
  });

  it("leaves a silent bat alone", () => {
    const g = new Game(hall("M......P", "", ".....L.."));
    expect(run(g, 1.6, { x: 1, y: 0.4 }).some(until("caught"))).toBe(false);
    expect(g.hunters[0].mood).toBe("asleep");
  });

  it("a stalker goes to where the sound was, and a moving bat gets away", () => {
    const g = new Game(hall("...M.......L.......P"));
    g.voice("call");
    const events = run(g, 9, { x: -1, y: 0 });
    expect(events.some(until("giveUp"))).toBe(true);
    expect(events.some(until("caught"))).toBe(false);
    expect(kinds(events)).toContain("step");
    run(g, 12);
    expect(g.hunters[0].mood).toBe("asleep");
  });

  it("a stalker catches a bat that stays to shout", () => {
    const g = new Game(hall("...M.......L.......P"));
    g.voice("call");
    expect(run(g, 8, still, until("caught")).at(-1)).toEqual({ type: "caught", by: "stalker" });
  });

  it("a snag strikes at voices close by, after a warning", () => {
    const g = new Game(hall("...M......P", "", ".....S....."));
    g.hunters[0].x = g.hunters[0].home.x = 11.5;
    g.voice("chirp");
    const events = run(g, 3, still, until("caught"));
    const at = (t: Event["type"]) => events.findIndex(until(t));
    expect(at("windUp")).toBeGreaterThan(-1);
    expect(at("strike")).toBeGreaterThan(at("windUp"));
    expect(events.at(-1)?.type).toBe("caught");

    const wise = new Game(g.cave);
    wise.hunters[0].x = wise.hunters[0].home.x = 11.5;
    wise.voice("chirp");
    expect(run(wise, 3, { x: -1, y: 0.4 }).some(until("caught"))).toBe(false);
  });

  it("an eel leaps at voices over its water, and only there", () => {
    const pool = () => new Game(hall("M...........P", "", "...~~~E~~~..."));
    const g = pool();
    g.bat.x = 15;
    g.voice("chirp");
    expect(run(g, 4, still, until("caught")).at(-1)).toEqual({ type: "caught", by: "eel" });
    const dry = pool();
    dry.voice("chirp");
    expect(run(dry, 6).some(until("caught"))).toBe(false);
  });

  it("crystal draws hunters away from you", () => {
    const g = new Game(hall("M..............P", ".....c..........", "........L......."));
    g.voice("call");
    run(g, 3);
    expect(Math.abs(g.hunters[0].target.x - g.cave.crystals[0].x)).toBeLessThan(0.5);
  });

  it("a fallen stone draws hunters away too", () => {
    const g = new Game(hall("...M....L........P", "...r..............", ""));
    const events = run(g, 3, { x: -0.02, y: 1 });
    expect(events.some(until("stoneLoose"))).toBe(true);
    expect(kinds(events)).toContain("stone");
    expect(g.hunters[0].mood).not.toBe("asleep");
  });

  it("can't hear you just after a drip", () => {
    const g = new Game(hall("M..........P", "......Sd....", ""));
    g.hunters[0].x = 16;
    g.hunters[0].y = 7;
    run(g, 20, still, (e) => e.type === "sound" && e.sound.kind === "drip");
    run(g, 0.3);
    g.voice("call");
    const events = run(g, 1.2);
    expect(events.some(until("covered"))).toBe(true);
    expect(events.some(until("stirred"))).toBe(false);
    run(g, 1);
    g.voice("call");
    expect(run(g, 1.2).some(until("stirred"))).toBe(true);
  });
});

describe("being caught", () => {
  it("costs one pup at most, and none you brought to a perch", () => {
    const g = new Game(hall("M...............", ".....P..H..P..P.", ""));
    const go = (x: number, y: number) => {
      for (let i = 0; i < 900; i++) {
        const dx = x - g.bat.x;
        const dy = y - g.bat.y;
        const l = Math.hypot(dx, dy);
        if (l < 0.3) return;
        g.step({ x: dx / l, y: dy / l });
      }
    };
    const [a, b, c] = g.pups;
    go(a.x, a.y - 0.3);
    go(g.cave.perches[0].x, g.cave.perches[0].y);
    expect(a.state).toBe("safe");
    go(b.x, b.y - 0.3);
    go(c.x, c.y - 0.3);
    expect([b.state, c.state]).toEqual(["riding", "riding"]);
    (g as unknown as { caughtBy: (h: object) => void }).caughtBy({ kind: "snag" });
    expect(g.status).toBe("caught");
    expect(g.voice("chirp")).toBe(false);
    run(g, TUNING.blackout + 0.1);
    expect(g.status).toBe("flying");
    expect(a.state).toBe("safe");
    expect(b.state).toBe("safe");
    expect(c.state).toBe("lost");
    expect(c.x).toBe(c.home.x);
    expect(g.bat.x).toBeCloseTo(g.cave.perches[0].x, 0);
    expect(g.result().marks.unseen).toBe(false);
  });
});
