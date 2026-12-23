/**
 * Finds the fewest folds that deliver every letter, by trying every fold from
 * every place the courier could walk to, breadth first. Walking and spreading
 * the sheet flat cost nothing.
 */

import {
  begin,
  houses,
  isDelivered,
  type Journey,
  landsOn,
  possibleFolds,
  pressRocks,
  walks,
} from "./journey";
import type { FoldMap } from "./map";
import { type Fold, flatPaper, foldPaper, isFlat, type Paper, paperKey, sideUp } from "./paper";

export type Move = { kind: "fold"; fold: Fold } | { kind: "open" };

/** Walk to `stand` (any cell reachable at that moment), then make the move. */
export interface PlanStep {
  stand: number;
  move: Move;
}

export interface Solution {
  folds: number;
  steps: PlanStep[];
  /** How many different states were looked at. */
  looked: number;
}

interface Node {
  paper: Paper;
  /** Cells the courier can reach here, any of which it may be standing on. */
  reach: number[];
  pressed: number;
  delivered: number;
  folds: number;
  from: Node | null;
  step: PlanStep | null;
}

export type Unsolved = { folds: null; reason: "impossible" | "gave-up"; looked: number };

/** Solve from any point in a journey. Gives up (and says so) past the limits. */
export function solve(
  map: FoldMap,
  from: Journey = begin(map),
  { maxFolds = 8, maxLooked = 400_000 } = {},
): Solution | Unsolved {
  const homes = houses(map);
  const all = (1 << homes.length) - 1;
  const seen = new Set<string>();
  let looked = 0;
  let cut = false;

  const reachFrom = (paper: Paper, at: number, pressed: number) => [
    ...walks(map, paper, at, pressed).keys(),
  ];

  const node = (
    paper: Paper,
    reach: number[],
    pressed: number,
    delivered: number,
    folds: number,
    parent: Node | null,
    step: PlanStep | null,
  ): Node | null => {
    let got = map.meet ? 0 : delivered;
    homes.forEach((h, i) => {
      if (sideUp(paper, h.cell) === h.side && reach.includes(h.cell)) got |= 1 << i;
    });
    const key = `${paperKey(paper)}|${Math.min(...reach)}|${pressed}|${got}`;
    if (seen.has(key)) return null;
    seen.add(key);
    looked++;
    return { paper, reach, pressed, delivered: got, folds, from: parent, step };
  };

  const answer = (n: Node): Solution => {
    const steps: PlanStep[] = [];
    for (let at: Node | null = n; at?.step; at = at.from) steps.unshift(at.step);
    return { folds: n.folds, steps, looked };
  };

  if (isDelivered(map, from)) return { folds: 0, steps: [], looked };
  const first = node(
    from.paper,
    reachFrom(from.paper, from.at, from.pressed),
    from.pressed,
    from.delivered,
    0,
    null,
    null,
  );
  let layer = first ? [first] : [];
  while (layer.length) {
    // Spreading flat is free, so those states belong to the same layer.
    for (const n of layer) {
      if (n.delivered === all) return answer(n);
      if (isFlat(n.paper)) continue;
      for (const side of [0, 1] as const) {
        const flat = flatPaper(map, side);
        const done = new Set<number>();
        for (const at of n.reach) {
          if (sideUp(n.paper, at) !== side || done.has(at)) continue;
          const reach = reachFrom(flat, at, n.pressed);
          for (const c of reach) done.add(c);
          const o = node(flat, reach, n.pressed, n.delivered, n.folds, n, {
            stand: at,
            move: { kind: "open" },
          });
          if (o) layer.push(o);
        }
      }
    }
    const next: Node[] = [];
    for (const n of layer) {
      if (n.folds >= maxFolds) {
        cut = true;
        break;
      }
      for (const { move, flap } of possibleFolds(map, n.paper)) {
        const free = n.reach.filter((c) => !flap.includes(c) && !landsOn(n.paper, flap, move, c));
        if (!free.length) continue;
        const paper = foldPaper(n.paper, flap, move);
        if (!paper) continue;
        const pressed = pressRocks(map, paper, n.pressed);
        const done = new Set<number>();
        for (const at of free) {
          if (done.has(at)) continue;
          const reach = reachFrom(paper, at, pressed);
          for (const c of reach) done.add(c);
          const o = node(paper, reach, pressed, n.delivered, n.folds + 1, n, {
            stand: at,
            move: { kind: "fold", fold: move },
          });
          if (o) next.push(o);
        }
      }
      if (looked > maxLooked) return { folds: null, reason: "gave-up", looked };
    }
    layer = next;
  }
  return { folds: null, reason: cut ? "gave-up" : "impossible", looked };
}
