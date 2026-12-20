import { describe, expect, it } from "vitest";
import { casualBot } from "./bots";
import {
  addBet,
  allReady,
  availablePoints,
  canBet,
  countMatches,
  createGame,
  DEFAULT_CONFIG,
  DICE_COUNT,
  FACES,
  type Face,
  type GameState,
  nextRound,
  payout,
  RuleError,
  resolveRoll,
  rollDice,
  scoreBets,
  setBets,
  setReady,
  standings,
  summarize,
  winners,
} from "./rules";

function seededRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const SEATS = [
  { id: "a", name: "Asha" },
  { id: "b", name: "Bikram" },
  { id: "bot1", name: "Hari Bot", isBot: true },
  { id: "bot2", name: "Sita Bot", isBot: true },
];

const roll = (...faces: Face[]) => faces;

describe("payout", () => {
  it("needs two or more matching dice by default, then pays once per die", () => {
    expect(DEFAULT_CONFIG.minMatches).toBe(2);
    expect(payout(100, 2)).toBe(200);
    expect(payout(100, 3)).toBe(300);
    expect(payout(100, 6)).toBe(600);
  });
  it("loses the bet on zero or one matching die", () => {
    expect(payout(100, 0)).toBe(-100);
    expect(payout(100, 1)).toBe(-100);
  });
  it("can be set to the looser rule where one match pays", () => {
    expect(payout(100, 1, { minMatches: 1 })).toBe(100);
    expect(payout(100, 0, { minMatches: 1 })).toBe(-100);
  });
  it("scores several faces independently", () => {
    const r = roll("crown", "crown", "heart", "spade", "spade", "spade");
    const res = scoreBets({ crown: 50, heart: 20, flag: 30 }, r);
    expect(res).toEqual([
      { face: "crown", bet: 50, matches: 2, delta: 100 },
      { face: "flag", bet: 30, matches: 0, delta: -30 },
      { face: "heart", bet: 20, matches: 1, delta: -20 },
    ]);
  });
});

describe("dice", () => {
  it("rolls six valid faces", () => {
    const r = rollDice(seededRng(1));
    expect(r).toHaveLength(DICE_COUNT);
    for (const f of r) expect(FACES).toContain(f);
  });
  it("never goes out of range even if rng returns almost 1", () => {
    expect(rollDice(() => 0.9999999999)).toEqual(Array(6).fill("club"));
  });
  it("lands on every face over many rolls", () => {
    const rng = seededRng(42);
    const counts = new Map<Face, number>();
    for (let i = 0; i < 2000; i++)
      for (const f of rollDice(rng)) counts.set(f, (counts.get(f) ?? 0) + 1);
    for (const f of FACES) expect(counts.get(f)!).toBeGreaterThan(1500);
  });
  it("counts matches", () => {
    expect(countMatches(roll("flag", "flag", "club", "flag", "heart", "club"), "flag")).toBe(3);
  });
});

describe("betting", () => {
  it("starts everyone on the same points", () => {
    const g = createGame(SEATS);
    expect(g.players.map((p) => p.points)).toEqual([1000, 1000, 1000, 1000]);
    expect(g.phase).toBe("betting");
    expect(g.round).toBe(1);
  });

  it("adds and takes back bets in steps of the minimum bet", () => {
    let g = createGame(SEATS);
    g = addBet(g, "a", "crown", 50);
    g = addBet(g, "a", "crown", 20);
    g = addBet(g, "a", "heart", 10);
    expect(g.players[0].bets).toEqual({ crown: 70, heart: 10 });
    expect(availablePoints(g.players[0])).toBe(920);
    g = addBet(g, "a", "heart", -10);
    expect(g.players[0].bets).toEqual({ crown: 70 });
    expect(() => addBet(g, "a", "flag", 15)).toThrow(RuleError);
  });

  it("won't let you bet more than you have", () => {
    const g = createGame(SEATS);
    expect(() => setBets(g, "a", { crown: 600, spade: 500 })).toThrow(/Not enough points/);
    expect(() => setBets(g, "a", { crown: -10 })).toThrow(RuleError);
  });

  it("rejects unknown faces and players", () => {
    const g = createGame(SEATS);
    expect(() => setBets(g, "a", { moon: 10 } as never)).toThrow(/Unknown face/);
    expect(() => setBets(g, "zzz", { crown: 10 })).toThrow(/No player/);
  });

  it("locks bets once a player is ready, and waits for everyone", () => {
    let g = createGame(SEATS);
    g = setBets(g, "a", { crown: 100 });
    g = setReady(g, "a", true);
    expect(() => addBet(g, "a", "crown", 10)).toThrow(/locked in/);
    expect(allReady(g)).toBe(false);
    for (const id of ["b", "bot1", "bot2"]) g = setReady(g, id, true);
    expect(allReady(g)).toBe(true);
  });
});

describe("a round", () => {
  it("settles every player's bets and shows the result", () => {
    let g = createGame(SEATS);
    g = setBets(g, "a", { crown: 100, heart: 50 });
    g = setBets(g, "b", { flag: 200 });
    const r = roll("crown", "crown", "crown", "heart", "club", "club");
    g = resolveRoll(g, r);
    expect(g.phase).toBe("result");
    expect(g.lastRoll).toEqual(r);
    // Crown x3 pays 300; heart x1 is below two matches, so it loses.
    expect(g.players.find((p) => p.id === "a")!.points).toBe(1000 + 300 - 50);
    expect(g.players.find((p) => p.id === "b")!.points).toBe(800);
    expect(g.players.find((p) => p.id === "bot1")!.points).toBe(1000);
    expect(g.history[0].results.find((x) => x.playerId === "a")!.delta).toBe(250);
    // Bets stay visible in the result phase, and clear on the next round.
    expect(g.players[0].bets).toEqual({ crown: 100, heart: 50 });
    g = nextRound(g);
    expect(g.round).toBe(2);
    expect(g.phase).toBe("betting");
    expect(g.players[0].bets).toEqual({});
  });

  it("can't roll twice or bet during the result", () => {
    let g = createGame(SEATS);
    g = resolveRoll(g, rollDice(seededRng(3)));
    expect(() => resolveRoll(g, rollDice(seededRng(4)))).toThrow(RuleError);
    expect(() => setBets(g, "a", { crown: 10 })).toThrow(/Betting is closed/);
  });

  it("rejects a malformed roll", () => {
    const g = createGame(SEATS);
    expect(() => resolveRoll(g, ["crown"])).toThrow(RuleError);
    expect(() => resolveRoll(g, Array(6).fill("moon") as Face[])).toThrow(RuleError);
  });
});

describe("the whole game", () => {
  it("finishes after the set number of rolls, richest first", () => {
    let g = createGame(SEATS, { rounds: 3 });
    for (let i = 0; i < 3; i++) {
      g = setBets(g, "a", { crown: 100 });
      g = resolveRoll(g, roll("crown", "crown", "flag", "flag", "flag", "flag"));
      g = nextRound(g);
    }
    expect(g.phase).toBe("finished");
    expect(g.history).toHaveLength(3);
    expect(winners(g).map((w) => w.playerId)).toEqual(["a"]);
    expect(g.players[0].points).toBe(1600);
    const s = standings(g);
    expect(s[0].place).toBe(1);
    // The other three are tied on 1000 and share second place.
    expect(s.slice(1).map((x) => x.place)).toEqual([2, 2, 2]);
  });

  it("ends early when nobody can afford a bet, and broke players sit out", () => {
    let g = createGame(SEATS.slice(0, 2), { rounds: 10, startingPoints: 100 });
    g = setBets(g, "a", { crown: 100 });
    g = setBets(g, "b", { crown: 100 });
    g = resolveRoll(g, roll("flag", "flag", "flag", "flag", "flag", "flag"));
    expect(g.players.map((p) => p.points)).toEqual([0, 0]);
    expect(allReady({ ...g, phase: "betting" } as GameState)).toBe(true);
    g = nextRound(g);
    expect(g.phase).toBe("finished");
  });

  it("summarises the game for the later coins and XP system", () => {
    let g = createGame(SEATS, { rounds: 1 });
    g = resolveRoll(g, rollDice(seededRng(9)));
    expect(() => summarize(g)).toThrow(RuleError);
    g = nextRound(g);
    const sum = summarize(g);
    expect(sum).toMatchObject({
      game: "langur-burja",
      rounds: 1,
      humans: 2,
      bots: 2,
      startingPoints: 1000,
    });
    expect(sum.standings).toHaveLength(4);
  });

  it("plays full games with bots in every seat without breaking a rule", () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rng = seededRng(seed);
      let g = createGame(
        ["1", "2", "3", "4"].map((id) => ({ id, name: id, isBot: true })),
        { rounds: 15 },
      );
      let total = g.players.reduce((s, p) => s + p.points, 0);
      while (g.phase !== "finished") {
        for (const p of g.players) {
          g = setBets(g, p.id, casualBot.chooseBets(g, p.id, rng));
          g = setReady(g, p.id, true);
        }
        expect(allReady(g)).toBe(true);
        const before = g;
        g = resolveRoll(g, rollDice(rng));
        const deltas = g.history.at(-1)!.results.reduce((s, r) => s + r.delta, 0);
        total += deltas;
        expect(g.players.reduce((s, p) => s + p.points, 0)).toBe(total);
        for (const p of g.players) expect(p.points).toBeGreaterThanOrEqual(0);
        expect(before.round).toBe(g.round);
        g = nextRound(g);
      }
      expect(g.history.length).toBeGreaterThan(0);
      expect(g.history.length).toBeLessThanOrEqual(15);
    }
  });
});

describe("casual bot", () => {
  it("bets a small share of its points on one to three faces", () => {
    const rng = seededRng(7);
    const g = createGame(SEATS);
    for (let i = 0; i < 100; i++) {
      const bets = casualBot.chooseBets(g, "bot1", rng);
      const faces = Object.keys(bets);
      expect(faces.length).toBeGreaterThanOrEqual(1);
      expect(faces.length).toBeLessThanOrEqual(3);
      const total = Object.values(bets).reduce((s, v) => s + (v ?? 0), 0);
      expect(total).toBeGreaterThanOrEqual(10);
      expect(total).toBeLessThanOrEqual(200);
      expect(() => setBets(g, "bot1", bets)).not.toThrow();
    }
  });
  it("bets nothing when it is broke", () => {
    const g = createGame(SEATS, { startingPoints: 5 });
    expect(casualBot.chooseBets(g, "bot1")).toEqual({});
  });
});

// Checks that mutation testing (StrykerJS) showed were missing.
describe("house rules and edges", () => {
  it("rejects bad room settings and duplicate players", () => {
    expect(() => createGame([])).toThrow(/at least one/);
    expect(() =>
      createGame([
        { id: "a", name: "A" },
        { id: "a", name: "B" },
      ]),
    ).toThrow(/unique/);
    expect(() => createGame(SEATS, { rounds: 0 })).toThrow(/Rounds/);
    expect(() => createGame(SEATS, { rounds: 2.5 })).toThrow(/Rounds/);
    expect(() => createGame(SEATS, { minBet: 0 })).toThrow(/Minimum bet/);
    expect(() => createGame(SEATS, { minBet: 7.5 })).toThrow(/Minimum bet/);
    expect(() => createGame(SEATS, { minMatches: 0 })).toThrow(/minMatches/);
    expect(() => createGame(SEATS, { minMatches: DICE_COUNT + 1 })).toThrow(/minMatches/);
    // The edges themselves are fine.
    expect(
      createGame([{ id: "solo", name: "Solo" }], { rounds: 1, minBet: 1, minMatches: 1 }).players,
    ).toHaveLength(1);
    expect(createGame(SEATS, { minMatches: DICE_COUNT }).config.minMatches).toBe(DICE_COUNT);
  });

  it("a player with exactly the minimum bet can still bet", () => {
    const g = createGame(SEATS.slice(0, 2), { startingPoints: 10, minBet: 10 });
    expect(canBet(g, g.players[0])).toBe(true);
    const broke = createGame(SEATS.slice(0, 2), { startingPoints: 9, minBet: 10 });
    expect(canBet(broke, broke.players[0])).toBe(false);
  });

  it("only takes whole bets in steps of the minimum", () => {
    const g = createGame(SEATS);
    expect(() => setBets(g, "a", { crown: 10.5 })).toThrow(/whole points/);
    expect(() => setBets(g, "a", { crown: 15 })).toThrow(/steps of 10/);
    expect(() => setBets(g, "a", { crown: 5 })).toThrow(/steps of 10/);
    expect(setBets(g, "a", { crown: 0, heart: 20 }).players[0].bets).toEqual({ heart: 20 });
    // Betting everything is allowed.
    expect(setBets(g, "a", { crown: 1000 }).players[0].bets).toEqual({ crown: 1000 });
  });

  it("a zero or negative bet neither wins nor loses", () => {
    expect(payout(0, 6)).toBe(0);
    expect(payout(-10, 6)).toBe(0);
  });

  it("ranks richest first without reordering the table", () => {
    let g = createGame(SEATS);
    g = setBets(g, "b", { crown: 100 });
    g = setBets(g, "bot2", { heart: 100 });
    g = resolveRoll(g, roll("crown", "crown", "crown", "heart", "flag", "flag"));
    // b won 300, bot2 lost 100, the others stay on 1000.
    expect(standings(g).map((s) => [s.playerId, s.points, s.place])).toEqual([
      ["b", 1300, 1],
      ["a", 1000, 2],
      ["bot1", 1000, 2],
      ["bot2", 900, 4],
    ]);
    expect(g.players.map((p) => p.id)).toEqual(["a", "b", "bot1", "bot2"]);
  });
});
