/**
 * Makes maps by playing one: the courier wanders over blank paper, laying road
 * wherever it goes, with real folds in between. So every map has at least one
 * way through. The solver then finds the true fewest folds, and only maps that
 * need as many as asked for are kept.
 */

import { begin, fold, type Journey, open, possibleFolds, walks } from "./journey";
import {
  DIRS,
  type Dir,
  dx,
  dy,
  emptyFace,
  type Face,
  type FoldMap,
  opposite,
  type Side,
  sheetNeighbour,
} from "./map";
import { sideUp, spotKey, topCells, turned } from "./paper";
import { randInt, seededRandom } from "./random";
import { type Solution, solve } from "./solver";

export interface Recipe {
  w: number;
  h: number;
  /** Fewest folds the finished map must need. */
  folds: number;
  start?: Side;
  /** Side the last house must be on. */
  end?: Side;
  houses?: number;
  rocks?: number;
  lamps?: number;
  /** Stretches of river the courier crosses by boat. */
  boats?: number;
  /** False trails: stubs of road that lead nowhere useful. */
  decoys?: number;
  /** Chance of spreading the sheet flat after crossing a join. */
  openness?: number;
  meet?: boolean;
}

export interface Generated {
  map: FoldMap;
  solution: Solution;
  /** How many tries it took. */
  tries: number;
}

type Draft = FoldMap & { faces: [Face[], Face[]] };

/** One wander. Returns null when it paints itself into a corner. */
function wander(recipe: Recipe, rand: () => number): Draft | null {
  const { w, h } = recipe;
  const n = w * h;
  const side = recipe.start ?? 0;
  const map: Draft = {
    w,
    h,
    faces: [Array.from({ length: n }, emptyFace), Array.from({ length: n }, emptyFace)],
    start: { cell: randInt(rand, 0, n - 1), side },
    ...(recipe.meet && { meet: true }),
  };
  let j: Journey = begin(map);
  /** Faces the courier has stood on, so roads don't tangle. */
  const been = new Set([`${side}:${j.at}`]);
  /** Faces paper has touched, and when that was still before the first visit. */
  const touched = new Set<string>();
  const canRock: string[] = [];
  const canDark: { face: string; under: number[] }[] = [];
  let boats = recipe.boats ?? 0;
  const faceOf = (cell: number) => map.faces[sideUp(j.paper, cell)][cell];
  const face = (id: string) => map.faces[Number(id[0]) as Side][Number(id.slice(2))];

  const lay = (from: number, to: number, dir: Dir, river: boolean) => {
    const kind = river ? "river" : "road";
    faceOf(from)[kind] |= turned(dir, j.paper.turn[from]);
    faceOf(to)[kind] |= turned(opposite(dir), j.paper.turn[to]);
  };

  /** Walk over fresh paper; with `join`, only count it once it crosses a new join. */
  const walk = (length: number, join: boolean): boolean => {
    const top = topCells(j.paper);
    const { paper } = j;
    const isJoin = (a: number, b: number, d: Dir) =>
      sheetNeighbour(map, a, turned(d, paper.turn[a]) as Dir) !== b;
    const route: { to: number; dir: Dir }[] = [];
    const seen = new Set<number>([j.at]);
    let crossed = !join;
    let after = 0;
    let at = j.at;
    for (let guard = 0; guard < 14; guard++) {
      const options = DIRS.flatMap((dir) => {
        const to = top.get(spotKey(paper.x[at] + dx(dir), paper.y[at] + dy(dir)));
        if (to === undefined || seen.has(to) || been.has(`${sideUp(paper, to)}:${to}`)) return [];
        return [{ to, dir, join: isJoin(at, to, dir) }];
      });
      if (!options.length) break;
      const joins = options.filter((o) => o.join);
      const flattened = recipe.rocks
        ? options.filter((o) => touched.has(`${sideUp(paper, o.to)}:${o.to}`))
        : [];
      const from =
        !crossed && joins.length ? joins : flattened.length && rand() < 0.8 ? flattened : options;
      const pick = from[randInt(rand, 0, from.length - 1)];
      if (crossed) after++;
      if (pick.join) crossed = true;
      route.push(pick);
      seen.add(pick.to);
      at = pick.to;
      if (crossed && after >= length) break;
    }
    if (!crossed || !route.length) return false;
    // A boat needs a harbour at each end and water between.
    let sail: [number, number] | null = null;
    if (boats > 0 && route.length >= 2 && rand() < 0.75) {
      const from = randInt(rand, 0, route.length - 2);
      sail = [from, randInt(rand, from + 1, route.length - 1)];
      boats--;
    }
    route.forEach(({ to, dir }, i) => {
      lay(j.at, to, dir, sail !== null && i >= sail[0] && i <= sail[1]);
      const id = `${sideUp(paper, to)}:${to}`;
      been.add(id);
      if (touched.has(id)) canRock.push(id);
      const under = [...paper.x.keys()].filter(
        (c) => paper.x[c] === paper.x[to] && paper.y[c] === paper.y[to] && paper.z[c] < paper.z[to],
      );
      if (under.length) canDark.push({ face: id, under });
      j = { ...j, at: to };
    });
    // End ashore: the last cell of a sail gets a stub of road only if it goes on.
    return true;
  };

  const markTouched = () => {
    const { paper } = j;
    for (let c = 0; c < n; c++) {
      const up = sideUp(paper, c);
      const above = [...paper.x.keys()].some(
        (o) => paper.x[o] === paper.x[c] && paper.y[o] === paper.y[c] && paper.z[o] > paper.z[c],
      );
      if (above) touched.add(`${up}:${c}`);
      if (paper.z[c] > 0) touched.add(`${1 - up}:${c}`);
    }
  };

  if (!walk(randInt(rand, 0, 2), false)) return null;
  const homes: string[] = [];
  const wanted = recipe.houses ?? 1;
  for (let f = 0; f < recipe.folds; f++) {
    const moves = possibleFolds(map, j.paper).filter(({ move }) => fold(map, j, move).ok);
    if (!moves.length) return null;
    const result = fold(map, j, moves[randInt(rand, 0, moves.length - 1)].move);
    if (!result.ok) return null;
    j = result.journey;
    markTouched();
    const last = f === recipe.folds - 1;
    // Some folds only set up the next one, or press something flat before opening again.
    if (!last && rand() < (recipe.rocks ? 0.6 : 0.35)) {
      if (rand() < (recipe.openness ?? 0.6)) {
        j = open(map, j);
        walk(recipe.rocks ? randInt(rand, 2, 4) : randInt(rand, 1, 3), false);
      }
      continue;
    }
    if (!walk(randInt(rand, 0, 2), true)) return null;
    if (last || (!recipe.meet && homes.length < wanted - 1))
      homes.push(`${sideUp(j.paper, j.at)}:${j.at}`);
    if (!last && !recipe.meet && rand() < (recipe.openness ?? 0.6)) j = open(map, j);
  }
  if (recipe.meet) homes.unshift(`${side}:${map.start.cell}`);
  if (homes.length < wanted || boats > 0) return null;
  for (const id of homes) {
    if (face(id).river) return null;
    face(id).thing = "house";
  }
  if (recipe.end !== undefined && Number(homes[homes.length - 1][0]) !== recipe.end) return null;

  const pick = <T>(list: T[]): T | undefined =>
    list.length ? list.splice(randInt(rand, 0, list.length - 1), 1)[0] : undefined;
  const startId = `${side}:${map.start.cell}`;
  for (let r = 0; r < (recipe.rocks ?? 0); r++) {
    let id = pick(canRock);
    while (id && (face(id).thing !== "none" || face(id).river || id === startId))
      id = pick(canRock);
    if (!id) return null;
    face(id).thing = "rock";
  }
  for (let l = 0; l < (recipe.lamps ?? 0); l++) {
    let spotFound = pick(canDark);
    let lamp: Face | undefined;
    while (spotFound) {
      const f = face(spotFound.face);
      const blank = spotFound.under
        .flatMap((c) => [map.faces[0][c], map.faces[1][c]])
        .filter((u) => u.thing === "lamp" || (u.thing === "none" && !u.road && !u.river));
      if (f.thing === "none" && !f.river && spotFound.face !== startId && blank.length) {
        lamp = blank[randInt(rand, 0, blank.length - 1)];
        break;
      }
      spotFound = pick(canDark);
    }
    if (!spotFound || !lamp) return null;
    face(spotFound.face).thing = "dark";
    lamp.thing = "lamp";
  }
  // A fresh object: rocks and houses are remembered per map, and this one just gained some.
  return copy(map);
}

/** Stubs of road on paper the courier never needs, so not every loose end is a clue. */
function addDecoys(map: Draft, count: number, rand: () => number) {
  for (let d = 0; d < count; d++) {
    for (let tries = 0; tries < 20; tries++) {
      const s = randInt(rand, 0, 1) as Side;
      let at = randInt(rand, 0, map.w * map.h - 1);
      const free = (c: number) => {
        const f = map.faces[s][c];
        return f.thing === "none" && !f.road && !f.river;
      };
      if (!free(at)) continue;
      const enter = DIRS[randInt(rand, 0, 3)];
      map.faces[s][at].road |= enter;
      for (let i = randInt(rand, 0, 2); i >= 0; i--) {
        const d2 = DIRS[randInt(rand, 0, 3)];
        const to = sheetNeighbour(map, at, d2);
        if (i > 0 && to >= 0 && free(to)) {
          map.faces[s][at].road |= d2;
          map.faces[s][to].road |= opposite(d2);
          at = to;
        } else if (map.faces[s][at].road !== d2) map.faces[s][at].road |= d2;
      }
      break;
    }
  }
}

/** Can any house be walked to on a flat sheet, before the first fold? */
export function walkableUnfolded(map: FoldMap): boolean {
  const j = begin(map);
  return [...walks(map, j.paper, j.at, 0).keys()].some(
    (c) => map.faces[map.start.side][c].thing === "house",
  );
}

const without = (map: FoldMap, change: (f: Face) => Face): FoldMap => ({
  ...map,
  faces: [map.faces[0].map(change), map.faces[1].map(change)],
});

/** Take the idea away: does the map still need no more folds? Then the idea is only decoration. */
function matters(map: FoldMap, r: Recipe, par: number): boolean {
  const harder = (m: FoldMap) =>
    solve(m, begin(m), { maxFolds: par, maxLooked: 40_000 }).folds === null;
  if (r.rocks && !harder(without(map, (f) => (f.thing === "rock" ? { ...f, thing: "dark" } : f))))
    return false;
  if (r.lamps && !harder(without(map, (f) => (f.thing === "lamp" ? { ...f, thing: "none" } : f))))
    return false;
  if (r.boats && !harder(without(map, (f) => ({ ...f, river: 0 })))) return false;
  return true;
}

const copy = (map: Draft): Draft => ({
  ...map,
  faces: [map.faces[0].map((f) => ({ ...f })), map.faces[1].map((f) => ({ ...f }))],
});

/** The first map this seed gives that truly needs the folds asked for. Always the same for a seed. */
export function generate(seed: string, recipe: Recipe, maxTries = 6000): Generated | null {
  const rand = seededRandom(seed);
  for (let tries = 1; tries <= maxTries; tries++) {
    const map = wander(recipe, rand);
    if (!map || (!map.meet && walkableUnfolded(map))) continue;
    const limits = { maxFolds: recipe.folds, maxLooked: 60_000 };
    let solution = solve(map, begin(map), limits);
    if (solution.folds !== recipe.folds || !matters(map, recipe, recipe.folds)) continue;
    let best = map;
    if (recipe.decoys) {
      const busy = copy(map);
      addDecoys(busy, recipe.decoys, rand);
      const again = solve(busy, begin(busy), limits);
      if (again.folds === recipe.folds && !walkableUnfolded(busy)) {
        best = busy;
        solution = again;
      }
    }
    return { map: best, solution: solution as Solution, tries };
  }
  return null;
}
