import { describe, expect, it } from "vitest";
import { POCKETS, strikerSpot } from "./board";
import {
  boardPoints,
  checkShot,
  createGame,
  type GameState,
  matchWinners,
  nextBoard,
  playShot,
  QUEEN_ID,
  RuleError,
  skipTurn,
  strikerPlace,
} from "./game";
import type { Disc } from "./physics";
import {
  type CarromRules,
  DEFAULT_RULES,
  describeRules,
  PRESETS,
  presetOf,
  sanitizeRules,
} from "./rules";

const players = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: String(i), name: `P${i}`, isBot: false }));

function game(rules: Partial<CarromRules> = {}, discs?: Disc[]): GameState {
  const r = { ...DEFAULT_RULES, ...rules };
  const g = createGame(players(r.seats), r);
  return { ...g, breakShot: false, discs: discs ?? g.discs };
}

const coin = (id: number, kind: Disc["kind"], x: number, y: number): Disc => ({
  id,
  kind,
  x,
  y,
  vx: 0,
  vy: 0,
  on: true,
});
const off = (id: number, kind: Disc["kind"]): Disc => ({
  ...coin(id, kind, -100, -100),
  on: false,
});

/** A layout: the given coins on the board, the rest already pocketed (credited to nobody). */
function layout(on: Disc[]): Disc[] {
  const all: Disc[] = [];
  for (let id = 1; id <= 19; id++) {
    const found = on.find((d) => d.id === id);
    if (found) all.push(found);
    else all.push(off(id, id === QUEEN_ID ? "queen" : id % 2 === 0 ? "white" : "black"));
  }
  return all;
}

/**
 * A coin sitting on the line from seat 0's striker (far left of the base
 * line) to the top-left pocket, 80 mm short of it, and a gentle straight
 * shot that sinks it while the striker stops well short.
 */
const P = POCKETS[0];
const S = strikerSpot(0, 0);
const L = Math.hypot(P.x - S.x, P.y - S.y);
const U = { x: (P.x - S.x) / L, y: (P.y - S.y) / L };
const C = { x: P.x - U.x * 80, y: P.y - U.y * 80 };
const nearPocket = (id: number, kind: Disc["kind"]) => coin(id, kind, C.x, C.y);
const sinkIt = () => {
  const contact = Math.hypot(C.x - S.x, C.y - S.y) - 36.5;
  const coinSpeed = Math.sqrt(2 * 900 * 120);
  const atContact = coinSpeed / ((1.9 * 15) / 20.5);
  const v = Math.sqrt(atContact ** 2 + 2 * 900 * contact);
  return { t: 0, dx: U.x, dy: U.y, power: v / 2800 };
};

describe("rules settings", () => {
  it("cleans rules from outside and keeps valid ones", () => {
    const r = sanitizeRules({
      seats: 4,
      pointsToWin: 25,
      turnSeconds: 999,
      queenCover: "yes",
      variant: "points",
      whitePoints: 30,
    });
    expect(r.seats).toBe(4);
    expect(r.pointsToWin).toBe(25);
    expect(r.turnSeconds).toBe(DEFAULT_RULES.turnSeconds);
    expect(r.queenCover).toBe(true);
    expect(r.variant).toBe("points");
    expect(r.whitePoints).toBe(30);
    expect(sanitizeRules(null)).toEqual(DEFAULT_RULES);
  });
  it("knows the presets and describes rules in words", () => {
    for (const p of PRESETS) expect(presetOf(p.rules)).toBe(p.id);
    expect(presetOf({ ...DEFAULT_RULES, foulPenalty: 2 })).toBeNull();
    expect(describeRules(DEFAULT_RULES).join(" ")).toMatch(/cover/i);
  });
});

describe("shots", () => {
  it("refuses a shot out of turn, backwards, or with the striker on a coin", () => {
    const g = game();
    expect(() => checkShot(g, 1, { t: 0.5, dx: 0, dy: -1, power: 0.5 })).toThrow(RuleError);
    expect(() => checkShot(g, 0, { t: 0.5, dx: 0, dy: 1, power: 0.5 })).toThrow(/forward/);
    const blocked = game(
      {},
      layout([coin(2, "white", strikerSpot(0, 0.5).x, strikerSpot(0, 0.5).y)]),
    );
    expect(strikerPlace(blocked, 0, 0.5).blocked).toBe(true);
    expect(() => checkShot(blocked, 0, { t: 0.5, dx: 0, dy: -1, power: 0.5 })).toThrow(/coin/);
    expect(() =>
      checkShot(game({ forwardOnly: false }), 0, { t: 0.5, dx: 0, dy: 1, power: 0.5 }),
    ).not.toThrow();
  });

  it("pocketing your own coin keeps the turn; nothing passes it", () => {
    const g = game(
      {},
      layout([
        nearPocket(2, "white"),
        coin(3, "black", 370, 300),
        coin(QUEEN_ID, "queen", 300, 370),
        coin(4, "white", 500, 200),
      ]),
    );
    const after = playShot(g, 0, sinkIt()).game;
    expect(after.discs.find((d) => d.id === 2)!.on).toBe(false);
    expect(after.credit[2]).toBe(0);
    expect(after.turn).toBe(0);
    const miss = playShot(after, 0, { t: 0.5, dx: 0, dy: -1, power: 0.05 }).game;
    expect(miss.turn).toBe(1);
  });

  it("pocketing only the other side's coin counts for them and passes the turn", () => {
    const g = game(
      {},
      layout([
        nearPocket(3, "black"),
        coin(2, "white", 370, 200),
        coin(5, "black", 500, 200),
        coin(QUEEN_ID, "queen", 300, 370),
      ]),
    );
    const after = playShot(g, 0, sinkIt()).game;
    expect(after.credit[3]).toBe(1);
    expect(after.turn).toBe(1);
  });

  it("striker in a pocket is a foul: the coin goes back, or is owed", () => {
    // Straight at the corner pocket with nothing in the way.
    const P3 = POCKETS[3];
    const s = strikerSpot(0, 0);
    const shot = { t: 0, dx: P3.x - s.x, dy: P3.y - s.y, power: 0.3 };
    const g = game(
      { forwardOnly: false },
      layout([
        coin(2, "white", 370, 200),
        coin(4, "white", 400, 200),
        coin(3, "black", 300, 200),
        coin(QUEEN_ID, "queen", 370, 370),
      ]),
    );
    const r = playShot(g, 0, shot);
    expect(r.record.pocketed).toContain(0);
    expect(r.record.foul).toBe(true);
    expect(r.game.owed[0]).toBe(1);
    expect(r.game.turn).toBe(1);
    // With a coin already pocketed, it comes back instead.
    const g2 = { ...g, credit: g.credit.map((c, id) => (id === 6 ? 0 : c)), creditOrder: [6] };
    const r2 = playShot(g2, 0, shot);
    expect(r2.game.owed[0]).toBe(0);
    expect(r2.game.discs.find((d) => d.id === 6)!.on).toBe(true);
    expect(r2.game.credit[6]).toBeNull();
  });

  it("queen: too early goes back; pending must be covered next shot", () => {
    const g = game(
      {},
      layout([
        nearPocket(QUEEN_ID, "queen"),
        coin(2, "white", 370, 200),
        coin(4, "white", 420, 200),
        coin(3, "black", 300, 200),
      ]),
    );
    const early = playShot(g, 0, sinkIt()).game;
    expect(early.queen.state).toBe("board");
    expect(early.discs.find((d) => d.id === QUEEN_ID)!.on).toBe(true);

    const withOwn = { ...g, credit: g.credit.map((c, id) => (id === 6 ? 0 : c)), creditOrder: [6] };
    const pending = playShot(withOwn, 0, sinkIt()).game;
    expect(pending.queen).toEqual({ state: "pending", owner: 0 });
    expect(pending.turn).toBe(0);
    // Miss the cover: the queen returns.
    const missed = playShot(pending, 0, { t: 0.5, dx: 0, dy: -1, power: 0.05 }).game;
    expect(missed.queen.state).toBe("board");
    expect(missed.discs.find((d) => d.id === QUEEN_ID)!.on).toBe(true);
    expect(missed.turn).toBe(1);
    // Running out of time with a pending queen returns it too.
    const timedOut = skipTurn(pending, 0);
    expect(timedOut.queen.state).toBe("board");
    expect(timedOut.turn).toBe(1);
  });

  it("queen with no cover rule counts at once", () => {
    const g = game(
      { queenCover: false, queenAfterOwnCoin: false },
      layout([
        nearPocket(QUEEN_ID, "queen"),
        coin(2, "white", 370, 200),
        coin(3, "black", 300, 200),
      ]),
    );
    const after = playShot(g, 0, sinkIt()).game;
    expect(after.queen).toEqual({ state: "covered", owner: 0 });
  });

  it("last coin before the queen is a foul", () => {
    const g = game(
      {},
      layout([
        nearPocket(2, "white"),
        coin(3, "black", 300, 200),
        coin(QUEEN_ID, "queen", 370, 370),
      ]),
    );
    const r = playShot(g, 0, sinkIt());
    expect(r.record.foul).toBe(true);
    expect(r.game.discs.find((d) => d.id === 2)!.on).toBe(true);
    expect(r.game.phase).toBe("aim");
  });

  it("clearing the board scores the coins left plus the queen bonus", () => {
    const base = game(
      {},
      layout([nearPocket(2, "white"), coin(3, "black", 300, 200), coin(5, "black", 400, 200)]),
    );
    const g: GameState = {
      ...base,
      queen: { state: "covered", owner: 0 },
      credit: base.credit.map((c, id) => (id === QUEEN_ID ? 0 : c)),
    };
    const after = playShot(g, 0, sinkIt()).game;
    expect(after.phase).toBe("finished");
    expect(after.score).toEqual([2 + 3, 0]);
    expect(matchWinners(after)).toEqual([0]);
  });

  it("in a longer match the board ends, then a new one is racked", () => {
    const base = game(
      { pointsToWin: 25 },
      layout([nearPocket(2, "white"), coin(3, "black", 300, 200)]),
    );
    const g: GameState = { ...base, queen: { state: "covered", owner: 0 } };
    const after = playShot(g, 0, sinkIt()).game;
    expect(after.phase).toBe("boardOver");
    const next = nextBoard(after);
    expect(next.board).toBe(2);
    expect(next.turn).toBe(1);
    expect(next.discs.filter((d) => d.on)).toHaveLength(19);
    expect(next.score).toEqual(after.score);
  });

  it("point carrom: every coin is yours and the board ends when it's clear", () => {
    const g = game({ variant: "points", seats: 4 }, layout([nearPocket(3, "black")]));
    const after = playShot(g, 0, sinkIt()).game;
    expect(after.phase).toBe("finished");
    expect(boardPoints(after)[0]).toBe(10);
    expect(matchWinners(after)).toEqual([0]);
  });
});

// Checks that mutation testing (StrykerJS) showed were missing.
describe("house rules from outside", () => {
  it("takes coin values from 0 to the maximum, and nothing else", () => {
    expect(sanitizeRules({ whitePoints: 0, blackPoints: 100, queenPoints: 1 })).toMatchObject({
      whitePoints: 0,
      blackPoints: 100,
      queenPoints: 1,
    });
    const bad = sanitizeRules({ whitePoints: -1, blackPoints: 101, queenPoints: 2.5 });
    expect(bad.whitePoints).toBe(DEFAULT_RULES.whitePoints);
    expect(bad.blackPoints).toBe(DEFAULT_RULES.blackPoints);
    expect(bad.queenPoints).toBe(DEFAULT_RULES.queenPoints);
    expect(sanitizeRules({ whitePoints: "50" }).whitePoints).toBe(DEFAULT_RULES.whitePoints);
  });

  it("a preset ignores seat count and bot level, but nothing else", () => {
    expect(presetOf({ ...DEFAULT_RULES, seats: 4, botLevel: "hard" })).toBe("quick");
    expect(presetOf({ ...DEFAULT_RULES, queenBonus: 0 })).toBeNull();
    expect(presetOf({ ...DEFAULT_RULES, variant: "points", whitePoints: 25 })).toBeNull();
  });

  it("describes each set of rules the way it plays", () => {
    const singles = describeRules(DEFAULT_RULES).join(" ");
    expect(singles).toMatch(/Singles/);
    expect(singles).toMatch(/One board decides it/);
    expect(singles).toMatch(/Queen bonus: 3/);
    expect(singles).toMatch(/before the queen/);
    expect(singles).toMatch(/give back 1 coin\./);
    expect(singles).toMatch(/30 seconds per shot/);

    const relaxed = describeRules({
      ...PRESETS.find((p) => p.id === "relaxed")!.rules,
      seats: 4,
      pointsToWin: 25,
      queenBonus: 0,
      foulPenalty: 2,
    }).join(" ");
    expect(relaxed).toMatch(/Doubles/);
    expect(relaxed).toMatch(/First to 25 points/);
    expect(relaxed).not.toMatch(/Queen bonus/);
    expect(relaxed).not.toMatch(/before the queen/);
    expect(relaxed).toMatch(/No cover needed/);
    expect(relaxed).toMatch(/give back 2 coins/);
    expect(relaxed).toMatch(/any direction/);
    expect(relaxed).toMatch(/No shot clock/);

    const points = describeRules({
      ...DEFAULT_RULES,
      variant: "points",
      seats: 4,
      foulPenalty: 0,
    }).join(" ");
    expect(points).toMatch(/Point carrom.*4 players/);
    expect(points).toMatch(/White 20, black 10, queen 50/);
    expect(points).not.toMatch(/Singles|Doubles|before the queen/);
    expect(points).toMatch(/no coins given back/);
  });
});
