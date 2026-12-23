import { describe, expect, it } from "vitest";
import { dailyMap, dailyNumber, nepalDateKey } from "./daily";
import { generate, walkableUnfolded } from "./generate";
import {
  allowedFolds,
  begin,
  canEnter,
  fold,
  houses,
  isDelivered,
  isLit,
  type Journey,
  open,
  pathTo,
  possibleFolds,
  step,
  walks,
} from "./journey";
import { STORY, storyMap } from "./levels";
import { E, type FoldMap, N, parseMap, printMap, S, W } from "./map";
import {
  flapOf,
  flatPaper,
  foldPaper,
  isFlat,
  MAX_LAYERS,
  type Paper,
  paperKey,
  sideUp,
  topCells,
  trailingEdge,
  turned,
} from "./paper";
import { seededRandom } from "./random";
import { type Solution, solve } from "./solver";

/** Play a plan through the same moves a player has; returns where it ends. */
function follow(map: FoldMap, plan: Solution): Journey {
  let j = begin(map);
  const walk = (to: number) => {
    const path = pathTo(map, j, to);
    if (!path) throw new Error("the plan walks where no road goes");
    for (const cell of path) j = step(map, j, cell);
  };
  /** Letters within reach are dropped off before moving on, as the solver assumes. */
  const visit = () => {
    houses(map).forEach((h, i) => {
      if (!(j.delivered & (1 << i)) && sideUp(j.paper, h.cell) === h.side && pathTo(map, j, h.cell))
        walk(h.cell);
    });
  };
  for (const { stand, move } of plan.steps) {
    visit();
    walk(stand);
    if (move.kind === "open") j = open(map, j);
    else {
      const result = fold(map, j, move.fold);
      if (!result.ok) throw new Error(`the plan folds where it can't: ${result.why}`);
      j = result.journey;
    }
  }
  visit();
  return j;
}

const solved = (map: FoldMap, limits = {}): Solution => {
  const s = solve(map, begin(map), limits);
  if (s.folds === null) throw new Error(s.reason);
  return s;
};

/** A plain sheet with nothing printed on it. */
const blank = (w: number, h: number, start: [number, number, 0 | 1] = [0, 0, 0]) => {
  const row = Array(w).fill("00.").join(" ");
  return parseMap({ day: Array(h).fill(row), night: Array(h).fill(row), start });
};

const must = (
  map: FoldMap,
  j: Journey,
  move: { pinch: number; dir: 1 | 2 | 4 | 8; line: number },
) => {
  const r = fold(map, j, move);
  if (!r.ok) throw new Error(r.why);
  return r.journey;
};

describe("maps as text", () => {
  it("reads back what it prints", () => {
    for (const { map } of STORY) expect(printMap(parseMap(map))).toEqual({ ...map });
  });
  it("refuses nonsense", () => {
    expect(() => parseMap({ day: ["00?"], night: ["00."], start: [0, 0, 0] })).toThrow();
    expect(() => parseMap({ day: ["00. 00."], night: ["00."], start: [0, 0, 0] })).toThrow();
  });
});

describe("paper", () => {
  it("lies flat with either side up, the back turned over like a page", () => {
    const front = flatPaper({ w: 3, h: 2 }, 0);
    expect([...front.x]).toEqual([0, 1, 2, 0, 1, 2]);
    const back = flatPaper({ w: 3, h: 2 }, 1);
    expect([...back.x]).toEqual([2, 1, 0, 2, 1, 0]);
    expect(sideUp(front, 0)).toBe(0);
    expect(sideUp(back, 0)).toBe(1);
    expect(isFlat(front) && isFlat(back)).toBe(true);
  });

  it("turns directions with the paper", () => {
    expect(turned(E, 1)).toBe(W);
    expect(turned(N, 1)).toBe(N);
    expect(turned(N | E, 2)).toBe(S | E);
    expect(turned(N | E, 3)).toBe(S | W);
  });

  it("folds an edge over and shows its back", () => {
    const size = { w: 4, h: 1 };
    const p = flatPaper(size, 0);
    const move = { pinch: 3, dir: W, line: 3 } as const;
    const flap = flapOf(size, p, move);
    expect(flap).toEqual([3]);
    const f = foldPaper(p, flap, move) as Paper;
    expect(f.x[3]).toBe(2);
    expect(f.z[3]).toBe(1);
    expect(sideUp(f, 3)).toBe(1);
    expect(topCells(f).size).toBe(3);
  });

  it("opens again when the flap is pulled back over its crease", () => {
    const size = { w: 4, h: 3 };
    const p = flatPaper(size, 0);
    const over = { pinch: 3, dir: W, line: 2 } as const;
    const f = foldPaper(p, flapOf(size, p, over), over) as Paper;
    const pinch = trailingEdge(size, f, 3, E);
    const back = { pinch, dir: E, line: 2 } as const;
    const again = foldPaper(f, flapOf(size, f, back), back) as Paper;
    expect(paperKey(again)).toBe(paperKey(p));
  });

  it("takes only the top sheet at a free edge, so a flap can be pleated back", () => {
    const size = { w: 6, h: 1 };
    const p = flatPaper(size, 0);
    const over = { pinch: 5, dir: W, line: 3 } as const;
    const f = foldPaper(p, flapOf(size, p, over), over) as Paper;
    const pleat = { pinch: 5, dir: E, line: 2 } as const;
    const flap = flapOf(size, f, pleat);
    expect(flap.sort()).toEqual([4, 5]);
    const g = foldPaper(f, flap, pleat) as Paper;
    // The far end shows its day side again, two cells nearer than it was.
    expect(sideUp(g, 5)).toBe(0);
    expect(g.x[5]).toBe(3);
  });

  it("lifts everything lying on the paper that is pulled", () => {
    const size = { w: 4, h: 1 };
    const p = flatPaper(size, 0);
    const over = { pinch: 3, dir: W, line: 2 } as const;
    const f = foldPaper(p, flapOf(size, p, over), over) as Paper;
    // Pulling the bottom sheet's far end takes the flap on it along.
    expect(flapOf(size, f, { pinch: 0, dir: E, line: 1 }).sort()).toEqual([0, 3]);
  });

  it("never tears: joined cells always lie side by side or in one pile", () => {
    const rand = seededRandom("tear");
    for (let run = 0; run < 60; run++) {
      const map = blank(5, 4);
      let p = flatPaper(map, 0);
      for (let k = 0; k < 6; k++) {
        const all = possibleFolds(map, p);
        const { move, flap } = all[Math.floor(rand() * all.length)];
        p = foldPaper(p, flap, move) ?? p;
        for (let c = 0; c < 20; c++) {
          const right = c % 5 < 4 ? c + 1 : -1;
          const down = c < 15 ? c + 5 : -1;
          for (const n of [right, down]) {
            if (n < 0) continue;
            const apart = Math.abs(p.x[c] - p.x[n]) + Math.abs(p.y[c] - p.y[n]);
            expect(apart).toBe(p.turn[c] === p.turn[n] ? 1 : 0);
          }
        }
        // Every pile counts up from the table without a gap, and never gets too thick.
        const piles = new Map<string, number[]>();
        for (let c = 0; c < 20; c++) {
          const key = `${p.x[c]},${p.y[c]}`;
          piles.set(key, [...(piles.get(key) ?? []), p.z[c]]);
        }
        for (const pile of piles.values()) {
          expect(pile.sort((a, b) => a - b)).toEqual(pile.map((_, i) => i));
          expect(pile.length).toBeLessThanOrEqual(MAX_LAYERS);
        }
      }
    }
  });

  it("stops folding when the paper is too thick", () => {
    const size = { w: 16, h: 1 };
    let p = flatPaper(size, 0);
    let folded = 0;
    for (const line of [8, 4, 2, 1]) {
      const bottom = [...p.x.keys()].find(
        (c) => p.z[c] === 0 && p.x[c] === Math.max(...p.x),
      ) as number;
      const move = { pinch: bottom, dir: W, line } as const;
      const next = foldPaper(p, flapOf(size, p, move), move);
      if (!next) break;
      p = next;
      folded++;
    }
    expect(folded).toBe(3);
  });
});

describe("the courier", () => {
  it("can't be lifted or covered", () => {
    const map = blank(4, 1, [2, 0, 0]);
    const j = begin(map);
    expect(fold(map, j, { pinch: 3, dir: W, line: 2 })).toEqual({ ok: false, why: "standing" });
    expect(fold(map, j, { pinch: 3, dir: W, line: 3 })).toEqual({ ok: false, why: "covered" });
    expect(fold(map, j, { pinch: 0, dir: E, line: 1 }).ok).toBe(true);
    expect(allowedFolds(map, j)).toHaveLength(1);
  });

  it("crosses from one side of the sheet to the other where roads meet", () => {
    const map = storyMap(0);
    const j = begin(map);
    expect(walks(map, j.paper, j.at, 0).size).toBe(2);
    const f = must(map, j, { pinch: 7, dir: W, line: 3 });
    const path = pathTo(map, f, 7);
    expect(path).toEqual([5, 7]);
    let at = f;
    for (const c of path as number[]) at = step(map, at, c);
    expect(isDelivered(map, at)).toBe(true);
    // Spread flat, the night side is up and the courier is on it.
    const flat = open(map, at);
    expect(sideUp(flat.paper, 7)).toBe(1);
    expect(isFlat(flat.paper)).toBe(true);
    expect(flat.folds).toBe(1);
  });

  it("can only cross rubble that paper has pressed flat, and it stays flat", () => {
    const map = parseMap({
      day: ["20. a0r 80."],
      night: ["00. 00. 00."],
      start: [0, 0, 0],
    });
    const j = begin(map);
    expect(pathTo(map, j, 2)).toBeNull();
    const pressed = must(map, j, { pinch: 2, dir: W, line: 2 });
    expect(pressed.pressed).toBe(1);
    expect(pathTo(map, open(map, pressed), 2)).toEqual([1, 2]);
  });

  it("isn't helped by the table: rubble face down on it stays", () => {
    const map = parseMap({ day: ["00. 00."], night: ["00. 00r"], start: [0, 0, 0] });
    // Turned face up and spread flat, nothing but the desk has touched it.
    const j = begin(map);
    expect(j.pressed).toBe(0);
    expect(open(map, j).pressed).toBe(0);
  });

  it("enters the dark only over a lamp", () => {
    const map = parseMap({
      day: ["20. a0. 00l 00."],
      night: ["00. 00. 00. 20d"],
      start: [0, 0, 0],
    });
    const j = begin(map);
    const lit = must(map, j, { pinch: 3, dir: W, line: 3 });
    expect(isLit(map, lit.paper, 3)).toBe(true);
    expect(canEnter(map, lit.paper, 3, 0)).toBe(true);
    const unlit = parseMap({ ...printMap(map), day: ["20. a0. 00. 00."] });
    const dark = must(unlit, begin(unlit), { pinch: 3, dir: W, line: 3 });
    expect(pathTo(unlit, dark, 3)).toBeNull();
  });

  it("changes between road and river only at a harbour", () => {
    const map = parseMap({
      day: ["20. 82. 0a. 28. 80."],
      night: ["00. 00. 00. 00. 00."],
      start: [0, 0, 0],
    });
    expect(pathTo(map, begin(map), 4)).toEqual([1, 2, 3, 4]);
    const noBoat = parseMap({ ...printMap(map), day: ["20. 80. 0a. 28. 80."] });
    expect(pathTo(noBoat, begin(noBoat), 4)).toBeNull();
  });
});

describe("the story", () => {
  it("has at least 20 maps with their own names", () => {
    expect(STORY.length).toBeGreaterThanOrEqual(20);
    expect(new Set(STORY.map((s) => s.name)).size).toBe(STORY.length);
  });

  it.each(STORY.map((s, i) => [i + 1, s.name, s.folds] as const))(
    "map %i, %s, can be won in %i folds and no fewer",
    (n, _name, folds) => {
      const map = storyMap(n - 1);
      const best = solved(map);
      expect(best.folds).toBe(folds);
      expect(solve(map, begin(map), { maxFolds: folds - 1 }).folds).toBeNull();
      const end = follow(map, best);
      expect(isDelivered(map, end)).toBe(true);
      expect(end.folds).toBe(folds);
    },
  );

  it("never lets a letter be walked to without folding", () => {
    STORY.forEach((_, i) => {
      const map = storyMap(i);
      if (!map.meet) expect(walkableUnfolded(map)).toBe(false);
      expect(solve(map, begin(map), { maxFolds: 0 }).folds).toBeNull();
    });
  });

  it("carries each letter to the other side of the sheet, and ends with both doors on one road", () => {
    STORY.slice(0, -1).forEach((_, i) => {
      const map = storyMap(i);
      expect(map.start.side).toBe(i % 2);
      expect(houses(map).some((h) => h.side !== map.start.side)).toBe(true);
    });
    const last = storyMap(STORY.length - 1);
    expect(last.meet).toBe(true);
    expect(houses(last).map((h) => h.side)).toEqual([0, 1]);
  });

  it("grows from one fold to several", () => {
    expect(STORY[0].folds).toBe(1);
    expect(Math.max(...STORY.map((s) => s.folds))).toBeGreaterThanOrEqual(5);
  });
});

describe("the last map", () => {
  it("wants both doors joined at once: moving the paper starts the visit over", () => {
    const i = STORY.length - 1;
    const map = storyMap(i);
    const end = follow(map, solved(map));
    expect(isDelivered(map, end)).toBe(true);
    expect(isDelivered(map, open(map, end))).toBe(false);
  });
});

describe("made maps", () => {
  it("are the same for the same seed", () => {
    const recipe = { w: 4, h: 4, folds: 2, decoys: 2 };
    const a = generate("same", recipe);
    expect(a && printMap(a.map)).toEqual(printMap(generate("same", recipe)?.map as FoldMap));
  });

  it("give every day a map that can be won, and not by walking", () => {
    for (let d = 0; d < 70; d++) {
      const key = new Date(Date.UTC(2026, 11, 22 + d)).toISOString().slice(0, 10);
      const { map, solution } = dailyMap(key);
      expect(walkableUnfolded(map)).toBe(false);
      expect(solved(map).folds).toBe(solution.folds);
      expect(solution.folds).toBeGreaterThanOrEqual(2);
      expect(isDelivered(map, follow(map, solution))).toBe(true);
    }
  }, 60_000);

  it("change at midnight in Kathmandu", () => {
    expect(nepalDateKey(new Date("2026-12-21T18:14:00Z"))).toBe("2026-12-21");
    expect(nepalDateKey(new Date("2026-12-21T18:15:00Z"))).toBe("2026-12-22");
    expect(dailyNumber("2026-12-22")).toBe(1);
    expect(dailyNumber("2027-01-01")).toBe(11);
  });
});

describe("the solver", () => {
  it("says so when a map can't be won", () => {
    const map = parseMap({ day: ["20. 00."], night: ["00h 00."], start: [0, 0, 0] });
    expect(solve(map).folds).toBeNull();
  });

  it("solves on from the middle of a journey", () => {
    const map = storyMap(4);
    const first = solved(map).steps[0];
    let j = begin(map);
    for (const c of pathTo(map, j, first.stand) ?? []) j = step(map, j, c);
    if (first.move.kind === "fold") j = must(map, j, first.move.fold);
    expect(solve(map, j).folds).toBe(STORY[4].folds - 1);
  });
});
