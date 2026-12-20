import { describe, expect, it } from "vitest";
import { bestMove, computerBot } from "./ai";
import { randomBot } from "./players";
import { applyMove, createInitialState, type GameState, isLegal } from "./rules";

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
}

async function playOut(
  tiger: ReturnType<typeof randomBot>,
  goat: ReturnType<typeof randomBot>,
  cap = 300,
) {
  let s: GameState = createInitialState();
  for (let i = 0; i < cap && !s.winner; i++) {
    const bot = s.turn === "tiger" ? tiger : goat;
    s = applyMove(s, await bot.chooseMove(s));
  }
  return s.winner;
}

describe("computer opponent", () => {
  it("always picks a legal move", () => {
    const s = createInitialState();
    expect(isLegal(s, bestMove(s, "hard"))).toBe(true);
  });

  it("takes a capture when one is on offer", () => {
    // Tiger at 0, goat at 1, 2 empty: jumping is clearly best.
    let s = createInitialState();
    s = applyMove(s, { type: "place", to: 1 });
    const m = bestMove(s, "medium");
    expect(m).toEqual({ type: "jump", from: 0, over: 1, to: 2 });
  });

  it("tigers beat a random goat player most of the time", async () => {
    let wins = 0;
    for (let g = 0; g < 6; g++) {
      if ((await playOut(computerBot("medium", seeded(g)), randomBot(seeded(100 + g)))) === "tiger")
        wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(5);
  });

  it("goats beat a random tiger player most of the time", async () => {
    let wins = 0;
    for (let g = 0; g < 6; g++) {
      if ((await playOut(randomBot(seeded(200 + g)), computerBot("medium", seeded(g)))) === "goat")
        wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(4);
  });

  it("thinks fast enough on hard", () => {
    let s = createInitialState();
    const t = Date.now();
    for (let i = 0; i < 6; i++) s = applyMove(s, bestMove(s, "hard", seeded(i)));
    expect(Date.now() - t).toBeLessThan(8000);
  });
});
