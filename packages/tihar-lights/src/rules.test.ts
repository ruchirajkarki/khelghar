import { describe, expect, it } from "vitest";
import {
  allLitButSplit,
  buildBoard,
  cycleLink,
  type Difficulty,
  dailyDifficulty,
  dailyNumber,
  dailyPuzzle,
  emptyStrings,
  generate,
  hint,
  houseState,
  isSolved,
  levelDifficulty,
  levelPuzzle,
  linkBetween,
  nepalDateKey,
  type Puzzle,
  RECIPES,
  setLink,
  solve,
} from "./index";

/**
 * A small hand-made puzzle with one answer (a path 2–0–1–3):
 *  2 . 2
 *  . . .
 *  1 . 1
 */
const square: Puzzle = {
  width: 3,
  height: 3,
  difficulty: "gentle",
  seed: "test",
  houses: [
    { id: 0, x: 0, y: 0, need: 2 },
    { id: 1, x: 2, y: 0, need: 2 },
    { id: 2, x: 0, y: 2, need: 1 },
    { id: 3, x: 2, y: 2, need: 1 },
  ],
};

describe("board", () => {
  it("finds the links between facing houses", () => {
    const b = buildBoard(square);
    expect(b.links).toHaveLength(4);
    expect(linkBetween(b, 0, 1)?.dir).toBe("across");
    expect(linkBetween(b, 0, 2)?.dir).toBe("down");
    expect(linkBetween(b, 0, 3)).toBeUndefined();
  });

  it("knows which links cross", () => {
    // A plus shape: across 0–1 crosses down 2–3.
    const plus = buildBoard({
      width: 3,
      height: 3,
      difficulty: "gentle",
      seed: "x",
      houses: [
        { id: 0, x: 1, y: 0, need: 1 },
        { id: 1, x: 0, y: 1, need: 1 },
        { id: 2, x: 2, y: 1, need: 1 },
        { id: 3, x: 1, y: 2, need: 1 },
      ],
    });
    const across = linkBetween(plus, 1, 2)!.id;
    const down = linkBetween(plus, 0, 3)!.id;
    expect(plus.crosses[across]).toEqual([down]);
    const s = cycleLink(plus, emptyStrings(plus), across);
    expect(s.ok).toBe(true);
    if (!s.ok) return;
    const blocked = cycleLink(plus, s.strings, down);
    expect(blocked).toEqual({ ok: false, reason: "blocked", by: across });
  });
});

describe("rules", () => {
  it("cycles a link 0, 1, 2, 0", () => {
    const b = buildBoard(square);
    const l = linkBetween(b, 0, 1)!.id;
    let s = emptyStrings(b);
    const counts: number[] = [];
    for (let i = 0; i < 3; i++) {
      const r = cycleLink(b, s, l);
      if (!r.ok) throw new Error("blocked");
      s = r.strings;
      counts.push(r.count);
    }
    expect(counts).toEqual([1, 2, 0]);
  });

  it("tracks house states and spots the win", () => {
    const b = buildBoard(square);
    let s = emptyStrings(b);
    expect(houseState(b, s, 0)).toBe("dark");
    s = setLink(b, s, linkBetween(b, 0, 1)!.id, 1);
    expect(houseState(b, s, 0)).toBe("short");
    s = setLink(b, s, linkBetween(b, 0, 2)!.id, 1);
    expect(houseState(b, s, 0)).toBe("lit");
    expect(houseState(b, s, 2)).toBe("lit");
    expect(isSolved(b, s)).toBe(false);
    s = setLink(b, s, linkBetween(b, 2, 3)!.id, 2);
    expect(houseState(b, s, 2)).toBe("over");
    s = setLink(b, s, linkBetween(b, 2, 3)!.id, 0);
    s = setLink(b, s, linkBetween(b, 1, 3)!.id, 1);
    expect(isSolved(b, s)).toBe(true);
  });

  it("needs every house joined into one neighbourhood", () => {
    // Two separate pairs each fully lit is not a win.
    const p: Puzzle = {
      width: 3,
      height: 3,
      difficulty: "gentle",
      seed: "split",
      houses: [
        { id: 0, x: 0, y: 0, need: 1 },
        { id: 1, x: 2, y: 0, need: 1 },
        { id: 2, x: 0, y: 2, need: 1 },
        { id: 3, x: 2, y: 2, need: 1 },
      ],
    };
    const b = buildBoard(p);
    let s = emptyStrings(b);
    s = setLink(b, s, linkBetween(b, 0, 1)!.id, 1);
    s = setLink(b, s, linkBetween(b, 2, 3)!.id, 1);
    expect(isSolved(b, s)).toBe(false);
    expect(allLitButSplit(b, s)).toBe(true);
    // And the solver agrees it has no answer at all.
    expect(solve(b).count).toBe(0);
  });
});

describe("solver", () => {
  it("solves the hand-made puzzle and finds it unique", () => {
    const b = buildBoard(square);
    const r = solve(b);
    expect(r.count).toBe(1);
    expect(isSolved(b, r.solution!)).toBe(true);
  });

  it("finds more than one answer when there is", () => {
    // A ring of four 3s: doubles across and singles down, or the other way round.
    const ring = buildBoard({ ...square, houses: square.houses.map((h) => ({ ...h, need: 3 })) });
    expect(solve(ring).count).toBe(2);
  });
});

describe("generator", () => {
  const levels: Difficulty[] = ["gentle", "easy", "medium", "hard", "expert"];
  for (const d of levels) {
    it(`makes ${d} puzzles with exactly one answer`, () => {
      for (let i = 0; i < (d === "expert" ? 2 : 4); i++) {
        const g = generate(`test-${i}`, d);
        const r = RECIPES[d];
        expect(g.puzzle.houses.length).toBeGreaterThanOrEqual(r.minHouses);
        expect(isSolved(g.board, g.solution)).toBe(true);
        expect(solve(g.board, 2, 500_000).count).toBe(1);
        for (const h of g.puzzle.houses) {
          expect(h.need).toBeGreaterThanOrEqual(1);
          expect(h.need).toBeLessThanOrEqual(8);
        }
      }
    });
  }

  it("is the same for the same seed", () => {
    expect(generate("same", "medium").puzzle).toEqual(generate("same", "medium").puzzle);
    expect(generate("same", "medium").puzzle).not.toEqual(generate("other", "medium").puzzle);
  });

  it("hints walk to the answer", () => {
    const g = generate("hints", "easy");
    let s = emptyStrings(g.board);
    s[0] = g.solution[0] === 2 ? 0 : 2; // a wrong start
    for (let i = 0; i < 100 && !isSolved(g.board, s); i++) {
      const h = hint(g.board, s, g.solution)!;
      s = setLink(g.board, s, h.link, h.count);
    }
    expect(isSolved(g.board, s)).toBe(true);
    expect(hint(g.board, s, g.solution)).toBeNull();
  });
});

describe("daily and levels", () => {
  it("uses the date in Nepal", () => {
    // 18:15 UTC on Dec 19 is already Dec 20 in Kathmandu.
    expect(nepalDateKey(new Date("2026-12-19T18:15:00Z"))).toBe("2026-12-20");
    expect(nepalDateKey(new Date("2026-12-19T18:14:00Z"))).toBe("2026-12-19");
    expect(dailyNumber("2026-12-19")).toBe(1);
    expect(dailyNumber("2027-01-01")).toBe(14);
  });

  it("is hardest on Saturday", () => {
    expect(dailyDifficulty("2026-12-19")).toBe("hard"); // a Saturday
    expect(dailyDifficulty("2026-12-20")).toBe("easy"); // Sunday
    expect(dailyDifficulty("2026-12-23")).toBe("medium");
  });

  it("gives everyone the same daily", () => {
    expect(dailyPuzzle("2026-12-21").puzzle).toEqual(dailyPuzzle("2026-12-21").puzzle);
  });

  it("starts the level path gentle and gets harder", () => {
    expect(levelDifficulty(1)).toBe("gentle");
    expect(levelDifficulty(3)).toBe("gentle");
    expect(levelDifficulty(4)).toBe("easy");
    expect(levelDifficulty(8)).toBe("easy");
    expect(levelDifficulty(9)).toBe("medium");
    expect(levelDifficulty(16)).toBe("medium");
    expect(levelDifficulty(17)).toBe("hard");
    expect(levelDifficulty(28)).toBe("hard");
    expect(levelDifficulty(29)).toBe("expert");
    expect(levelDifficulty(50)).toBe("expert");
    expect(levelPuzzle(1).puzzle.houses.length).toBeLessThan(levelPuzzle(30).puzzle.houses.length);
  });

  it("handles Monday easy difficulty and default dailyPuzzle date", () => {
    expect(dailyDifficulty("2026-12-21")).toBe("easy"); // Monday
    expect(dailyDifficulty("2026-12-22")).toBe("medium"); // Tuesday
    expect(dailyDifficulty("2026-12-25")).toBe("medium"); // Friday
    expect(isSolved(dailyPuzzle().board, dailyPuzzle().solution)).toBe(true);
  });
});

describe("board and rule boundary cases", () => {
  it("stops links at the first house in line and ignores T-junctions as crossings", () => {
    const b = buildBoard({
      width: 3,
      height: 3,
      difficulty: "gentle",
      seed: "line",
      houses: [
        { id: 0, x: 0, y: 0, need: 1 },
        { id: 1, x: 1, y: 0, need: 2 },
        { id: 2, x: 2, y: 0, need: 1 },
        { id: 3, x: 1, y: 1, need: 2 },
        { id: 4, x: 1, y: 2, need: 1 },
      ],
    });
    expect(linkBetween(b, 0, 2)).toBeUndefined();
    expect(linkBetween(b, 1, 4)).toBeUndefined();
    // Reverse lookup order (h2, h1) finds the same link.
    expect(linkBetween(b, 1, 0)?.id).toBe(linkBetween(b, 0, 1)?.id);
    expect(linkBetween(b, 3, 1)?.id).toBe(linkBetween(b, 1, 3)?.id);
    // T-junction sharing house 1 does not cross.
    for (const c of b.crosses) expect(c).toEqual([]);
  });

  it("clears crossing links on setLink(>0), rejects crossed boards in isSolved, and checks allLitButSplit", () => {
    // 4 houses on a cross plus border links so every house can reach need=1 either way.
    const cross = buildBoard({
      width: 3,
      height: 3,
      difficulty: "gentle",
      seed: "cross-solve",
      houses: [
        { id: 0, x: 1, y: 0, need: 2 },
        { id: 1, x: 0, y: 1, need: 2 },
        { id: 2, x: 2, y: 1, need: 1 },
        { id: 3, x: 1, y: 2, need: 1 },
        { id: 4, x: 0, y: 0, need: 2 },
      ],
    });
    const across = linkBetween(cross, 1, 2)!.id;
    const down = linkBetween(cross, 0, 3)!.id;
    let s = emptyStrings(cross);
    s = setLink(cross, s, across, 2);
    // Setting down to 0 leaves across intact; setting down > 0 clears across.
    expect(setLink(cross, s, down, 0)[across]).toBe(2);
    expect(setLink(cross, s, down, 1)[across]).toBe(0);

    // Force-laid crossing strings that satisfy every house's count and connectivity are still not solved.
    const forced = emptyStrings(cross);
    forced[across] = 1;
    forced[down] = 1;
    forced[linkBetween(cross, 4, 0)!.id] = 1;
    forced[linkBetween(cross, 4, 1)!.id] = 1;
    expect(allLitButSplit(cross, forced)).toBe(false);
    expect(isSolved(cross, forced)).toBe(false);
    expect(allLitButSplit(cross, emptyStrings(cross))).toBe(false);
  });

  it("prioritizes wrong strings in hint, then double-string ties and partially lit neighbours", () => {
    const b = buildBoard(square);
    const sol = solve(b).solution!;
    // Solution for square is link(0,2)=1, link(0,1)=1, link(1,3)=1, link(2,3)=0 (wait: 0 needs 2, 1 needs 2, 2 needs 1, 3 needs 1).
    const l01 = linkBetween(b, 0, 1)!.id;
    const over = sol.slice();
    over[l01] = 2;
    expect(hint(b, over, sol)).toEqual({ link: l01, count: 1, kind: "wrong" });

    // Double-string preference on an empty board when all houses have 0 strings so far.
    const dbl = buildBoard({
      width: 3,
      height: 3,
      difficulty: "gentle",
      seed: "dbl",
      houses: [
        { id: 0, x: 0, y: 0, need: 1 },
        { id: 1, x: 2, y: 0, need: 3 },
        { id: 2, x: 2, y: 2, need: 2 },
      ],
    });
    const dblSol = solve(dbl).solution!;
    const doubleLink = linkBetween(dbl, 1, 2)!.id;
    expect(dblSol[doubleLink]).toBe(2);
    expect(hint(dbl, emptyStrings(dbl), dblSol)).toEqual({
      link: doubleLink,
      count: 2,
      kind: "missing",
    });
  });
});
