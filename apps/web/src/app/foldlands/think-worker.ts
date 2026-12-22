/** Slow thinking off the page's own thread: finding a hint, and making the daily map. */

import {
  dailyMap,
  type Generated,
  type Journey,
  type MapText,
  parseMap,
  printMap,
  type Solution,
  solve,
  type Unsolved,
} from "@khelghar/foldlands";

export type Question =
  | { id: number; ask: "hint"; map: MapText; from: Journey }
  | { id: number; ask: "daily"; date: string };
export type Answer =
  | { id: number; ask: "hint"; plan: Solution | Unsolved }
  | { id: number; ask: "daily"; map: MapText; folds: Generated["solution"]["folds"] }
  | { id: number; ask: "error" };

self.onmessage = ({ data }: MessageEvent<Question>) => {
  let answer: Answer;
  try {
    if (data.ask === "hint")
      answer = {
        id: data.id,
        ask: "hint",
        plan: solve(parseMap(data.map), data.from, { maxLooked: 60_000 }),
      };
    else {
      const { map, solution } = dailyMap(data.date);
      answer = { id: data.id, ask: "daily", map: printMap(map), folds: solution.folds };
    }
  } catch {
    answer = { id: data.id, ask: "error" };
  }
  self.postMessage(answer);
};
