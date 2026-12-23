/**
 * Searches for the story maps. For each step of the journey it generates many
 * maps, keeps those where the new idea is really needed, and prints the one
 * with the most ways to go wrong. The result was pasted into src/levels.ts.
 *
 * Run: npx tsx packages/foldlands/scripts/find-maps.ts [first] [last] [seeds]
 */
import { generate, type Recipe } from "../src/generate";
import { allowedFolds, begin, fold, type Journey, open, pathTo } from "../src/journey";
import type { FoldMap } from "../src/map";
import { printMap } from "../src/map";
import { type Solution, solve } from "../src/solver";

const day = { start: 0, end: 1 } as const;
const night = { start: 1, end: 0 } as const;
const RECIPES: Record<number, Recipe> = {
  2: { ...night, w: 3, h: 4, folds: 1 },
  3: { ...day, w: 4, h: 4, folds: 1, decoys: 3 },
  4: { ...night, w: 4, h: 4, folds: 2, openness: 1 },
  5: { ...day, w: 4, h: 4, folds: 2, openness: 0, decoys: 1 },
  6: { ...night, w: 4, h: 5, folds: 2, decoys: 3 },
  7: { ...day, w: 4, h: 4, folds: 2, rocks: 1 },
  8: { ...night, w: 4, h: 5, folds: 3, rocks: 1, decoys: 1 },
  9: { ...day, w: 4, h: 5, folds: 3, decoys: 2, openness: 0 },
  10: { ...night, w: 5, h: 5, folds: 3, rocks: 2, decoys: 2 },
  11: { ...day, w: 4, h: 5, folds: 2, boats: 1 },
  12: { ...night, w: 5, h: 5, folds: 3, boats: 1, houses: 2 },
  13: { ...day, w: 5, h: 5, folds: 3, boats: 1, decoys: 2 },
  14: { ...night, w: 5, h: 5, folds: 3, boats: 1, rocks: 1, decoys: 1 },
  15: { ...day, w: 4, h: 5, folds: 2, lamps: 1 },
  16: { ...night, w: 5, h: 5, folds: 3, lamps: 1, decoys: 2, openness: 0.3 },
  17: { ...day, w: 5, h: 5, folds: 3, lamps: 1, houses: 2, decoys: 1 },
  18: { ...night, w: 5, h: 5, folds: 4, lamps: 1, rocks: 1 },
  19: { ...day, w: 5, h: 6, folds: 4, decoys: 3, openness: 0.25 },
  20: { ...night, w: 5, h: 6, folds: 4, boats: 1, rocks: 1, decoys: 1 },
  21: { ...day, w: 5, h: 6, folds: 4, lamps: 1, houses: 2, decoys: 1 },
  22: { ...night, w: 5, h: 6, folds: 4, lamps: 1, boats: 1, decoys: 1 },
  23: { ...day, w: 5, h: 6, folds: 5, rocks: 1, lamps: 1, decoys: 1 },
  24: { ...day, w: 5, h: 5, folds: 3, meet: true, houses: 2, openness: 0, decoys: 3 },
};

/** Along the best way, the share of folds on offer that keep it the best way. Low is hard. */
function ease(map: FoldMap, s: Solution): number {
  let j: Journey = begin(map);
  let left = s.folds;
  let sum = 0;
  for (const { stand, move } of s.steps) {
    if (pathTo(map, j, stand) === null) throw new Error("no path");
    j = { ...j, at: stand };
    if (move.kind === "open") {
      j = open(map, j);
      continue;
    }
    const all = allowedFolds(map, j);
    let good = 0;
    for (const { move: m } of all) {
      const r = fold(map, j, m);
      if (r.ok && solve(map, r.journey, { maxFolds: left - 1, maxLooked: 30_000 }).folds !== null)
        good++;
    }
    sum += good / all.length;
    const r = fold(map, j, move.fold);
    if (!r.ok) throw new Error("bad plan");
    j = r.journey;
    left--;
  }
  return sum / s.folds;
}

const [first = 2, last = 24, seeds = 40] = process.argv.slice(2).map(Number);
for (let n = first; n <= last; n++) {
  const recipe = RECIPES[n];
  let best: { score: number; ease: number; text: string; seed: string } | null = null;
  let kept = 0;
  for (let i = 0; i < seeds; i++) {
    const seed = `story-${n}-${i}`;
    const g = generate(seed, recipe, 1500);
    if (!g) continue;
    kept++;
    const e = ease(g.map, g.solution);
    const roads =
      g.map.faces.flat().filter((f) => f.road || f.river).length / (recipe.w * recipe.h);
    // The first maps should be kind; later ones should have few right answers and plenty to look at.
    const score = (n < 6 ? -Math.abs(e - 0.45) : -e) + 0.25 * roads;
    if (!best || score > best.score)
      best = {
        score,
        ease: e,
        seed,
        text: `${JSON.stringify(printMap(g.map))}\n   // ${g.solution.steps.map((s) => (s.move.kind === "open" ? "open" : `${s.move.fold.dir}@${s.move.fold.line}`)).join(" ")}`,
      };
  }
  console.log(
    `${n} kept ${kept}/${seeds} ease ${best?.ease.toFixed(2)} ${best?.seed}\n${best?.text}`,
  );
}
