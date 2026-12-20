import { describe, expect, it } from "vitest";
import {
  beginSeeking,
  createGame,
  DEFAULT_CONFIG,
  distance,
  type GameState,
  guess,
  hide,
  isFree,
  kindsFor,
  nextRound,
  SPOTS,
  seekerOf,
  sneak,
  summarize,
  timeUp,
  viewFor,
} from "./index";

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const PLAYERS = [0, 1, 2, 3].map((i) => ({ id: String(i), name: `P${i}`, isBot: false }));

function newGame(seed = 1, now = 0) {
  return createGame(PLAYERS, { rng: seeded(seed), now });
}

const freeSpot = (g: GameState, zone?: string) =>
  SPOTS.find((s) => isFree(g, s.id) && (!zone || s.zone === zone))!;

describe("setting up", () => {
  it("makes everyone the seeker once and puts out decoys", () => {
    const g = newGame();
    expect([...g.seekerOrder].sort()).toEqual(["0", "1", "2", "3"]);
    expect(g.hiders.map((h) => h.id)).not.toContain(seekerOf(g));
    expect(g.hiders).toHaveLength(3);
    const decoys = Object.keys(g.decoys).length;
    expect(decoys).toBeGreaterThan(8);
    expect(decoys).toBeLessThan(SPOTS.length - 6);
    for (const [spot, kind] of Object.entries(g.decoys)) {
      expect(kindsFor(SPOTS[Number(spot)].zone)).toContain(kind);
    }
  });

  it("needs two players", () => {
    expect(() => createGame(PLAYERS.slice(0, 1), { rng: seeded(1), now: 0 })).toThrow();
  });
});

describe("hiding", () => {
  it("lets a hider pick a free place with a disguise that fits it", () => {
    let g = newGame();
    const h = g.hiders[0].id;
    const roof = freeSpot(g, "roof");
    expect(() => hide(g, h, roof.id, "dog")).toThrow(/doesn't fit/);
    g = hide(g, h, roof.id, "pigeon");
    expect(g.hiders[0]).toMatchObject({ spot: roof.id, kind: "pigeon" });
    // Nobody else can take it, and decoy spots are taken too.
    expect(() => hide(g, g.hiders[1].id, roof.id, "pigeon")).toThrow(/already/);
    const decoy = Number(Object.keys(g.decoys)[0]);
    expect(() => hide(g, g.hiders[1].id, decoy, g.decoys[decoy])).toThrow(/already/);
  });

  it("doesn't let the seeker hide", () => {
    const g = newGame();
    const spot = freeSpot(g, "ground");
    expect(() => hide(g, seekerOf(g), spot.id, "pot")).toThrow(/seeker/);
  });

  it("puts anyone who didn't pick somewhere when seeking starts", () => {
    const g = beginSeeking(newGame(), seeded(2), 25_000);
    expect(g.phase).toBe("seeking");
    expect(g.seekEndsAt).toBe(25_000 + DEFAULT_CONFIG.seekMs);
    const spots = g.hiders.map((h) => h.spot);
    expect(spots.every((s) => s !== null)).toBe(true);
    expect(new Set(spots).size).toBe(3);
    for (const h of g.hiders) {
      expect(g.decoys[h.spot!]).toBeUndefined();
      expect(kindsFor(SPOTS[h.spot!].zone)).toContain(h.kind);
    }
  });
});

describe("what each player sees", () => {
  it("keeps the seeker's eyes closed while others hide", () => {
    let g = newGame();
    g = hide(g, g.hiders[0].id, freeSpot(g, "ground").id, "pot");
    const v = viewFor(g, seekerOf(g));
    expect(v.role).toBe("seeker");
    expect(v.props).toEqual([]);
    expect(viewFor(g, null).props).toEqual([]);
  });

  it("never tells the seeker which props are players", () => {
    let g = newGame();
    for (const h of g.hiders) g = hide(g, h.id, freeSpot(g, "ground").id, "pigeon");
    g = beginSeeking(g, seeded(3), 1000);
    const v = viewFor(g, seekerOf(g));
    expect(v.props).toHaveLength(Object.keys(g.decoys).length + 3);
    for (const p of v.props) expect(Object.keys(p).sort()).toEqual(["kind", "spot"]);
    expect(v.me).toBeNull();
    expect(JSON.stringify(v)).not.toMatch(/"who"/);
    // A hider sees their friends.
    const hv = viewFor(g, g.hiders[0].id);
    expect(hv.props.filter((p) => p.who !== undefined)).toHaveLength(3);
    expect(hv.me?.spot).toBe(g.hiders[0].spot);
  });
});

function seekingGame() {
  let g = newGame(5);
  const placed: number[] = [];
  for (const h of g.hiders) {
    const s = freeSpot(g, "ground");
    g = hide(g, h.id, s.id, "pot");
    placed.push(s.id);
  }
  return { g: beginSeeking(g, seeded(6), 0), placed };
}

describe("seeking", () => {
  it("takes time off for a wrong guess, and won't let you tap the same prop twice", () => {
    const { g } = seekingGame();
    const decoy = Number(Object.keys(g.decoys)[0]);
    const after = guess(g, seekerOf(g), decoy, 5000);
    expect(after.seekEndsAt).toBe(g.seekEndsAt! - DEFAULT_CONFIG.penaltyMs);
    expect(() => guess(after, seekerOf(g), decoy, 6000)).toThrow(/already/);
    const empty = SPOTS.find((s) => isFree(g, s.id))!.id;
    expect(() => guess(after, seekerOf(g), empty, 6000)).toThrow(/Nothing/);
    expect(() => guess(after, g.hiders[0].id, decoy, 6000)).toThrow(/seeker/);
  });

  it("finds a hider on a right guess and ends the round when all are found", () => {
    const { g, placed } = seekingGame();
    const seeker = seekerOf(g);
    let s = guess(g, seeker, placed[0], 30_000);
    expect(s.hiders[0].found).toBe(true);
    expect(s.phase).toBe("seeking");
    expect(viewFor(s, seeker).finds).toHaveLength(1);
    s = guess(s, seeker, placed[1], 60_000);
    s = guess(s, seeker, placed[2], 90_000);
    expect(s.phase).toBe("roundOver");
    const r = s.lastResult!;
    expect(r.allFound).toBe(true);
    // 3 finds, plus half the seconds left (90 s left -> 45).
    expect(r.points[seeker]).toBe(150 + 45);
    expect(r.points[g.hiders[0].id]).toBe(10);
    expect(r.points[g.hiders[2].id]).toBe(30);
    // Now everyone sees where everyone was.
    expect(viewFor(s, seeker).lastResult?.hiders).toHaveLength(3);
  });

  it("gives survivors a bonus when time runs out", () => {
    const { g, placed } = seekingGame();
    const s1 = guess(g, seekerOf(g), placed[0], 30_000);
    expect(timeUp(s1, 100_000)).toBe(s1);
    const s = timeUp(s1, s1.seekEndsAt!);
    expect(s.phase).toBe("roundOver");
    expect(s.lastResult!.points[g.hiders[1].id]).toBe(60 + DEFAULT_CONFIG.survivorBonus);
    expect(s.lastResult!.points[seekerOf(g)]).toBe(50);
  });

  it("lets a hider sneak nearby once the cooldown is over", () => {
    const { g } = seekingGame();
    const h = g.hiders[0];
    const near = SPOTS.find(
      (s) => isFree(g, s.id) && distance(s.id, h.spot!) <= DEFAULT_CONFIG.sneakRange,
    )!;
    const far = SPOTS.find(
      (s) => isFree(g, s.id) && distance(s.id, h.spot!) > DEFAULT_CONFIG.sneakRange,
    )!;
    const kind = kindsFor(near.zone)[0];
    expect(() => sneak(g, h.id, near.id, kind, 1000)).toThrow(/still/);
    const t = DEFAULT_CONFIG.sneakCooldownMs;
    expect(() => sneak(g, h.id, far.id, kindsFor(far.zone)[0], t)).toThrow(/far/);
    const s = sneak(g, h.id, near.id, kind, t);
    expect(s.hiders[0]).toMatchObject({ spot: near.id, kind });
    expect(() => sneak(s, h.id, h.spot!, "pot", t + 1)).toThrow(/still/);
  });
});

describe("a whole game", () => {
  it("runs a round per player and adds up the points", () => {
    let g = newGame(9);
    const rng = seeded(10);
    let now = 0;
    for (let r = 0; r < 4; r++) {
      expect(g.round).toBe(r);
      g = beginSeeking(g, rng, (now += 25_000));
      g = timeUp(g, (now += DEFAULT_CONFIG.seekMs));
      expect(g.phase).toBe("roundOver");
      g = nextRound(g, rng, (now += 9000));
    }
    expect(g.phase).toBe("finished");
    // Nobody found anyone: each player hid 3 times and survived.
    const each = 3 * (60 + DEFAULT_CONFIG.survivorBonus);
    expect(g.players.map((p) => p.score)).toEqual([each, each, each, each]);
    const sum = summarize(g);
    expect(sum.rounds).toBe(4);
    expect(sum.standings.every((s) => s.place === 1)).toBe(true);
  });
});
